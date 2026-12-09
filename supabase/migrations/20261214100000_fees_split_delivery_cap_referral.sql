-- ============================================================================
-- Fees, commissions, delivery cap and referral rules (December 2026)
--
-- 1. Product sales: the MIYASHI commission AND the payment fee (mobile money / card
--    provider) are shared 50/50 between the buyer and the seller.
--      buyer pays   price + buyer_fee        (buyer_fee  = half of the fees)
--      seller gets  price - seller_fee       (seller_fee = the other half)
--    Commission on products: 2 % (Gratuit), 1.5 % (Pro), 1 % (Business).
--    Payment fee: 3 % of the amount when paid online or from the wallet, 0 for cash on delivery.
-- 2. Services: the buyer pays the price; commission + payment fee are deducted from the provider.
-- 3. Delivery (order deliveries "courses" and parcels): per-km price capped.
--    Moto: 250 F/km by day in town (50 F for MIYASHI), never more than 550 F/km after the
--    out-of-town and night surcharges, with 150 F/km for MIYASHI at the cap. Between the two,
--    the MIYASHI share grows in proportion. Other vehicles: same ratios.
-- 4. Referral: the 500 F + 500 F bonus is paid after the referred user's first completed
--    purchase of at least 2 000 F (30 rewards per referrer per month at most), not at sign-up.
--    Ambassador "first sale" bonus: only for a sale of at least 5 000 F, not bought by the referrer.
-- Every amount is a setting (admin → Paiements & commissions) or a table row (delivery_tariffs).
-- ============================================================================

-- ---------- Settings ----------
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('payment_fee_pct', '3', 'Frais de paiement (mobile money, carte) en % du montant, partagés comme la commission'),
  ('sale_fee_buyer_share_pct', '50', 'Ventes de produits : part des frais et de la commission payée par l''acheteur, en %'),
  ('referral_min_purchase', '2000', 'Parrainage : montant minimum du premier achat du filleul pour verser les bonus (FCFA)'),
  ('referral_monthly_cap', '30', 'Parrainage : bonus versés au maximum par parrain et par mois'),
  ('ambassador_first_sale_min', '5000', 'Ambassadeur : montant minimum de la première vente du filleul pour le bonus (FCFA)')
ON CONFLICT (key) DO NOTHING;

-- Product commission: 1 to 2 % (Gratuit 2 %, Pro 1.5 %, Business 1 %).
UPDATE public.commission_rules SET rate = 0.02, min_rate = 0.01, max_rate = 0.02 WHERE key = 'sale';

-- ---------- Fees of one sale ----------
CREATE OR REPLACE FUNCTION public.sale_fees(p_seller uuid, p_kind text, p_amount numeric, p_mode text DEFAULT 'wallet')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_amount numeric := GREATEST(COALESCE(p_amount, 0), 0);
  v_comm numeric; v_pay numeric := 0; v_total numeric; v_buyer numeric := 0;
  v_pct numeric := LEAST(GREATEST(COALESCE((public.setting('payment_fee_pct') #>> '{}')::numeric, 3), 0), 10);
  v_share numeric := LEAST(GREATEST(COALESCE((public.setting('sale_fee_buyer_share_pct') #>> '{}')::numeric, 50), 0), 100);
BEGIN
  v_comm := public.platform_fee(p_seller, CASE WHEN p_kind = 'product' THEN 'product' ELSE 'service' END, v_amount);
  -- No provider fee on cash paid at delivery.
  IF COALESCE(p_mode, 'wallet') <> 'cod' THEN v_pay := round(v_amount * v_pct / 100); END IF;
  v_total := v_comm + v_pay;
  IF p_kind = 'product' THEN v_buyer := round(v_total * v_share / 100); END IF;   -- services: all on the provider
  RETURN jsonb_build_object('commission', v_comm, 'payment_fee', v_pay, 'total', v_total,
    'buyer_fee', v_buyer, 'seller_fee', v_total - v_buyer);
END $$;
REVOKE ALL ON FUNCTION public.sale_fees(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sale_fees(uuid, text, numeric, text) TO authenticated;

-- What a buyer will pay on top, per cart line (shown on the checkout page; the server recomputes it).
CREATE OR REPLACE FUNCTION public.quote_buyer_fees(p_items jsonb, p_mode text DEFAULT 'wallet')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE it jsonb; v_seller uuid; v_amount numeric; v_kind text; v_fee jsonb; v_sum numeric := 0; v_lines jsonb := '[]'; v_offer price_offers;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Panier invalide'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_seller := NULL; v_amount := NULL; v_kind := 'product';
    IF NULLIF(it->>'offer_id','') IS NOT NULL THEN
      SELECT * INTO v_offer FROM price_offers WHERE id = (it->>'offer_id')::uuid AND buyer_id = auth.uid();
      IF FOUND THEN
        SELECT seller_id INTO v_seller FROM products WHERE id = v_offer.product_id;
        v_amount := v_offer.agreed_price * v_offer.quantity;
      END IF;
    ELSIF NULLIF(it->>'product_id','') IS NOT NULL THEN
      SELECT seller_id INTO v_seller FROM products WHERE id = (it->>'product_id')::uuid;
      v_amount := public.quote_product_price((it->>'product_id')::uuid, NULLIF(it->>'variant_id','')::uuid, COALESCE((it->>'quantity')::int, 1))
                  * COALESCE((it->>'quantity')::int, 1);
    ELSIF NULLIF(it->>'service_id','') IS NOT NULL THEN
      SELECT provider_id, price INTO v_seller, v_amount FROM services WHERE id = (it->>'service_id')::uuid;
      v_amount := v_amount * COALESCE((it->>'quantity')::int, 1); v_kind := 'service';
    END IF;
    IF v_seller IS NULL OR v_amount IS NULL THEN
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('buyer_fee', 0));
      CONTINUE;
    END IF;
    v_fee := public.sale_fees(v_seller, v_kind, v_amount, CASE WHEN p_mode = 'cod' THEN 'cod' ELSE 'wallet' END);
    v_sum := v_sum + (v_fee->>'buyer_fee')::numeric;
    v_lines := v_lines || jsonb_build_array(v_fee || jsonb_build_object('amount', v_amount));
  END LOOP;
  RETURN jsonb_build_object('buyer_fee', v_sum, 'lines', v_lines,
    'payment_fee_pct', COALESCE((public.setting('payment_fee_pct') #>> '{}')::numeric, 3),
    'buyer_share_pct', COALESCE((public.setting('sale_fee_buyer_share_pct') #>> '{}')::numeric, 50));
END $$;
REVOKE ALL ON FUNCTION public.quote_buyer_fees(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quote_buyer_fees(jsonb, text) TO authenticated;

-- Rates shown to sellers and providers.
CREATE OR REPLACE FUNCTION public.my_commission()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'sale', public.commission_rate(auth.uid(), 'product', 0),
    'service', public.commission_rate(auth.uid(), 'service', 0),
    'service_large', public.commission_rate(auth.uid(), 'service', COALESCE((public.setting('large_service_amount'))::numeric, 500000)),
    'large_from', COALESCE((public.setting('large_service_amount'))::numeric, 500000),
    'payment_fee_pct', COALESCE((public.setting('payment_fee_pct') #>> '{}')::numeric, 3),
    'buyer_share_pct', COALESCE((public.setting('sale_fee_buyer_share_pct') #>> '{}')::numeric, 50),
    'custom', EXISTS (SELECT 1 FROM merchant_commissions WHERE user_id = auth.uid()))
$$;

-- ---------- Orders remember the fees charged ----------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS buyer_fee numeric NOT NULL DEFAULT 0 CHECK (buyer_fee >= 0);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS fee_total numeric CHECK (fee_total >= 0);   -- commission + payment fee (NULL = order placed before December 2026)
ALTER TABLE public.savings_goals ADD COLUMN IF NOT EXISTS buyer_fee numeric NOT NULL DEFAULT 0 CHECK (buyer_fee >= 0);
ALTER TABLE public.group_buy_participants ADD COLUMN IF NOT EXISTS fee_held numeric NOT NULL DEFAULT 0 CHECK (fee_held >= 0);

-- Buyers and sellers cannot change the fees of an order.
CREATE OR REPLACE FUNCTION public.guard_order_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;  -- server functions
  IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.total_price IS DISTINCT FROM OLD.total_price OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.product_id IS DISTINCT FROM OLD.product_id OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.unit_price IS DISTINCT FROM OLD.unit_price
     OR NEW.payment_mode IS DISTINCT FROM OLD.payment_mode OR NEW.variant_id IS DISTINCT FROM OLD.variant_id
     OR NEW.buyer_fee IS DISTINCT FROM OLD.buyer_fee OR NEW.fee_total IS DISTINCT FROM OLD.fee_total THEN
    RAISE EXCEPTION 'Ces informations de commande ne peuvent pas être modifiées';
  END IF;
  IF NEW.actual_delivery IS DISTINCT FROM OLD.actual_delivery OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status THEN
    RAISE EXCEPTION 'Le suivi de livraison est mis à jour par la livraison elle-même';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('completed','refunded') THEN
      RAISE EXCEPTION 'Utilisez la confirmation de réception';
    END IF;
    IF OLD.status IN ('completed','cancelled','refunded') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
    IF auth.uid() = OLD.buyer_id AND NOT public.can_manage_seller(OLD.seller_id) THEN
      IF NEW.status <> 'cancelled' OR OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'Vous pouvez seulement annuler une commande en attente';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- ---------- Placing an order ----------
CREATE OR REPLACE FUNCTION public._place_order(p_buyer uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_product_id uuid := NULLIF(p->>'product_id','')::uuid;
  v_service_id uuid := NULLIF(p->>'service_id','')::uuid;
  v_variant_id uuid := NULLIF(p->>'variant_id','')::uuid;
  v_qty int := COALESCE((p->>'quantity')::int, 1);
  v_mode text := COALESCE(p->>'payment_mode', 'wallet');
  v_fulfil text := COALESCE(p->>'fulfillment_method', 'delivery');
  v_address_id uuid := NULLIF(p->>'address_id','')::uuid;
  v_ship text := COALESCE(p->>'shipping_address', '');
  v_seller uuid; v_unit numeric; v_stock int; v_vstock int; v_vlabel text; v_min int;
  v_total numeric; v_discount numeric := 0; v_promo jsonb; v_order uuid; v_shop shops; v_addr addresses;
  v_zone_fee numeric; v_fees jsonb; v_buyer_fee numeric; v_seller_fee numeric; v_paid numeric;
BEGIN
  IF p_buyer IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF v_qty < 1 OR v_qty > 1000 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
  IF v_mode NOT IN ('wallet','cod','prefunded') THEN RAISE EXCEPTION 'Invalid payment mode'; END IF;
  IF v_fulfil NOT IN ('delivery','pickup_point','store_pickup') THEN RAISE EXCEPTION 'Invalid fulfillment'; END IF;

  IF v_address_id IS NOT NULL THEN
    SELECT * INTO v_addr FROM addresses WHERE id = v_address_id AND user_id = p_buyer;
    IF FOUND THEN v_ship := public.format_address(v_addr); END IF;
  END IF;

  IF v_product_id IS NOT NULL THEN
    SELECT seller_id, stock, min_order_qty INTO v_seller, v_stock, v_min
    FROM products WHERE id = v_product_id AND is_active AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found or inactive'; END IF;
    IF v_qty < v_min AND p->>'unit_price_override' IS NULL THEN RAISE EXCEPTION 'Quantité minimum : %', v_min; END IF;
    IF v_variant_id IS NOT NULL THEN
      SELECT stock, label INTO v_vstock, v_vlabel FROM product_variants
      WHERE id = v_variant_id AND product_id = v_product_id AND is_active FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Variante introuvable'; END IF;
      IF v_vstock < v_qty THEN RAISE EXCEPTION 'Insufficient stock'; END IF;
    ELSIF EXISTS (SELECT 1 FROM product_variants WHERE product_id = v_product_id AND is_active) THEN
      RAISE EXCEPTION 'Choisissez une variante (taille, couleur…)';
    ELSIF v_stock IS NOT NULL AND v_stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock';
    END IF;
    v_unit := public.quote_product_price(v_product_id, v_variant_id, v_qty);
  ELSIF v_service_id IS NOT NULL THEN
    SELECT provider_id, price INTO v_seller, v_unit FROM services WHERE id = v_service_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Service not found or inactive'; END IF;
  ELSE
    RAISE EXCEPTION 'Product or service ID required';
  END IF;

  IF p->>'unit_price_override' IS NOT NULL THEN v_unit := (p->>'unit_price_override')::numeric; END IF;
  IF v_unit IS NULL THEN RAISE EXCEPTION 'Service price not set'; END IF;
  IF v_seller = p_buyer THEN RAISE EXCEPTION 'Cannot buy your own item'; END IF;

  SELECT * INTO v_shop FROM shops WHERE owner_id = v_seller;
  IF FOUND AND v_shop.vacation_mode AND (v_shop.vacation_until IS NULL OR v_shop.vacation_until >= current_date) THEN
    RAISE EXCEPTION 'Boutique en congé : %', COALESCE(v_shop.vacation_message, 'revenez bientôt');
  END IF;

  IF v_mode = 'cod' THEN
    IF v_product_id IS NULL THEN RAISE EXCEPTION 'Le paiement à la livraison concerne les produits'; END IF;
    IF FOUND AND NOT v_shop.accepts_cod THEN RAISE EXCEPTION 'Ce vendeur n''accepte pas le paiement à la livraison'; END IF;
  END IF;

  v_total := v_unit * v_qty;
  IF COALESCE(p->>'promo_code','') <> '' AND p->>'unit_price_override' IS NULL THEN
    v_promo := validate_and_use_promo(p->>'promo_code', v_total);
    IF (v_promo->>'success')::boolean THEN v_discount := (v_promo->>'discount_amount')::numeric; END IF;
  END IF;
  v_total := GREATEST(v_total - v_discount, 0);

  IF v_mode = 'cod' AND v_total > 150000 THEN RAISE EXCEPTION 'Paiement à la livraison limité à 150 000 FCFA'; END IF;

  -- Fees: products 50/50 buyer/seller, services all on the provider.
  v_fees := public.sale_fees(v_seller, CASE WHEN v_product_id IS NOT NULL THEN 'product' ELSE 'service' END, v_total, v_mode);
  -- Prefunded orders (savings, group buys): the buyer's half was collected with the funds; older plans carried none.
  v_buyer_fee := CASE WHEN v_mode = 'prefunded' THEN LEAST(GREATEST(COALESCE((p->>'prefunded_fee')::numeric, 0), 0), (v_fees->>'total')::numeric)
                      ELSE (v_fees->>'buyer_fee')::numeric END;
  v_seller_fee := (v_fees->>'total')::numeric - v_buyer_fee;
  v_paid := v_total + v_buyer_fee;

  IF v_mode = 'wallet' AND v_paid > 0 THEN
    UPDATE wallets SET balance = balance - v_paid, updated_at = now() WHERE user_id = p_buyer AND balance >= v_paid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  END IF;

  IF v_variant_id IS NOT NULL THEN
    UPDATE product_variants SET stock = stock - v_qty WHERE id = v_variant_id;
  ELSIF v_product_id IS NOT NULL AND v_stock IS NOT NULL THEN
    UPDATE products SET stock = stock - v_qty WHERE id = v_product_id;
  END IF;

  IF NULLIF(p->>'delivery_zone_id','') IS NOT NULL AND to_regclass('public.delivery_zones') IS NOT NULL THEN
    EXECUTE 'SELECT base_fee FROM public.delivery_zones WHERE id = $1' INTO v_zone_fee USING (p->>'delivery_zone_id')::uuid;
  END IF;

  INSERT INTO orders (buyer_id, seller_id, product_id, service_id, quantity, total_price, unit_price, status, payment_status,
    shipping_address, notes, variant_id, variant_label, payment_mode, fulfillment_method, pickup_point_id, delivery_zone_id,
    delivery_fee_estimate, address_id, source, source_id, buyer_fee, fee_total)
  VALUES (p_buyer, v_seller, v_product_id, v_service_id, v_qty, v_total, v_unit, 'pending',
    CASE WHEN v_mode = 'cod' THEN 'cod_pending' ELSE 'paid' END,
    v_ship,
    CASE WHEN COALESCE(p->>'promo_code','') <> '' THEN concat_ws(' ', p->>'notes', '[Promo: ' || (p->>'promo_code') || ']') ELSE p->>'notes' END,
    v_variant_id, v_vlabel, v_mode, v_fulfil, NULLIF(p->>'pickup_point_id','')::uuid, NULLIF(p->>'delivery_zone_id','')::uuid,
    v_zone_fee, v_address_id, COALESCE(p->>'source','checkout'), NULLIF(p->>'source_id','')::uuid, v_buyer_fee, (v_fees->>'total')::numeric)
  RETURNING id INTO v_order;

  IF v_mode = 'wallet' THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (p_buyer, 'purchase', -v_paid, 'Achat commande #' || left(v_order::text, 8) ||
      CASE WHEN v_buyer_fee > 0 THEN ' (dont ' || v_buyer_fee || ' F de frais de service)' ELSE '' END, v_order, 'wallet', 'completed');
  END IF;

  INSERT INTO payments (order_id, payer_id, amount, payment_method, status, metadata)
  VALUES (v_order, p_buyer, v_paid, v_mode, CASE WHEN v_mode = 'cod' THEN 'pending' ELSE 'completed' END,
    jsonb_build_object('promo_code', p->>'promo_code', 'discount', v_discount, 'source', p->>'source',
      'buyer_fee', v_buyer_fee, 'seller_fee', v_seller_fee, 'commission', v_fees->'commission', 'payment_fee', v_fees->'payment_fee'));

  IF v_mode <> 'cod' THEN
    -- total paid = what the seller receives + what MIYASHI keeps (commission + payment fee, both halves)
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
    VALUES (v_order, p_buyer, v_paid, v_total - v_seller_fee, (v_fees->>'total')::numeric, 'held');
  END IF;

  IF v_product_id IS NOT NULL THEN
    INSERT INTO order_codes (order_id, buyer_id, code) VALUES (v_order, p_buyer, lpad((floor(random() * 1000000))::int::text, 6, '0'));
  END IF;

  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_seller, 'order', 'Nouvelle commande',
    'Commande #' || left(v_order::text, 8) || ' — ' || v_total::text || ' FCFA' || CASE WHEN v_mode = 'cod' THEN ' (paiement à la livraison)' ELSE '' END,
    jsonb_build_object('order_id', v_order));

  RETURN jsonb_build_object('success', true, 'order_id', v_order, 'total_price', v_total, 'discount', v_discount,
    'buyer_fee', v_buyer_fee, 'amount_paid', v_paid);
END $$;

-- Mobile-money checkout: the amount to collect includes the buyer's half of the fees.
CREATE OR REPLACE FUNCTION public.create_pending_checkout(p_items jsonb, p_common jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total numeric := 0; v_id uuid; v_fees jsonb; it jsonb; v_unit numeric; v_offer price_offers;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Panier invalide'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF NULLIF(it->>'offer_id','') IS NOT NULL THEN
      SELECT * INTO v_offer FROM price_offers WHERE id = (it->>'offer_id')::uuid AND buyer_id = auth.uid() AND status = 'accepted' AND expires_at > now();
      IF NOT FOUND THEN RAISE EXCEPTION 'Offre non valable'; END IF;
      v_total := v_total + v_offer.agreed_price * v_offer.quantity;
    ELSIF NULLIF(it->>'product_id','') IS NOT NULL THEN
      v_unit := public.quote_product_price((it->>'product_id')::uuid, NULLIF(it->>'variant_id','')::uuid, COALESCE((it->>'quantity')::int,1));
      IF v_unit IS NULL THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
      v_total := v_total + v_unit * COALESCE((it->>'quantity')::int,1);
    ELSE
      SELECT price INTO v_unit FROM services WHERE id = (it->>'service_id')::uuid AND is_active;
      IF v_unit IS NULL THEN RAISE EXCEPTION 'Service introuvable'; END IF;
      v_total := v_total + v_unit * COALESCE((it->>'quantity')::int,1);
    END IF;
  END LOOP;
  v_fees := public.quote_buyer_fees(p_items, 'wallet');
  v_total := v_total + COALESCE((v_fees->>'buyer_fee')::numeric, 0);
  INSERT INTO pending_checkouts (user_id, items, common, total)
  VALUES (auth.uid(), p_items, (p_common - 'payment_mode' - 'unit_price_override' - 'source' - 'source_id' - 'prefunded_fee'), GREATEST(ceil(v_total), 100))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('checkout_id', v_id, 'total', GREATEST(ceil(v_total), 100), 'buyer_fee', COALESCE((v_fees->>'buyer_fee')::numeric, 0));
END $$;

-- Cash on delivery: the buyer pays price + buyer_fee in cash; the seller is credited price - seller_fee.
CREATE OR REPLACE FUNCTION public._settle_handover(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; d delivery_requests; v_driver uuid; v_comm numeric; v_seller_fee numeric; v_cash numeric;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order_id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  v_driver := d.driver_id;
  -- Never twice: a cash-on-delivery order already completed is already settled.
  IF o.payment_mode = 'cod' AND o.status = 'completed' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  UPDATE order_codes SET used_at = now() WHERE order_id = p_order_id;

  IF o.payment_mode = 'cod' THEN
    -- Fees fixed when the order was placed (older orders: commission only, all on the seller).
    v_comm := COALESCE(o.fee_total, public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price));
    v_seller_fee := v_comm - COALESCE(o.buyer_fee, 0);
    v_cash := o.total_price + COALESCE(o.buyer_fee, 0);
    UPDATE orders SET status = 'completed', payment_status = 'paid', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id;
    UPDATE payments SET status = 'completed' WHERE order_id = o.id;
    INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
    IF v_driver IS NOT NULL AND v_driver <> o.seller_id THEN
      -- The driver collected the cash: the seller is credited now, the driver hands the cash back to MIYASHI.
      UPDATE wallets SET balance = balance + (o.total_price - v_seller_fee), total_earned = total_earned + (o.total_price - v_seller_fee), updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'escrow_release', o.total_price - v_seller_fee, 'Vente payée à la livraison #' || left(o.id::text, 8), o.id, 'completed');
      UPDATE driver_profiles SET commission_balance = COALESCE(commission_balance, 0) + v_cash + COALESCE(d.commission, 0) WHERE user_id = v_driver;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_driver, 'delivery', 'Espèces à reverser',
        'Vous avez encaissé ' || round(v_cash + COALESCE(d.total_delivery_price, 0)) || ' FCFA. Gardez votre livraison (' ||
        round(COALESCE(d.total_delivery_price, 0) - COALESCE(d.commission, 0)) || ' FCFA) et reversez ' || round(v_cash + COALESCE(d.commission, 0)) || ' FCFA depuis votre portefeuille.',
        jsonb_build_object('order_id', o.id));
    ELSE
      -- The seller collected the cash (price + buyer's half): MIYASHI takes both halves of the fees from the wallet.
      UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'commission', -v_comm, 'Commission et frais, paiement à la livraison #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status, released_at)
    VALUES (o.id, o.buyer_id, v_cash, o.total_price - v_seller_fee, v_comm, 'released', now());
  ELSE
    UPDATE orders SET status = 'shipped', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id AND status NOT IN ('completed','cancelled');
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.buyer_id, 'order', 'Commande remise',
    'La remise de la commande #' || left(o.id::text, 8) || ' est confirmée.' ||
    CASE WHEN o.payment_mode <> 'cod' THEN ' Confirmez la réception pour libérer le paiement.' ELSE '' END, jsonb_build_object('order_id', o.id));
  RETURN jsonb_build_object('success', true);
END $$;

-- Quote accepted (service): the provider bears the commission and the payment fee.
CREATE OR REPLACE FUNCTION public.accept_quote(p_quote_id uuid, p_address text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q quotes; v_order uuid; v_notes text; v_fees jsonb;
BEGIN
  SELECT * INTO q FROM quotes WHERE id = p_quote_id AND client_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR q.status <> 'sent' THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF q.valid_until < current_date THEN UPDATE quotes SET status = 'expired' WHERE id = q.id; RAISE EXCEPTION 'Devis expiré'; END IF;
  UPDATE wallets SET balance = balance - q.total, updated_at = now() WHERE user_id = auth.uid() AND balance >= q.total;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  v_fees := public.sale_fees(q.provider_id, 'service', q.total, 'wallet');
  v_notes := 'Devis : ' || q.title ||
    CASE WHEN q.start_date IS NOT NULL THEN ' · début ' || to_char(q.start_date, 'DD/MM/YYYY') ELSE '' END ||
    CASE WHEN q.duration_days IS NOT NULL THEN ' · ' || q.duration_days || ' j' ELSE '' END ||
    CASE WHEN q.on_site THEN ' · sur place : ' || COALESCE(q.location, '') ELSE '' END ||
    CASE WHEN q.terms IS NOT NULL THEN E'\nConditions acceptées : ' || left(q.terms, 1500) ELSE '' END;
  INSERT INTO orders (buyer_id, seller_id, service_id, quantity, total_price, unit_price, status, payment_status, shipping_address, notes, payment_mode, source, source_id, buyer_fee, fee_total)
  VALUES (auth.uid(), q.provider_id, q.service_id, 1, q.total, q.total, 'pending', 'paid', COALESCE(p_address, q.location, ''), v_notes, 'wallet', 'quote', q.id, 0, (v_fees->>'total')::numeric)
  RETURNING id INTO v_order;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
  VALUES (auth.uid(), 'purchase', -q.total, 'Devis accepté : ' || q.title, v_order, 'wallet', 'completed');
  INSERT INTO payments (order_id, payer_id, amount, payment_method, status, metadata) VALUES (v_order, auth.uid(), q.total, 'wallet', 'completed',
    jsonb_build_object('quote_id', q.id, 'commission', v_fees->'commission', 'payment_fee', v_fees->'payment_fee'));
  INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
  VALUES (v_order, auth.uid(), q.total, q.total - (v_fees->>'total')::numeric, (v_fees->>'total')::numeric, 'held');
  UPDATE quotes SET status = 'accepted', order_id = v_order, terms_accepted_at = now() WHERE id = q.id;
  IF q.request_id IS NOT NULL THEN UPDATE service_requests SET status = 'accepted', updated_at = now() WHERE id = q.request_id; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (q.provider_id, 'quote', 'Devis accepté et payé 🎉',
    q.title || ' — ' || q.total::text || ' FCFA sont bloqués en séquestre : vous pouvez commencer.', jsonb_build_object('quote_id', q.id, 'order_id', v_order));
  RETURN jsonb_build_object('success', true, 'order_id', v_order);
END $$;

-- Delivery requested on a cash-on-delivery order: the driver collects price + buyer's fees + delivery.
CREATE OR REPLACE FUNCTION public.request_driver(p_order_id uuid, p_driver_id uuid DEFAULT NULL, p_vehicle text DEFAULT NULL, p_distance_km numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_out boolean; o orders; v_km numeric; v_night boolean; pr record; v_id uuid; v_cash numeric := 0; v_held boolean := false; v_fee numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('request_driver:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (o.buyer_id = auth.uid() OR public.can_manage_seller(o.seller_id)) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.product_id IS NULL OR COALESCE(o.fulfillment_method, 'delivery') <> 'delivery' THEN RAISE EXCEPTION 'Cette commande ne se livre pas à domicile'; END IF;
  IF o.status IN ('completed','cancelled','refunded') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
  IF o.payment_status NOT IN ('paid','cod_pending') THEN RAISE EXCEPTION 'Commande en attente de paiement'; END IF;
  IF EXISTS (SELECT 1 FROM delivery_requests WHERE order_id = o.id AND status IN ('pending','accepted','picked_up')) THEN
    RAISE EXCEPTION 'Une course est déjà en cours pour cette commande';
  END IF;
  p_vehicle := COALESCE(NULLIF(p_vehicle, ''), public.suggest_order_vehicle(o.id)->>'vehicle', 'moto');
  IF p_vehicle NOT IN ('moto','tricycle','voiture','camionnette') THEN RAISE EXCEPTION 'Véhicule inconnu'; END IF;
  IF p_driver_id IS NOT NULL THEN
    IF p_driver_id = o.buyer_id THEN RAISE EXCEPTION 'Un livreur ne peut pas livrer sa propre commande'; END IF;
    IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = p_driver_id AND (is_available OR p_driver_id = o.seller_id)) THEN
      RAISE EXCEPTION 'Ce livreur n''est pas disponible';
    END IF;
  END IF;

  -- (GREATEST ignores NULL, so test it first: no distance given = estimate from the cities / GPS)
  v_km := CASE WHEN p_distance_km IS NULL THEN public.estimate_delivery_km(o.id) ELSE LEAST(GREATEST(p_distance_km, 1), 300) END;
  v_night := public.delivery_is_night();
  v_out := public.order_out_of_city(o.id);
  SELECT * INTO pr FROM public.delivery_tariff(v_km, p_vehicle, v_out, v_night);
  v_fee := round(pr.total);   -- one rounded amount for the debit, the record and the refund

  IF o.payment_status = 'cod_pending' THEN
    v_cash := o.total_price + COALESCE(o.buyer_fee, 0) + v_fee;
  ELSIF o.buyer_id = auth.uid() THEN
    UPDATE wallets SET balance = balance - v_fee, updated_at = now() WHERE user_id = o.buyer_id AND balance >= v_fee;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour la livraison (% FCFA) : rechargez votre portefeuille', v_fee; END IF;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (o.buyer_id, 'purchase', -v_fee, 'Livraison commande #' || left(o.id::text, 8), o.id, 'wallet', 'completed');
    v_held := true;
  ELSE
    -- Called by the seller on a prepaid order: the buyer pays only the delivery fee, in cash, to the driver.
    v_cash := v_fee;
  END IF;

  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, delivery_address, cash_to_collect, fee_held)
  VALUES (o.id, p_driver_id, o.buyer_id, o.seller_id, 'pending', p_vehicle, v_km, pr.base_price, round(pr.commission),
    v_night, pr.surcharge, v_fee, o.shipping_address, round(v_cash), v_held)
  RETURNING id INTO v_id;

  IF p_driver_id IS NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT dp.user_id, 'delivery_request', 'Nouvelle course disponible 🚚',
      'Course de ' || v_km || ' km' || CASE WHEN v_cash > 0 THEN ' · paiement à la livraison : ' || round(v_cash) || ' FCFA à encaisser' ELSE '' END,
      jsonb_build_object('delivery_id', v_id, 'order_id', o.id)
    FROM driver_profiles dp WHERE dp.is_available AND dp.user_id NOT IN (o.buyer_id) LIMIT 200;
  END IF;
  RETURN jsonb_build_object('success', true, 'delivery_id', v_id, 'price', v_fee, 'distance_km', v_km, 'cash_to_collect', round(v_cash), 'vehicle', p_vehicle, 'out_of_city', v_out);
END $$;

-- Seller accounting: "commission" = what was deducted from the seller (their half of the fees for products).
CREATE OR REPLACE FUNCTION public.accounting_export(p_from date, p_to date, p_seller uuid DEFAULT NULL)
RETURNS TABLE(order_date date, order_ref text, label text, payment text, total_ttc numeric, vat_rate numeric, total_ht numeric, vat numeric, commission numeric, net numeric, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seller uuid := COALESCE(p_seller, auth.uid()); v_rate numeric := 0; s shops;
BEGIN
  IF NOT public.can_manage_seller(v_seller) THEN RAISE EXCEPTION 'Non autorisé'; END IF;
  IF p_to < p_from OR p_to - p_from > 400 THEN RAISE EXCEPTION 'Période invalide (13 mois maximum)'; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = v_seller;
  IF s.vat_number IS NOT NULL AND btrim(s.vat_number) <> '' THEN SELECT rate INTO v_rate FROM vat_rates WHERE country = COALESCE(s.country, 'TG'); END IF;
  v_rate := COALESCE(v_rate, 0);
  RETURN QUERY
  SELECT (o.created_at AT TIME ZONE 'Africa/Lome')::date, left(o.id::text, 8), COALESCE(p.title, sv.title, 'Commande'), o.payment_mode,
    o.total_price, v_rate, round(o.total_price / (1 + v_rate / 100)), o.total_price - round(o.total_price / (1 + v_rate / 100)),
    x.ded, o.total_price - x.ded, o.status
  FROM orders o LEFT JOIN products p ON p.id = o.product_id LEFT JOIN services sv ON sv.id = o.service_id
  LEFT JOIN LATERAL (SELECT seller_amount FROM escrow_transactions e WHERE e.order_id = o.id ORDER BY created_at DESC LIMIT 1) e ON true
  CROSS JOIN LATERAL (SELECT COALESCE(o.total_price - e.seller_amount, o.fee_total - o.buyer_fee,
      public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price)) AS ded) x
  WHERE o.seller_id = v_seller AND (o.created_at AT TIME ZONE 'Africa/Lome')::date BETWEEN p_from AND p_to AND o.status NOT IN ('cancelled')
  ORDER BY o.created_at;
END $$;

-- ---------- Savings: the target includes the buyer's half of the fees ----------
CREATE OR REPLACE FUNCTION public.create_savings_goal(p_product_id uuid, p_quantity integer DEFAULT 1, p_variant_id uuid DEFAULT NULL, p_deadline date DEFAULT NULL, p_shipping_address text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p products; v_id uuid; v_goods numeric; v_fee numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO v_p FROM products WHERE id = p_product_id AND is_active AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
  IF (SELECT count(*) FROM savings_goals WHERE user_id = auth.uid() AND status = 'active') >= 10 THEN RAISE EXCEPTION '10 objectifs actifs maximum'; END IF;
  v_goods := public.quote_product_price(p_product_id, p_variant_id, GREATEST(p_quantity,1)) * GREATEST(p_quantity,1);
  v_fee := (public.sale_fees(v_p.seller_id, 'product', v_goods, 'prefunded')->>'buyer_fee')::numeric;
  INSERT INTO savings_goals (user_id, product_id, variant_id, title, quantity, target_amount, buyer_fee, deadline, shipping_address)
  VALUES (auth.uid(), p_product_id, p_variant_id, v_p.title, GREATEST(p_quantity,1), v_goods + v_fee, v_fee, p_deadline, p_shipping_address)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.create_savings_plan(p_product_id uuid, p_quantity integer DEFAULT 1, p_variant_id uuid DEFAULT NULL, p_plan text DEFAULT 'free', p_installments integer DEFAULT NULL, p_duration_days integer DEFAULT 60, p_address_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p products; v_id uuid; v_qty int := GREATEST(COALESCE(p_quantity, 1), 1); v_goods numeric; v_fee numeric; v_target numeric; v_days int; v_n int; v_addr text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_plan NOT IN ('free','installments') THEN RAISE EXCEPTION 'Formule inconnue'; END IF;
  v_n := CASE WHEN p_plan = 'installments' THEN p_installments END;
  IF p_plan = 'installments' AND (v_n IS NULL OR v_n NOT BETWEEN 2 AND 5) THEN RAISE EXCEPTION 'Choisissez entre 2 et 5 tranches'; END IF;
  v_days := LEAST(GREATEST(COALESCE(p_duration_days, 60), 7), 180);
  SELECT * INTO v_p FROM products WHERE id = p_product_id AND is_active AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
  IF v_p.seller_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas acheter votre propre article'; END IF;
  IF v_qty > 100 THEN RAISE EXCEPTION 'Quantité trop élevée'; END IF;
  IF (SELECT count(*) FROM savings_goals WHERE user_id = auth.uid() AND status IN ('pending_seller','active')) >= 10 THEN RAISE EXCEPTION '10 épargnes en cours maximum'; END IF;
  v_goods := public.quote_product_price(p_product_id, p_variant_id, v_qty) * v_qty;
  v_fee := (public.sale_fees(v_p.seller_id, 'product', v_goods, 'prefunded')->>'buyer_fee')::numeric;
  v_target := v_goods + v_fee;
  IF p_address_id IS NOT NULL THEN SELECT public.format_address(a) INTO v_addr FROM addresses a WHERE a.id = p_address_id AND a.user_id = auth.uid(); END IF;
  INSERT INTO savings_goals (user_id, product_id, variant_id, title, quantity, target_amount, buyer_fee, deadline, shipping_address, status,
    plan, installments, installment_amount, interval_days, seller_id, seller_decision, address_id)
  VALUES (auth.uid(), p_product_id, p_variant_id, v_p.title, v_qty, v_target, v_fee, current_date + v_days, v_addr, 'pending_seller',
    p_plan, v_n, CASE WHEN v_n IS NOT NULL THEN ceil(v_target / v_n) END, CASE WHEN v_n IS NOT NULL THEN GREATEST(v_days / v_n, 1) END,
    v_p.seller_id, 'pending', CASE WHEN p_address_id IS NOT NULL AND v_addr IS NOT NULL THEN p_address_id END)
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_p.seller_id, 'savings', 'Demande d''achat par épargne',
    v_qty || ' × ' || v_p.title || ' — ' || round(v_goods) || ' FCFA en ' ||
    CASE WHEN v_n IS NOT NULL THEN v_n || ' tranches' ELSE 'petits dépôts' END || ' sur ' || v_days || ' jours. Acceptez (l''article est réservé) ou refusez.',
    jsonb_build_object('savings_id', v_id));
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.contribute_savings(p_goal_id uuid, p_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g savings_goals; v_amount numeric := round(p_amount); v_left numeric; v_price numeric; v_fee numeric; v_need numeric; v_res jsonb; v_extra numeric; v_seller uuid;
BEGIN
  SELECT * INTO g FROM savings_goals WHERE id = p_goal_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Épargne introuvable'; END IF;
  IF g.status = 'pending_seller' THEN RAISE EXCEPTION 'Attendez l''accord du vendeur avant de verser'; END IF;
  IF g.status <> 'active' THEN RAISE EXCEPTION 'Cette épargne est terminée'; END IF;
  IF g.deadline IS NOT NULL AND g.deadline < current_date THEN RAISE EXCEPTION 'La date limite est passée'; END IF;
  v_left := g.target_amount - g.saved_amount;
  IF v_amount < 100 THEN RAISE EXCEPTION 'Minimum 100 FCFA'; END IF;
  IF g.plan = 'installments' AND v_amount < LEAST(g.installment_amount, v_left) THEN
    RAISE EXCEPTION 'Une tranche fait au moins % FCFA', round(LEAST(g.installment_amount, v_left));
  END IF;
  v_amount := LEAST(v_amount, v_left);
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Objectif déjà atteint'; END IF;
  UPDATE wallets SET balance = balance - v_amount, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (auth.uid(), 'savings', -v_amount, 'Épargne : ' || g.title, g.id, 'completed');
  UPDATE savings_goals SET saved_amount = saved_amount + v_amount,
    next_due_date = CASE WHEN plan = 'installments' THEN COALESCE(next_due_date, current_date) + interval_days END
  WHERE id = g.id RETURNING * INTO g;

  IF g.saved_amount >= g.target_amount AND g.product_id IS NOT NULL THEN
    -- The reserved items go back to stock just before the order takes them.
    IF g.reserved_qty > 0 THEN PERFORM public._savings_stock(g, g.reserved_qty); END IF;
    IF g.seller_decision = 'accepted' THEN
      -- price and fees locked when the seller accepted
      v_price := g.target_amount - g.buyer_fee; v_fee := g.buyer_fee;
    ELSE
      v_price := public.quote_product_price(g.product_id, g.variant_id, g.quantity) * g.quantity;
      SELECT seller_id INTO v_seller FROM products WHERE id = g.product_id;
      v_fee := CASE WHEN v_price IS NULL THEN 0 ELSE (public.sale_fees(v_seller, 'product', v_price, 'prefunded')->>'buyer_fee')::numeric END;
    END IF;
    v_need := v_price + v_fee;
    IF v_price IS NULL OR v_need > g.saved_amount THEN
      IF g.reserved_qty > 0 THEN PERFORM public._savings_stock(g, -g.reserved_qty); END IF;
      UPDATE savings_goals SET target_amount = COALESCE(v_need, target_amount), buyer_fee = COALESCE(v_fee, buyer_fee) WHERE id = g.id;
      RETURN jsonb_build_object('success', true, 'completed', false, 'price_changed', true);
    END IF;
    BEGIN
      v_res := public._place_order(auth.uid(), jsonb_build_object('product_id', g.product_id, 'variant_id', g.variant_id, 'quantity', g.quantity,
        'shipping_address', COALESCE(g.shipping_address, ''), 'address_id', g.address_id, 'payment_mode', 'prefunded',
        'unit_price_override', v_price / g.quantity, 'prefunded_fee', v_fee, 'source', 'savings', 'source_id', g.id));
    EXCEPTION WHEN OTHERS THEN
      IF g.reserved_qty > 0 THEN PERFORM public._savings_stock(g, -g.reserved_qty); END IF;
      RETURN jsonb_build_object('success', true, 'completed', false, 'error', SQLERRM);
    END;
    v_extra := g.saved_amount - v_need;
    IF v_extra > 0 THEN
      UPDATE wallets SET balance = balance + v_extra WHERE user_id = auth.uid();
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status) VALUES (auth.uid(), 'refund', v_extra, 'Reliquat épargne', g.id, 'completed');
    END IF;
    UPDATE savings_goals SET status = 'completed', reserved_qty = 0, order_id = (v_res->>'order_id')::uuid WHERE id = g.id;
    RETURN jsonb_build_object('success', true, 'completed', true, 'order_id', v_res->>'order_id');
  END IF;
  RETURN jsonb_build_object('success', true, 'completed', false, 'saved', g.saved_amount, 'target', g.target_amount, 'next_due', g.next_due_date);
END $$;

-- ---------- Group buys: the amount held includes the buyer's half of the fees ----------
CREATE OR REPLACE FUNCTION public.join_group_buy(p_id uuid, p_quantity integer DEFAULT 1, p_shipping_address text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g group_buys; v_goods numeric; v_fee numeric; v_amount numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO g FROM group_buys WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR g.status <> 'open' OR g.deadline < now() THEN RAISE EXCEPTION 'Achat groupé fermé'; END IF;
  IF g.seller_id = auth.uid() THEN RAISE EXCEPTION 'Vous êtes le vendeur'; END IF;
  IF EXISTS (SELECT 1 FROM group_buy_participants WHERE group_buy_id = p_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Vous participez déjà'; END IF;
  v_goods := g.group_price * p_quantity;
  v_fee := (public.sale_fees(g.seller_id, 'product', v_goods, 'prefunded')->>'buyer_fee')::numeric;
  v_amount := v_goods + v_fee;
  UPDATE wallets SET balance = balance - v_amount, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status) VALUES (auth.uid(), 'group_buy', -v_amount,
    'Achat groupé (montant bloqué' || CASE WHEN v_fee > 0 THEN ', dont ' || v_fee || ' F de frais de service' ELSE '' END || ')', g.id, 'completed');
  INSERT INTO group_buy_participants (group_buy_id, user_id, quantity, amount_held, fee_held, shipping_address) VALUES (p_id, auth.uid(), p_quantity, v_amount, v_fee, p_shipping_address);
  UPDATE group_buys SET current_qty = current_qty + p_quantity WHERE id = p_id;
  PERFORM public._settle_group_buy(p_id);
  RETURN jsonb_build_object('success', true, 'amount_held', v_amount, 'buyer_fee', v_fee);
END $$;

CREATE OR REPLACE FUNCTION public._settle_group_buy(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g group_buys; r group_buy_participants; v_res jsonb;
BEGIN
  SELECT * INTO g FROM group_buys WHERE id = p_id FOR UPDATE;
  IF g.status <> 'open' THEN RETURN; END IF;
  IF g.current_qty >= g.target_qty THEN
    UPDATE group_buys SET status = 'succeeded' WHERE id = g.id;
    FOR r IN SELECT * FROM group_buy_participants WHERE group_buy_id = g.id AND status = 'held' FOR UPDATE LOOP
      BEGIN
        v_res := public._place_order(r.user_id, jsonb_build_object('product_id', g.product_id, 'variant_id', g.variant_id, 'quantity', r.quantity,
          'shipping_address', COALESCE(r.shipping_address, ''), 'payment_mode', 'prefunded', 'unit_price_override', g.group_price,
          'prefunded_fee', r.fee_held, 'source', 'group_buy', 'source_id', g.id));
        UPDATE group_buy_participants SET status = 'ordered', order_id = (v_res->>'order_id')::uuid WHERE id = r.id;
        INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.user_id, 'group_buy', 'Achat groupé réussi 🎉',
          'Objectif atteint : votre commande est passée au prix de groupe.', jsonb_build_object('order_id', v_res->>'order_id'));
      EXCEPTION WHEN OTHERS THEN
        UPDATE wallets SET balance = balance + r.amount_held WHERE user_id = r.user_id;
        INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status) VALUES (r.user_id, 'refund', r.amount_held, 'Achat groupé : remboursement', g.id, 'completed');
        UPDATE group_buy_participants SET status = 'refunded' WHERE id = r.id;
      END;
    END LOOP;
  ELSIF g.deadline < now() THEN
    UPDATE group_buys SET status = 'failed' WHERE id = g.id;
    FOR r IN SELECT * FROM group_buy_participants WHERE group_buy_id = g.id AND status = 'held' FOR UPDATE LOOP
      UPDATE wallets SET balance = balance + r.amount_held WHERE user_id = r.user_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status) VALUES (r.user_id, 'refund', r.amount_held, 'Achat groupé non atteint : remboursement', g.id, 'completed');
      UPDATE group_buy_participants SET status = 'refunded' WHERE id = r.id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.user_id, 'group_buy', 'Achat groupé non atteint',
        'L''objectif n''a pas été atteint : ' || r.amount_held::text || ' FCFA sont revenus sur votre portefeuille.', jsonb_build_object('group_buy_id', g.id));
    END LOOP;
  END IF;
END $$;

-- ---------- Delivery: per-km cap and MIYASHI share at the cap ----------
ALTER TABLE public.delivery_tariffs ADD COLUMN IF NOT EXISTS max_per_km numeric;
ALTER TABLE public.delivery_tariffs ADD COLUMN IF NOT EXISTS max_platform_per_km numeric;
UPDATE public.delivery_tariffs SET max_per_km = v.cap, max_platform_per_km = v.share, updated_at = now()
FROM (VALUES ('moto', 550, 150), ('tricycle', 990, 270), ('voiture', 1540, 420), ('camionnette', 1980, 540)) v(vehicle, cap, share)
WHERE delivery_tariffs.vehicle = v.vehicle;
UPDATE public.delivery_tariffs SET max_per_km = per_km * 2.2 WHERE max_per_km IS NULL;
UPDATE public.delivery_tariffs SET max_platform_per_km = round(max_per_km * 150 / 550) WHERE max_platform_per_km IS NULL;
ALTER TABLE public.delivery_tariffs ALTER COLUMN max_per_km SET NOT NULL;
ALTER TABLE public.delivery_tariffs ALTER COLUMN max_platform_per_km SET NOT NULL;
ALTER TABLE public.delivery_tariffs DROP CONSTRAINT IF EXISTS delivery_tariffs_cap_check;
ALTER TABLE public.delivery_tariffs ADD CONSTRAINT delivery_tariffs_cap_check
  CHECK (max_per_km >= per_km AND max_per_km <= 100000 AND max_platform_per_km >= platform_per_km AND max_platform_per_km < max_per_km);

CREATE OR REPLACE FUNCTION public.delivery_tariff(p_km numeric, p_vehicle text, p_out_of_city boolean DEFAULT false, p_night boolean DEFAULT false)
RETURNS TABLE(base_price numeric, commission numeric, surcharge numeric, total numeric, per_km numeric, multiplier numeric)
LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE t delivery_tariffs; v_mult numeric := 1; v_night numeric := 0; v_rate numeric; v_share numeric;
BEGIN
  IF p_km IS NULL OR p_km < 0 OR p_km > 10000 THEN RAISE EXCEPTION 'Distance invalide'; END IF;
  SELECT * INTO t FROM delivery_tariffs WHERE vehicle = COALESCE(p_vehicle, 'moto');
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule inconnu : %', p_vehicle; END IF;
  IF p_out_of_city THEN v_mult := GREATEST(1, COALESCE((public.setting('delivery_out_of_city_multiplier') #>> '{}')::numeric, 2)); END IF;
  IF p_night THEN v_night := public.delivery_night_pct(COALESCE(p_out_of_city, false)); END IF;
  -- Price per km after the out-of-town and night surcharges, never above the cap (moto: 550 F/km).
  v_rate := LEAST(t.per_km * v_mult * (1 + v_night / 100), COALESCE(t.max_per_km, t.per_km * v_mult * (1 + v_night / 100)));
  -- MIYASHI share per km: platform_per_km at the base price, max_platform_per_km at the cap, in proportion in between.
  v_share := CASE
    WHEN t.max_per_km IS NULL OR t.max_per_km <= t.per_km OR v_rate <= t.per_km THEN v_rate * t.platform_per_km / t.per_km
    ELSE t.platform_per_km + (v_rate - t.per_km) * (t.max_platform_per_km - t.platform_per_km) / (t.max_per_km - t.per_km) END;
  total := p_km * v_rate;
  base_price := LEAST(p_km * t.per_km * v_mult, total);
  surcharge := total - base_price;
  commission := p_km * v_share;
  per_km := v_rate;
  multiplier := v_mult;
  RETURN NEXT;
END $$;

-- ---------- Referral: bonuses after the referred user's first real purchase ----------
CREATE OR REPLACE FUNCTION public.apply_referral(p_referral_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_referred_id uuid := auth.uid(); v_referrer_id uuid; v_reward numeric := 500;
BEGIN
  IF v_referred_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF EXISTS (SELECT 1 FROM referral_rewards WHERE referred_id = v_referred_id) THEN RETURN false; END IF;
  SELECT user_id INTO v_referrer_id FROM referral_codes WHERE code = upper(trim(p_referral_code));
  IF v_referrer_id IS NULL OR v_referrer_id = v_referred_id THEN RETURN false; END IF;
  -- Recorded now, paid when the referred user completes a first purchase (see referral_on_purchase).
  INSERT INTO referral_rewards (referrer_id, referred_id, referrer_reward, referred_reward, status)
  VALUES (v_referrer_id, v_referred_id, v_reward, v_reward, 'pending');
  UPDATE referral_codes SET uses_count = uses_count + 1 WHERE user_id = v_referrer_id;
  -- (direct insert: send_notification() only lets admins send 'promotion' notifications)
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_referrer_id, 'promotion', 'Nouveau filleul 👋',
    'Un filleul a utilisé votre code. Vous recevrez ' || v_reward || ' FCFA dès son premier achat de ' ||
    COALESCE((public.setting('referral_min_purchase') #>> '{}')::numeric, 2000) || ' FCFA ou plus.',
    jsonb_build_object('type', 'referral', 'amount', v_reward));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.referral_on_purchase()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r referral_rewards; v_cap int := COALESCE((public.setting('referral_monthly_cap') #>> '{}')::int, 30);
BEGIN
  IF NEW.status <> 'completed' OR OLD.status IS NOT DISTINCT FROM 'completed' THEN RETURN NULL; END IF;
  IF NEW.total_price < COALESCE((public.setting('referral_min_purchase') #>> '{}')::numeric, 2000) THEN RETURN NULL; END IF;
  SELECT * INTO r FROM referral_rewards WHERE referred_id = NEW.buyer_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND OR r.referrer_id = NEW.seller_id THEN RETURN NULL; END IF;   -- a purchase from the referrer does not count
  IF (SELECT count(*) FROM referral_rewards WHERE referrer_id = r.referrer_id AND status = 'credited'
      AND created_at >= date_trunc('month', now())) >= v_cap THEN
    UPDATE referral_rewards SET status = 'capped' WHERE id = r.id;
    RETURN NULL;
  END IF;
  UPDATE referral_rewards SET status = 'credited' WHERE id = r.id;
  INSERT INTO wallets (user_id) VALUES (r.referrer_id), (r.referred_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + r.referrer_reward, total_earned = total_earned + r.referrer_reward, updated_at = now() WHERE user_id = r.referrer_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (r.referrer_id, 'referral_bonus', r.referrer_reward, 'Bonus parrainage : premier achat de votre filleul', 'completed');
  UPDATE wallets SET balance = balance + r.referred_reward, total_earned = total_earned + r.referred_reward, updated_at = now() WHERE user_id = r.referred_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (r.referred_id, 'referral_bonus', r.referred_reward, 'Bonus de bienvenue : parrainage', 'completed');
  INSERT INTO notifications (user_id, type, title, message, data) VALUES
    (r.referrer_id, 'promotion', 'Parrainage réussi ! 🎉', 'Votre filleul a fait son premier achat : ' || r.referrer_reward || ' FCFA crédités.', jsonb_build_object('type', 'referral')),
    (r.referred_id, 'promotion', 'Bonus de bienvenue 🎁', r.referred_reward || ' FCFA crédités sur votre portefeuille pour votre premier achat.', jsonb_build_object('type', 'referral'));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS referral_on_purchase ON public.orders;
CREATE TRIGGER referral_on_purchase AFTER UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.referral_on_purchase();

-- Ambassador first-sale bonus: a real sale (minimum amount, not bought by the referrer).
CREATE OR REPLACE FUNCTION public.ambassador_on_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ref uuid;
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed'
     AND NEW.total_price >= COALESCE((public.setting('ambassador_first_sale_min') #>> '{}')::numeric, 5000)
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.seller_id = NEW.seller_id AND o.status = 'completed' AND o.id <> NEW.id) THEN
    SELECT referrer_id INTO v_ref FROM referral_rewards WHERE referred_id = NEW.seller_id LIMIT 1;
    IF v_ref IS NOT NULL AND v_ref <> NEW.buyer_id THEN
      PERFORM public._ambassador_bonus(NEW.seller_id, 'first_sale', 2000, 'votre filleul a fait sa première vente');
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.my_ambassador_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'code', (SELECT code FROM referral_codes WHERE user_id = auth.uid()),
    'referred', (SELECT count(*) FROM referral_rewards WHERE referrer_id = auth.uid()),
    'pending', (SELECT count(*) FROM referral_rewards WHERE referrer_id = auth.uid() AND status = 'pending'),
    'sellers', (SELECT count(*) FROM referral_rewards r WHERE r.referrer_id = auth.uid() AND public.has_role(r.referred_id, 'seller')),
    'active_sellers', (SELECT count(*) FROM ambassador_bonuses b WHERE b.referrer_id = auth.uid() AND b.kind = 'first_sale'),
    'pickup_points', (SELECT count(*) FROM ambassador_bonuses b WHERE b.referrer_id = auth.uid() AND b.kind = 'pickup_point'),
    'earned', COALESCE((SELECT sum(referrer_reward) FROM referral_rewards WHERE referrer_id = auth.uid() AND status = 'credited'), 0)
              + COALESCE((SELECT sum(amount) FROM ambassador_bonuses WHERE referrer_id = auth.uid()), 0));
END $$;
