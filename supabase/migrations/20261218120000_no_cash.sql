-- Cash is switched off (decision of the owner): every new payment goes through the app.
-- Orders: "cash on delivery" becomes "pay at reception, in the app" (app_on_delivery): the courier can hand over
-- only once the buyer has paid from the wallet. Parcels, rides and till sales are paid in the app too.
-- Orders, parcels and rides already started in cash keep their old settlement so nothing in flight breaks.

CREATE OR REPLACE FUNCTION public.cash_cutover() RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT timestamptz '2026-12-10 15:14:42+00' $$;

ALTER TABLE public.delivery_requests ADD COLUMN IF NOT EXISTS app_to_collect numeric NOT NULL DEFAULT 0 CHECK (app_to_collect >= 0);
COMMENT ON COLUMN public.delivery_requests.app_to_collect IS 'Delivery fee the buyer still has to pay in the app before the handover (never cash).';
COMMENT ON COLUMN public.shops.accepts_cod IS 'Accepts "pay at reception": the buyer pays in the app when the courier arrives (no cash).';

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_payment_method_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_payment_method_check CHECK (payment_method = ANY (ARRAY['card','orange_money','wave','tmoney','wallet','cod','prefunded','fedapay','app_on_delivery']));
ALTER TABLE public.pos_sales DROP CONSTRAINT IF EXISTS pos_sales_payment_method_check;
ALTER TABLE public.pos_sales ADD CONSTRAINT pos_sales_payment_method_check CHECK (payment_method = ANY (ARRAY['cash','mobile_money','card','other','app']));
ALTER TABLE public.pos_sales ADD COLUMN IF NOT EXISTS payment_ref uuid;
CREATE UNIQUE INDEX IF NOT EXISTS pos_sales_payment_ref_key ON public.pos_sales (payment_ref) WHERE payment_ref IS NOT NULL;

UPDATE public.feature_flags SET enabled = false, description = 'Paiement en espèces à la livraison (désactivé : tout se paie dans l''app)', updated_at = now() WHERE key = 'cash_on_delivery';
INSERT INTO public.feature_flags (key, description, enabled) VALUES ('pay_on_reception', 'Payer à la réception, dans l''app (portefeuille)', true)
ON CONFLICT (key) DO UPDATE SET enabled = true;

CREATE OR REPLACE FUNCTION public._place_order(p_buyer uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  IF v_mode = 'cod' THEN RAISE EXCEPTION 'CASH_DISABLED|Les paiements en espèces ne sont plus acceptés : payez dans l''app, maintenant ou à la réception'; END IF;
  IF v_mode NOT IN ('wallet','app_on_delivery','prefunded') THEN RAISE EXCEPTION 'Invalid payment mode'; END IF;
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

  IF v_mode = 'app_on_delivery' THEN
    IF v_product_id IS NULL THEN RAISE EXCEPTION 'Le paiement à la réception concerne les produits'; END IF;
    IF FOUND AND NOT v_shop.accepts_cod THEN RAISE EXCEPTION 'Ce vendeur n''accepte pas le paiement à la réception'; END IF;
    IF public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte pour payer à la réception, ou payez maintenant'; END IF;
  END IF;

  v_total := v_unit * v_qty;
  IF COALESCE(p->>'promo_code','') <> '' AND p->>'unit_price_override' IS NULL THEN
    v_promo := validate_and_use_promo(p->>'promo_code', v_total);
    IF (v_promo->>'success')::boolean THEN v_discount := (v_promo->>'discount_amount')::numeric; END IF;
  END IF;
  v_total := GREATEST(v_total - v_discount, 0);

  IF v_mode = 'app_on_delivery' AND v_total > 150000 THEN RAISE EXCEPTION 'Paiement à la réception limité à 150 000 FCFA'; END IF;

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
    CASE WHEN v_mode = 'app_on_delivery' THEN 'awaiting_payment' ELSE 'paid' END,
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
  VALUES (v_order, p_buyer, v_paid, v_mode, CASE WHEN v_mode = 'app_on_delivery' THEN 'pending' ELSE 'completed' END,
    jsonb_build_object('promo_code', p->>'promo_code', 'discount', v_discount, 'source', p->>'source',
      'buyer_fee', v_buyer_fee, 'seller_fee', v_seller_fee, 'commission', v_fees->'commission', 'payment_fee', v_fees->'payment_fee'));

  IF v_mode <> 'app_on_delivery' THEN
    -- total paid = what the seller receives + what MIYASHI keeps (commission + payment fee, both halves)
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
    VALUES (v_order, p_buyer, v_paid, v_total - v_seller_fee, (v_fees->>'total')::numeric, 'held');
  END IF;

  IF v_product_id IS NOT NULL THEN
    INSERT INTO order_codes (order_id, buyer_id, code) VALUES (v_order, p_buyer, lpad((floor(random() * 1000000))::int::text, 6, '0'));
  END IF;

  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_seller, 'order', 'Nouvelle commande',
    'Commande #' || left(v_order::text, 8) || ' — ' || v_total::text || ' FCFA' || CASE WHEN v_mode = 'app_on_delivery' THEN ' (paiement à la réception, dans l''app)' ELSE '' END,
    jsonb_build_object('order_id', v_order));

  RETURN jsonb_build_object('success', true, 'order_id', v_order, 'total_price', v_total, 'discount', v_discount,
    'buyer_fee', v_buyer_fee, 'amount_paid', v_paid);
END $function$;

CREATE OR REPLACE FUNCTION public.place_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_offer price_offers; v_p jsonb := p - 'unit_price_override' - 'source' - 'source_id';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.hit_rate_limit('order:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de commandes en peu de temps, réessayez dans une heure'; END IF;
  IF COALESCE(p->>'payment_mode','wallet') = 'prefunded' THEN RAISE EXCEPTION 'Invalid payment mode'; END IF;
  IF COALESCE(p->>'payment_mode','wallet') = 'app_on_delivery'
     AND (SELECT count(*) FROM orders WHERE buyer_id = auth.uid() AND payment_mode = 'app_on_delivery' AND payment_status = 'awaiting_payment' AND status NOT IN ('completed','cancelled')) >= 5 THEN
    RAISE EXCEPTION 'Vous avez déjà 5 commandes à payer à la réception : payez-en une d''abord';
  END IF;
  IF NULLIF(p->>'offer_id','') IS NOT NULL THEN
    SELECT * INTO v_offer FROM price_offers WHERE id = (p->>'offer_id')::uuid AND buyer_id = auth.uid() FOR UPDATE;
    IF NOT FOUND OR v_offer.status <> 'accepted' OR v_offer.expires_at < now() THEN RAISE EXCEPTION 'Offre non valable'; END IF;
    v_p := v_p || jsonb_build_object('product_id', v_offer.product_id, 'variant_id', v_offer.variant_id, 'quantity', v_offer.quantity,
      'unit_price_override', v_offer.agreed_price, 'source', 'offer', 'source_id', v_offer.id, 'promo_code', NULL);
    UPDATE price_offers SET status = 'used', updated_at = now() WHERE id = v_offer.id;
  END IF;
  RETURN public._place_order(auth.uid(), v_p);
END $function$;

CREATE OR REPLACE FUNCTION public.open_delivery_on_confirm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('confirmed','processing') AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.product_id IS NOT NULL AND COALESCE(NEW.fulfillment_method, 'delivery') = 'delivery'
     AND NEW.payment_status IN ('paid','cod_pending','awaiting_payment')
     AND NOT EXISTS (SELECT 1 FROM delivery_requests WHERE order_id = NEW.id AND status IN ('pending','accepted','picked_up','delivered')) THEN
    BEGIN
      PERFORM public.request_driver(NEW.id, NULL, 'moto', NULL);
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (NEW.seller_id, 'delivery', 'Livreur à appeler',
        'Appelez un livreur pour la commande #' || upper(left(NEW.id::text, 8)) || ' depuis vos commandes.', jsonb_build_object('order_id', NEW.id));
    END;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.request_driver(p_order_id uuid, p_driver_id uuid DEFAULT NULL::uuid, p_vehicle text DEFAULT NULL::text, p_distance_km numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_out boolean; o orders; v_km numeric; v_night boolean; pr record; v_id uuid; v_cash numeric := 0; v_held boolean := false; v_fee numeric; v_app numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('request_driver:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (o.buyer_id = auth.uid() OR public.can_manage_seller(o.seller_id)) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.product_id IS NULL OR COALESCE(o.fulfillment_method, 'delivery') <> 'delivery' THEN RAISE EXCEPTION 'Cette commande ne se livre pas à domicile'; END IF;
  IF o.status IN ('completed','cancelled','refunded') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
  IF o.payment_status NOT IN ('paid','cod_pending','awaiting_payment') THEN RAISE EXCEPTION 'Commande en attente de paiement'; END IF;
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
    -- Called by the seller: the buyer pays the delivery fee in the app before the handover (no cash any more).
    v_app := v_fee;
  END IF;

  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, delivery_address, cash_to_collect, fee_held, app_to_collect)
  VALUES (o.id, p_driver_id, o.buyer_id, o.seller_id, 'pending', p_vehicle, v_km, pr.base_price, round(pr.commission),
    v_night, pr.surcharge, v_fee, o.shipping_address, round(v_cash), v_held, round(v_app))
  RETURNING id INTO v_id;

  IF p_driver_id IS NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT dp.user_id, 'delivery_request', 'Nouvelle course disponible 🚚',
      'Course de ' || v_km || ' km' || CASE WHEN v_cash > 0 THEN ' · paiement à la livraison : ' || round(v_cash) || ' FCFA à encaisser' ELSE '' END,
      jsonb_build_object('delivery_id', v_id, 'order_id', o.id)
    FROM driver_profiles dp WHERE dp.is_available AND dp.user_id NOT IN (o.buyer_id) LIMIT 200;
  END IF;
  RETURN jsonb_build_object('success', true, 'delivery_id', v_id, 'price', v_fee, 'distance_km', v_km, 'cash_to_collect', round(v_cash), 'app_to_collect', round(v_app), 'vehicle', p_vehicle, 'out_of_city', v_out);
END $function$;

CREATE OR REPLACE FUNCTION public._settle_handover(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o orders; d delivery_requests; v_driver uuid; v_comm numeric; v_seller_fee numeric; v_cash numeric;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order_id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  v_driver := d.driver_id;
  -- No cash: the parcel is handed over only once everything is paid in the app.
  IF o.payment_mode = 'app_on_delivery' AND o.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'PAY_IN_APP|Le client doit d''abord payer % F dans l''app (bouton « Payer maintenant » de sa commande)',
      round(o.total_price + COALESCE(o.buyer_fee, 0) + COALESCE(d.app_to_collect, 0));
  END IF;
  IF COALESCE(d.app_to_collect, 0) > 0 THEN
    RAISE EXCEPTION 'PAY_IN_APP|Le client doit d''abord payer la livraison (% F) dans l''app', round(d.app_to_collect);
  END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.create_parcel(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); q jsonb; v_id uuid; v_ref text; v_code text; v_track text; v_did uuid;
        v_vehicle text := COALESCE(NULLIF(p->>'vehicle_type', ''), 'moto'); v_payer text := COALESCE(NULLIF(p->>'payer', ''), 'wallet');
        v_price numeric; v_held boolean := false; v_phone text := regexp_replace(COALESCE(p->>'recipient_phone', ''), '[^0-9+]', '', 'g');
BEGIN
  IF v_uid IS NULL OR COALESCE((SELECT is_anonymous FROM auth.users WHERE id = v_uid), false) THEN RAISE EXCEPTION 'Créez un compte pour expédier un colis'; END IF;
  IF NOT public.hit_rate_limit('create_parcel:' || v_uid, 20, 3600) THEN RAISE EXCEPTION 'Trop d''envois, réessayez plus tard'; END IF;
  IF char_length(btrim(COALESCE(p->>'description', ''))) < 2 THEN RAISE EXCEPTION 'Décrivez le contenu du colis'; END IF;
  IF char_length(btrim(COALESCE(p->>'pickup_address', ''))) < 3 OR char_length(btrim(COALESCE(p->>'dropoff_address', ''))) < 3 THEN
    RAISE EXCEPTION 'Indiquez l''adresse de retrait et l''adresse de livraison';
  END IF;
  IF char_length(btrim(COALESCE(p->>'recipient_name', ''))) < 2 OR char_length(v_phone) < 8 THEN
    RAISE EXCEPTION 'Indiquez le nom et le téléphone du destinataire';
  END IF;
  IF v_payer IN ('cash_sender','cash_recipient') THEN RAISE EXCEPTION 'CASH_DISABLED|Les paiements en espèces ne sont plus acceptés : l''envoi se paie dans l''app'; END IF;
  IF v_payer <> 'wallet' THEN RAISE EXCEPTION 'Mode de paiement inconnu'; END IF;

  q := public.quote_parcel(p->>'pickup_address', p->>'dropoff_address', v_vehicle,
    (p->>'pickup_lat')::double precision, (p->>'pickup_lng')::double precision, (p->>'dropoff_lat')::double precision, (p->>'dropoff_lng')::double precision);
  v_price := (q->>'price')::numeric;

  IF v_payer = 'wallet' THEN
    UPDATE wallets SET balance = balance - v_price, updated_at = now() WHERE user_id = v_uid AND balance >= v_price;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant (% FCFA) : rechargez votre portefeuille ou payez en espèces', v_price; END IF;
    v_held := true;
  END IF;

  INSERT INTO parcels (sender_id, description, size, weight_kg, declared_value, fragile, pickup_address, pickup_lat, pickup_lng, pickup_instructions,
    recipient_name, recipient_phone, dropoff_address, dropoff_lat, dropoff_lng, dropoff_instructions, vehicle_type, payer, distance_km, price)
  VALUES (v_uid, btrim(p->>'description'), COALESCE(NULLIF(p->>'size', ''), 'petit'), NULLIF(p->>'weight_kg', '')::numeric,
    COALESCE(NULLIF(p->>'declared_value', '')::numeric, 0), COALESCE((p->>'fragile')::boolean, false),
    btrim(p->>'pickup_address'), (q->'pickup'->>'lat')::double precision, (q->'pickup'->>'lng')::double precision, NULLIF(btrim(p->>'pickup_instructions'), ''),
    btrim(p->>'recipient_name'), v_phone,
    btrim(p->>'dropoff_address'), (q->'dropoff'->>'lat')::double precision, (q->'dropoff'->>'lng')::double precision, NULLIF(btrim(p->>'dropoff_instructions'), ''),
    v_vehicle, v_payer, (q->>'distance_km')::numeric, v_price)
  RETURNING id, ref, handover_code, track_token INTO v_id, v_ref, v_code, v_track;

  IF v_held THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (v_uid, 'purchase', -v_price, 'Expédition colis ' || v_ref, v_id, 'wallet', 'completed');
  END IF;

  INSERT INTO delivery_requests (parcel_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, pickup_address, delivery_address, pickup_location, delivery_location,
    cash_to_collect, pickup_cash, fee_held)
  SELECT v_id, NULL, v_uid, v_uid, 'pending', v_vehicle, (q->>'distance_km')::numeric, pr.base_price, (q->>'commission')::numeric,
    (q->>'night')::boolean, pr.surcharge, v_price, btrim(p->>'pickup_address'), btrim(p->>'dropoff_address'), q->'pickup', q->'dropoff',
    CASE WHEN v_payer = 'cash_recipient' THEN v_price ELSE 0 END, CASE WHEN v_payer = 'cash_sender' THEN v_price ELSE 0 END, v_held
  FROM public.delivery_tariff((q->>'distance_km')::numeric, v_vehicle, COALESCE((q->>'out_of_city')::boolean, false), (q->>'night')::boolean) pr
  RETURNING id INTO v_did;

  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT dp.user_id, 'delivery_request', 'Nouveau colis à livrer 📦',
    'Colis ' || (q->>'distance_km') || ' km · ' || round(v_price) || ' FCFA' ||
    CASE v_payer WHEN 'cash_sender' THEN ' (espèces au retrait)' WHEN 'cash_recipient' THEN ' (espèces à la livraison)' ELSE '' END,
    jsonb_build_object('delivery_id', v_did, 'parcel_id', v_id)
  FROM driver_profiles dp WHERE dp.is_available AND dp.photo_url IS NOT NULL AND dp.user_id <> v_uid LIMIT 200;

  RETURN jsonb_build_object('success', true, 'parcel_id', v_id, 'ref', v_ref, 'delivery_id', v_did, 'price', v_price,
    'distance_km', q->'distance_km', 'handover_code', v_code, 'track_token', v_track);
END $function$;

CREATE OR REPLACE FUNCTION public.request_mobility(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q jsonb; v mobility_vehicles; v_kind text := p->>'kind'; v_mode text; v_id uuid; v_price numeric; v_dep numeric; v_hold numeric;
        v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
        v_note text; v_hits int; v_pickup jsonb; v_drop jsonb; v_notified int := 0; v_service text; v_city int;
        cm company_members; co companies; v_company uuid; v_promo jsonb; v_disc numeric := 0; v_pay numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_request:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  IF (SELECT count(*) FROM mobility_trips WHERE rider_id = auth.uid() AND status IN ('open','requested')) >= 3 THEN
    RAISE EXCEPTION 'Vous avez déjà 3 demandes en attente : annulez-en une';
  END IF;
  IF length(btrim(COALESCE(p->>'pickup_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez le point de départ'; END IF;
  IF v_start < now() - interval '10 minutes' OR v_start > now() + interval '180 days' THEN RAISE EXCEPTION 'Date de départ invalide'; END IF;
  v_service := CASE WHEN v_kind = 'rental' THEN 'rental' WHEN v_kind = 'car' AND p->>'service' = 'full_course' THEN 'full_course' ELSE 'point_to_point' END;
  IF v_service = 'point_to_point' AND length(btrim(COALESCE(p->>'dropoff_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez la destination'; END IF;
  q := public.quote_mobility(p || jsonb_build_object('service', v_service));
  v_price := (q->>'price')::numeric; v_dep := COALESCE((q->>'deposit')::numeric, 0);
  IF p->>'payment_mode' = 'cash' THEN RAISE EXCEPTION 'CASH_DISABLED|Les paiements en espèces ne sont plus acceptés : la course se paie dans l''app'; END IF;
  v_mode := CASE WHEN p->>'payment_mode' = 'company' AND v_kind <> 'zem' THEN 'company' ELSE 'wallet' END;

  IF v_mode = 'company' THEN
    IF v_dep > 0 THEN RAISE EXCEPTION 'Location sans chauffeur (avec caution) : payez avec votre portefeuille'; END IF;
    SELECT * INTO cm FROM company_members WHERE user_id = auth.uid() AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vous ne faites partie d''aucun compte entreprise'; END IF;
    SELECT * INTO co FROM companies WHERE id = cm.company_id FOR UPDATE;
    IF co.status <> 'approved' THEN RAISE EXCEPTION 'Le compte entreprise n''est pas actif (%)', CASE co.status WHEN 'pending' THEN 'en attente de validation' WHEN 'suspended' THEN 'suspendu' ELSE 'refusé' END; END IF;
    IF public.company_outstanding(co.id) + v_price > co.credit_limit THEN RAISE EXCEPTION 'Plafond de l''entreprise atteint : payez avec votre portefeuille ou demandez à votre responsable'; END IF;
    IF cm.monthly_cap IS NOT NULL AND
       COALESCE((SELECT sum(amount) FROM company_charges WHERE company_id = co.id AND user_id = auth.uid() AND created_at >= date_trunc('month', now())), 0)
       + COALESCE((SELECT sum(price) FROM mobility_trips WHERE company_id = co.id AND rider_id = auth.uid() AND status IN ('open','requested','accepted','arrived','in_progress')), 0)
       + v_price > cm.monthly_cap THEN
      RAISE EXCEPTION 'Votre plafond mensuel entreprise (% FCFA) est atteint', cm.monthly_cap;
    END IF;
    v_company := co.id;
  ELSIF NULLIF(btrim(COALESCE(p->>'promo_code','')), '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('promo:' || upper(btrim(p->>'promo_code'))));
    v_promo := public._mobility_promo(p->>'promo_code', auth.uid(), v_price);
    v_disc := (v_promo->>'discount')::numeric;
  END IF;
  v_pay := v_price - v_disc;

  v_note := NULLIF(btrim(COALESCE(p->>'note','')), '');
  IF v_note IS NOT NULL THEN SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(v_note, 300)); END IF;
  v_pickup := q->'pickup'; v_drop := q->'dropoff';

  IF v_kind = 'rental' THEN
    SELECT * INTO v FROM mobility_vehicles WHERE id = (p->>'vehicle_id')::uuid FOR UPDATE;
    IF v.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas louer votre propre véhicule'; END IF;
    IF v_start < now() + interval '1 hour' AND COALESCE((p->>'with_driver')::boolean, true) = false THEN
      RAISE EXCEPTION 'Sans chauffeur, réservez au moins une heure à l''avance (remise des clés)';
    END IF;
    IF EXISTS (SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('requested','accepted','in_progress')
       AND tstzrange(t.start_at, t.end_at) && tstzrange(v_start, v_end)) THEN
      RAISE EXCEPTION 'Ce véhicule est déjà réservé sur ces dates';
    END IF;
  END IF;

  v_hold := CASE WHEN v_mode = 'wallet' THEN v_pay + v_dep ELSE 0 END;
  IF v_hold > 0 THEN
    UPDATE wallets SET balance = balance - v_hold, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_hold;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires (rechargez votre portefeuille)', v_hold; END IF;
  END IF;

  INSERT INTO mobility_trips (rider_id, kind, service, scope, with_driver, vehicle_id, provider_id, pickup_address, pickup_lat, pickup_lng,
    dropoff_address, dropoff_lat, dropoff_lng, start_at, end_at, hours, days, passengers, note, distance_km, price, commission_pct,
    deposit, payment_mode, amount_held, deposit_held, status, expires_at, company_id, promo_id, promo_discount)
  VALUES (auth.uid(), v_kind, v_service, COALESCE(p->>'scope','city'), CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'with_driver')::boolean, true) ELSE true END,
    v.id, v.owner_id, btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision,
    NULLIF(btrim(COALESCE(p->>'dropoff_address','')), ''), (v_drop->>'lat')::double precision, (v_drop->>'lng')::double precision,
    v_start, CASE WHEN v_kind = 'rental' THEN v_end WHEN v_service = 'full_course' THEN v_start + make_interval(hours => (q->>'hours')::int) END,
    (q->>'hours')::numeric, (q->>'days')::int, LEAST(GREATEST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 1), 60), v_note,
    (q->>'distance_km')::numeric, v_price, COALESCE((q->>'commission_pct')::numeric, 0), v_dep, v_mode,
    CASE WHEN v_mode = 'wallet' THEN v_pay ELSE 0 END, CASE WHEN v_mode = 'wallet' THEN v_dep ELSE 0 END,
    CASE WHEN v_kind = 'rental' THEN 'requested' ELSE 'open' END,
    CASE WHEN v_kind = 'rental' THEN LEAST(v_start, now() + interval '24 hours') ELSE GREATEST(v_start, now()) + interval '15 minutes' END,
    v_company, (v_promo->>'promo_id')::uuid, v_disc)
  RETURNING id INTO v_id;

  IF v_disc > 0 THEN
    INSERT INTO promo_redemptions (promo_id, user_id, amount, reference_id) VALUES ((v_promo->>'promo_id')::uuid, auth.uid(), v_disc, v_id);
    UPDATE promo_codes SET used_count = used_count + 1, spent = spent + v_disc WHERE id = (v_promo->>'promo_id')::uuid;
  END IF;

  IF v_hold > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (auth.uid(), 'purchase', -v_hold, CASE WHEN v_kind = 'rental' THEN 'Location bloquée' || CASE WHEN v_dep > 0 THEN ' (dont caution ' || v_dep || ' F)' ELSE '' END
      ELSE 'Course en voiture bloquée' END || CASE WHEN v_disc > 0 THEN ' · code promo -' || v_disc || ' F' ELSE '' END, v_id, 'wallet', 'completed');
  END IF;

  IF v_kind = 'rental' THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (v.owner_id, 'order', 'Demande de location 🚗',
      v.make || COALESCE(' ' || v.model, '') || ' du ' || to_char(v_start AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' au ' ||
      to_char(v_end AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' — ' || v_price || ' FCFA. Acceptez ou refusez.',
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire'));
  ELSE
    v_city := public.geo_city_of(btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision);
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT DISTINCT ON (mv.owner_id) mv.owner_id, 'delivery_request', CASE WHEN v_kind = 'zem' THEN 'Client zem à proximité 🛵' ELSE 'Course en voiture 🚕' END,
      left(btrim(p->>'pickup_address'), 60) || COALESCE(' → ' || left(btrim(p->>'dropoff_address'), 60), '') || ' · ' || v_price || ' FCFA' ||
      CASE WHEN v_mode = 'cash' THEN ' en espèces' ELSE ' (payé par MIYASHI)' END,
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire')
    FROM mobility_vehicles mv
    WHERE mv.kind = v_kind AND mv.status = 'approved' AND mv.is_available AND mv.owner_id <> auth.uid() AND mv.seats >= LEAST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 60)
      AND ((mv.seen_at > now() - interval '30 minutes' AND public.km_between((v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision, mv.lat, mv.lng) <= 15)
           OR (mv.lat IS NULL AND v_city IS NOT NULL AND public.geo_city_of(mv.city, NULL, NULL) = v_city))
    LIMIT 100;
    GET DIAGNOSTICS v_notified = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('success', true, 'trip_id', v_id, 'price', v_price, 'discount', v_disc, 'to_pay', v_pay, 'deposit', v_dep, 'held', v_hold,
    'payment_mode', v_mode, 'drivers_notified', v_notified);
END $function$;

CREATE OR REPLACE FUNCTION public.quote_mobility(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_kind text := p->>'kind'; v_service text := COALESCE(p->>'service', 'point_to_point'); v_scope text := COALESCE(p->>'scope', 'city');
  v_driver boolean := COALESCE((p->>'with_driver')::boolean, true);
  la1 double precision := NULLIF(p->>'pickup_lat','')::double precision; ln1 double precision := NULLIF(p->>'pickup_lng','')::double precision;
  la2 double precision := NULLIF(p->>'dropoff_lat','')::double precision; ln2 double precision := NULLIF(p->>'dropoff_lng','')::double precision;
  v_km numeric; v_raw double precision; v_price numeric := 0; v_deposit numeric := 0; v_hours numeric; v_days int; v_daily numeric; v_long numeric;
  v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
  v mobility_vehicles; v_pct numeric; v_owner uuid; v_rate text := 'day';
BEGIN
  IF v_kind NOT IN ('zem','car','rental') THEN RAISE EXCEPTION 'Type de transport inconnu'; END IF;
  IF v_scope NOT IN ('city','out_of_city') THEN RAISE EXCEPTION 'Zone inconnue'; END IF;
  IF la1 IS NOT NULL AND (la1 NOT BETWEEN -90 AND 90 OR ln1 NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position de départ invalide'; END IF;
  IF la2 IS NOT NULL AND (la2 NOT BETWEEN -90 AND 90 OR ln2 NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position d''arrivée invalide'; END IF;
  IF la1 IS NULL AND COALESCE(p->>'pickup_address','') <> '' THEN SELECT c.lat, c.lng INTO la1, ln1 FROM public.city_point(p->>'pickup_address') c; END IF;
  IF la2 IS NULL AND COALESCE(p->>'dropoff_address','') <> '' THEN SELECT c.lat, c.lng INTO la2, ln2 FROM public.city_point(p->>'dropoff_address') c; END IF;
  v_raw := public.km_between(la1, ln1, la2, ln2);
  v_km := CASE WHEN v_raw IS NULL THEN NULL ELSE LEAST(GREATEST(round((v_raw * 1.3)::numeric, 1), 1), 1000) END;

  IF v_kind = 'zem' THEN
    IF v_km IS NULL THEN v_km := 3; END IF;
    v_price := GREATEST(public.mobility_num('mobility_zem_min', 200), ceil(v_km * public.mobility_num('mobility_zem_per_km', 100) / 50) * 50);
  ELSIF v_kind = 'car' THEN
    IF v_service = 'full_course' THEN
      v_hours := LEAST(GREATEST(COALESCE(NULLIF(p->>'hours','')::numeric, 2), 1), 24);
      v_price := ceil(v_hours * public.mobility_num('mobility_car_hour', 3000) / 100) * 100;
    ELSE
      IF v_km IS NULL THEN v_km := 5; END IF;
      v_price := GREATEST(public.mobility_num('mobility_car_min', 1500), ceil(v_km * public.mobility_num('mobility_car_per_km', 350) / 100) * 100);
    END IF;
  ELSE
    v_service := 'rental';
    SELECT * INTO v FROM mobility_vehicles WHERE id = NULLIF(p->>'vehicle_id','')::uuid AND kind = 'rental' AND status = 'approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
    v_owner := v.owner_id;
    IF v_end IS NULL OR v_end <= v_start THEN RAISE EXCEPTION 'Choisissez la date de fin après la date de début'; END IF;
    IF v_end - v_start > interval '90 days' THEN RAISE EXCEPTION 'Location de 90 jours au maximum'; END IF;
    IF NOT v_driver AND NOT v.self_drive THEN RAISE EXCEPTION 'Ce véhicule se loue seulement avec chauffeur'; END IF;
    IF v_driver AND NOT v.with_driver THEN RAISE EXCEPTION 'Ce véhicule se loue seulement sans chauffeur'; END IF;
    IF v_scope = 'out_of_city' AND NOT v.out_of_city THEN RAISE EXCEPTION 'Ce véhicule ne sort pas de la ville'; END IF;
    IF public.mobility_docs_state(v.id) = 'expired' THEN RAISE EXCEPTION 'Ce véhicule n''est pas disponible pour le moment (documents à renouveler)'; END IF;
    IF EXISTS (SELECT 1 FROM mobility_blocks b WHERE b.vehicle_id = v.id
         AND tstzrange((b.start_date::timestamp AT TIME ZONE 'Africa/Lome'), ((b.end_date + 1)::timestamp AT TIME ZONE 'Africa/Lome')) && tstzrange(v_start, v_end)) THEN
      RAISE EXCEPTION 'Le propriétaire a bloqué ces dates : choisissez d''autres jours';
    END IF;
    v_hours := ceil(extract(epoch FROM v_end - v_start) / 3600);
    IF v_driver AND v.price_per_hour IS NOT NULL AND v_hours < 8 THEN
      v_price := GREATEST(v_hours, 2) * v.price_per_hour; v_rate := 'hour';
    ELSE
      v_days := GREATEST(1, ceil(v_hours / 24.0)::int);
      v_daily := COALESCE(CASE WHEN v_driver THEN v.price_per_day_driver ELSE v.price_per_day END, CASE WHEN v_driver THEN v.price_per_hour * 10 END);
      IF v_daily IS NULL THEN RAISE EXCEPTION 'Prix non renseigné pour cette formule'; END IF;
      v_price := v_days * v_daily;
      -- weekly / monthly prices (formula without driver): the cheapest mix wins
      IF NOT v_driver AND (v.price_per_week IS NOT NULL OR v.price_per_month IS NOT NULL) AND v_days >= 7 THEN
        v_long := CASE WHEN v.price_per_month IS NOT NULL THEN (v_days / 30) * v.price_per_month ELSE (v_days / 30) * 30 * v_daily END
          + CASE WHEN v.price_per_week IS NOT NULL THEN ((v_days % 30) / 7) * v.price_per_week ELSE ((v_days % 30) / 7) * 7 * v_daily END
          + ((v_days % 30) % 7) * v_daily;
        IF v.price_per_month IS NOT NULL AND v_days >= 30 THEN v_long := LEAST(v_long, ceil(v_days / 30.0) * v.price_per_month); END IF;
        IF v.price_per_week IS NOT NULL THEN v_long := LEAST(v_long, (v_days / 30) * COALESCE(v.price_per_month, 30 * v_daily) + ceil((v_days % 30) / 7.0) * v.price_per_week); END IF;
        IF v_long < v_price THEN v_price := v_long; v_rate := CASE WHEN v_days >= 30 AND v.price_per_month IS NOT NULL THEN 'month' ELSE 'week' END; END IF;
      END IF;
    END IF;
    IF v_scope = 'out_of_city' THEN v_price := v_price * (1 + public.mobility_num('mobility_out_of_city_pct', 30) / 100); END IF;
    v_price := ceil(v_price / 100) * 100;
    v_deposit := CASE WHEN v_driver THEN 0 ELSE v.deposit END;
  END IF;
  v_pct := CASE WHEN v_kind = 'zem' THEN 0 WHEN v_owner IS NOT NULL THEN public.mobility_commission_pct(v_owner, v_kind)
                WHEN v_kind = 'car' THEN public.mobility_num('mobility_ride_commission_pct', 10) END;
  RETURN jsonb_build_object('kind', v_kind, 'service', v_service, 'distance_km', v_km, 'price', v_price, 'deposit', v_deposit,
    'hours', v_hours, 'days', v_days, 'commission_pct', v_pct, 'minutes', CASE WHEN v_km IS NOT NULL THEN GREATEST(3, ceil(v_km * 60 / 25)) END,
    'rate', CASE WHEN v_kind = 'rental' THEN v_rate END,
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2) END,
    'payment', 'wallet');
END $function$;

DROP FUNCTION IF EXISTS public.pos_sale(jsonb, text, text, timestamptz, uuid);
CREATE OR REPLACE FUNCTION public.pos_sale(p_items jsonb, p_payment text DEFAULT 'app'::text, p_offline_id text DEFAULT NULL::text, p_sold_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_seller uuid DEFAULT NULL::uuid, p_payment_ref uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_seller uuid := COALESCE(p_seller, auth.uid()); ex pos_sales; it jsonb; v_items jsonb := '[]'::jsonb; v_total numeric := 0;
  v_pid uuid; v_vid uuid; v_qty numeric; v_price numeric; v_label text; v_code text; v_id uuid; v_paid numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_seller(v_seller) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF p_offline_id IS NOT NULL THEN
    SELECT * INTO ex FROM pos_sales WHERE seller_id = v_seller AND offline_id = p_offline_id;
    IF FOUND THEN RETURN jsonb_build_object('id', ex.id, 'receipt_code', ex.receipt_code, 'total', ex.total, 'duplicate', true); END IF;
  END IF;
  IF p_payment IN ('cash','mobile_money','card','other') THEN
    -- Only sales made offline before cash was switched off may still be synced with their old method.
    IF p_offline_id IS NULL OR COALESCE(p_sold_at, now()) >= public.cash_cutover() THEN
      RAISE EXCEPTION 'CASH_DISABLED|Les ventes se paient désormais dans l''app : faites scanner votre QR d''encaissement au client';
    END IF;
  ELSIF p_payment = 'app' THEN
    IF p_payment_ref IS NULL THEN RAISE EXCEPTION 'Paiement introuvable : le client doit payer par QR'; END IF;
  ELSE
    RAISE EXCEPTION 'Moyen de paiement inconnu';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Panier vide'; END IF;
  IF NOT public.hit_rate_limit('pos:' || v_seller, 2000, 86400) THEN RAISE EXCEPTION 'Trop de ventes aujourd''hui'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_pid := NULLIF(it->>'product_id', '')::uuid; v_vid := NULLIF(it->>'variant_id', '')::uuid;
    v_qty := GREATEST(COALESCE((it->>'qty')::numeric, 1), 0.001);
    v_price := NULLIF(it->>'unit_price', '')::numeric; v_label := left(btrim(COALESCE(it->>'label', '')), 120);
    IF v_pid IS NOT NULL THEN
      SELECT COALESCE(NULLIF(v_label, ''), p.title), COALESCE(v_price, (SELECT v.price FROM product_variants v WHERE v.id = v_vid AND v.product_id = p.id), p.price)
      INTO v_label, v_price FROM products p WHERE p.id = v_pid AND p.seller_id = v_seller;
      IF NOT FOUND THEN RAISE EXCEPTION 'Article inconnu dans votre catalogue'; END IF;
      IF v_vid IS NOT NULL THEN UPDATE product_variants SET stock = GREATEST(stock - ceil(v_qty)::int, 0) WHERE id = v_vid AND product_id = v_pid; END IF;
      UPDATE products SET stock = GREATEST(COALESCE(stock, 0) - ceil(v_qty)::int, 0) WHERE id = v_pid;
    END IF;
    IF v_price IS NULL OR v_price < 0 OR v_label = '' THEN RAISE EXCEPTION 'Indiquez le nom et le prix de chaque article'; END IF;
    v_items := v_items || jsonb_build_array(jsonb_build_object('product_id', v_pid, 'variant_id', v_vid, 'label', v_label, 'qty', v_qty, 'unit_price', v_price));
    v_total := v_total + round(v_qty * v_price);
  END LOOP;
  IF p_payment = 'app' THEN
    SELECT amount INTO v_paid FROM wallet_transactions WHERE reference_id = p_payment_ref AND user_id = v_seller AND type = 'qr_payment'
      AND amount > 0 AND created_at > now() - interval '2 hours';
    IF NOT FOUND THEN RAISE EXCEPTION 'Paiement introuvable ou trop ancien'; END IF;
    IF round(v_paid) < v_total THEN RAISE EXCEPTION 'Paiement reçu (% F) inférieur au total (% F)', round(v_paid), v_total; END IF;
    IF EXISTS (SELECT 1 FROM pos_sales WHERE payment_ref = p_payment_ref) THEN RAISE EXCEPTION 'Ce paiement est déjà lié à une vente'; END IF;
  END IF;
  LOOP
    v_code := public._ticket_code() || public._ticket_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM pos_sales WHERE receipt_code = v_code);
  END LOOP;
  INSERT INTO pos_sales (seller_id, cashier_id, offline_id, receipt_code, items, total, payment_method, sold_at, payment_ref)
  VALUES (v_seller, auth.uid(), p_offline_id, v_code, v_items, v_total, p_payment,
    LEAST(GREATEST(COALESCE(p_sold_at, now()), now() - interval '14 days'), now()), CASE WHEN p_payment = 'app' THEN p_payment_ref END)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'receipt_code', v_code, 'total', v_total);
END $function$;
REVOKE ALL ON FUNCTION public.pos_sale(jsonb, text, text, timestamptz, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_sale(jsonb, text, text, timestamptz, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.scan_parcel(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l shipping_labels; o orders; d delivery_requests; pc parcels; v_uid uuid := auth.uid(); v_shop text; v_title text;
        v_base jsonb; v_dispute uuid; v_code text; v_tok text := lower(btrim(COALESCE(p_token, '')));
BEGIN
  -- Simple parcel?
  SELECT * INTO pc FROM parcels WHERE qr_token = v_tok;
  IF FOUND THEN
    SELECT * INTO d FROM delivery_requests WHERE parcel_id = pc.id AND status NOT IN ('cancelled','declined') ORDER BY created_at DESC LIMIT 1;
    v_base := jsonb_build_object('found', true, 'kind', 'parcel', 'ref', pc.ref, 'title', pc.description, 'shop', NULL, 'quantity', 1,
      'status', pc.status, 'delivery_status', COALESCE(d.status, pc.status), 'scanned_at', d.handed_over_at,
      'delivered_at', COALESCE(d.delivered_at, pc.delivered_at), 'due_at', d.due_at, 'fragile', pc.fragile);
    IF v_uid IS NULL THEN RETURN v_base || jsonb_build_object('role', 'guest'); END IF;
    IF d.id IS NOT NULL AND d.driver_id = v_uid THEN
      IF d.status = 'accepted' THEN PERFORM public._pickup_delivery(d.id, v_uid, 'qr'); SELECT * INTO d FROM delivery_requests WHERE id = d.id; END IF;
      RETURN v_base || jsonb_build_object('role', 'driver', 'delivery_status', d.status, 'delivery_id', d.id, 'due_at', d.due_at,
        'pickup_address', pc.pickup_address, 'delivery_address', pc.dropoff_address,
        'pickup_instructions', pc.pickup_instructions, 'delivery_instructions', pc.dropoff_instructions,
        'pickup', d.pickup_location, 'destination', d.delivery_location,
        -- the recipient's name and phone only once the driver has the parcel, until it is delivered
        'recipient_name', CASE WHEN d.status = 'picked_up' THEN pc.recipient_name END,
        'recipient_phone', CASE WHEN d.status = 'picked_up' THEN pc.recipient_phone END,
        'cash_to_collect', NULLIF(d.cash_to_collect, 0), 'pickup_cash', NULLIF(d.pickup_cash, 0));
    END IF;
    IF v_uid = pc.sender_id THEN
      RETURN v_base || jsonb_build_object('role', 'sender', 'parcel_id', pc.id, 'delivery_id', d.id, 'track_token', pc.track_token);
    END IF;
    RETURN v_base || jsonb_build_object('role', 'other');
  END IF;

  SELECT * INTO l FROM shipping_labels WHERE qr_token = v_tok;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT * INTO o FROM orders WHERE id = l.order_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT name INTO v_shop FROM shops WHERE owner_id = o.seller_id;
  SELECT title INTO v_title FROM products WHERE id = o.product_id;
  SELECT * INTO d FROM delivery_requests WHERE order_id = o.id AND status NOT IN ('cancelled','declined') ORDER BY created_at DESC LIMIT 1;

  v_base := jsonb_build_object('found', true, 'kind', 'order', 'ref', upper(left(o.id::text, 8)), 'shop', v_shop, 'title', v_title,
    'quantity', o.quantity, 'status', o.status, 'delivery_status', COALESCE(d.status, o.delivery_status),
    'scanned_at', l.scanned_at, 'delivered_at', COALESCE(d.delivered_at, o.actual_delivery), 'due_at', d.due_at);

  IF v_uid IS NULL THEN RETURN v_base || jsonb_build_object('role', 'guest'); END IF;

  IF d.id IS NOT NULL AND d.driver_id = v_uid THEN
    IF d.status = 'accepted' THEN PERFORM public._pickup_delivery(d.id, v_uid, 'qr'); SELECT * INTO d FROM delivery_requests WHERE id = d.id; END IF;
    RETURN v_base || jsonb_build_object('role', 'driver', 'delivery_status', d.status, 'delivery_id', d.id, 'due_at', d.due_at,
      'pickup_address', COALESCE(l.pickup_address, d.pickup_address), 'delivery_address', COALESCE(d.delivery_address, l.delivery_address),
      'pickup_instructions', l.pickup_instructions, 'delivery_instructions', l.delivery_instructions,
      'pickup', d.pickup_location, 'destination', d.delivery_location,
      'cash_to_collect', CASE WHEN o.payment_mode = 'cod' THEN COALESCE(d.cash_to_collect, o.total_price + COALESCE(d.total_delivery_price, 0)) ELSE NULLIF(d.cash_to_collect, 0) END, 'app_due', public._app_due(o, d));
  END IF;

  IF v_uid = o.buyer_id THEN
    SELECT id INTO v_dispute FROM disputes WHERE order_id = o.id AND status NOT IN ('resolved','closed','rejected') LIMIT 1;
    IF o.payment_mode = 'cod' THEN SELECT code INTO v_code FROM order_codes WHERE order_id = o.id AND used_at IS NULL; END IF;
    RETURN v_base || jsonb_build_object('role', 'buyer', 'order_id', o.id, 'payment_mode', o.payment_mode, 'delivery_id', d.id,
      'can_confirm', (o.payment_mode <> 'cod' AND o.payment_status = 'paid' AND o.status IN ('pending','confirmed','processing','shipped'))
                     OR (o.payment_mode = 'cod' AND o.status IN ('confirmed','processing','shipped')),
      'cash_to_collect', CASE WHEN o.payment_mode = 'cod' THEN COALESCE(NULLIF(d.cash_to_collect, 0), o.total_price + COALESCE(d.total_delivery_price, 0)) END,
      'can_dispute', v_dispute IS NULL AND o.status NOT IN ('cancelled','refunded')
                     AND NOT (o.status = 'pending' AND o.payment_status <> 'paid')
                     AND NOT (o.status = 'completed' AND o.updated_at < now() - interval '14 days'),
      'dispute_id', v_dispute, 'handover_code', v_code, 'app_due', public._app_due(o, d));
  END IF;

  IF public.can_manage_seller(o.seller_id) THEN
    RETURN v_base || jsonb_build_object('role', 'seller', 'order_id', o.id, 'delivery_id', d.id);
  END IF;

  RETURN v_base || jsonb_build_object('role', 'other');
END $function$;

CREATE OR REPLACE FUNCTION public._app_due(o orders, d delivery_requests) RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT round(CASE WHEN o.payment_mode = 'app_on_delivery' AND o.payment_status = 'awaiting_payment' AND o.status NOT IN ('cancelled','refunded','completed')
                    THEN o.total_price + COALESCE(o.buyer_fee, 0) ELSE 0 END
         + CASE WHEN d.status IN ('pending','accepted','picked_up','delivered') THEN COALESCE(d.app_to_collect, 0) ELSE 0 END)
$$;
REVOKE ALL ON FUNCTION public._app_due(orders, delivery_requests) FROM PUBLIC, anon, authenticated;

-- What is still to pay in the app for an order (the order itself if "pay at reception", plus an unpaid delivery fee).
CREATE OR REPLACE FUNCTION public.order_app_due(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; v_order numeric := 0; v_del numeric := 0;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order AND (buyer_id = auth.uid() OR public.can_manage_seller(seller_id)
    OR EXISTS (SELECT 1 FROM delivery_requests d WHERE d.order_id = p_order AND d.driver_id = auth.uid()));
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.payment_mode = 'app_on_delivery' AND o.payment_status = 'awaiting_payment' AND o.status NOT IN ('cancelled','refunded','completed') THEN
    v_order := o.total_price + COALESCE(o.buyer_fee, 0);
  END IF;
  SELECT COALESCE(sum(app_to_collect), 0) INTO v_del FROM delivery_requests WHERE order_id = p_order AND status IN ('pending','accepted','picked_up','delivered');
  RETURN jsonb_build_object('order', round(v_order), 'delivery', round(v_del), 'total', round(v_order + v_del), 'paid', (v_order + v_del) = 0);
END $$;

-- The buyer pays in the app (wallet) what is due: at the door, or any time before. Funds go to escrow as for a prepaid order.
CREATE OR REPLACE FUNCTION public.pay_order_in_app(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); o orders; d delivery_requests; v_order numeric := 0; v_del numeric := 0; v_total numeric;
  v_hold timestamptz; v_seller_fee numeric; v_has_del boolean := false;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte complet pour payer avec votre portefeuille'; END IF;
  IF NOT public.hit_rate_limit('payorder:' || uid, 30, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order AND buyer_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.status IN ('cancelled','refunded','completed') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
  IF o.payment_mode = 'app_on_delivery' AND o.payment_status = 'awaiting_payment' THEN v_order := o.total_price + COALESCE(o.buyer_fee, 0); END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order AND app_to_collect > 0 AND status IN ('pending','accepted','picked_up','delivered')
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN v_del := d.app_to_collect; v_has_del := true; END IF;
  v_total := round(v_order + v_del);
  IF v_total <= 0 THEN RETURN jsonb_build_object('success', true, 'already', true, 'amount', 0); END IF;

  v_hold := public._withdraw_hold_until(uid);
  IF v_hold > now() THEN RAISE EXCEPTION 'SEC_HOLD|Paiements bloqués jusqu''au % (changement de sécurité récent)', to_char(v_hold AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'); END IF;
  IF v_total >= public._sec_num('security_stepup_pay_threshold', 50000) THEN
    IF EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') AND COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN
      RAISE EXCEPTION 'SEC_REAUTH|Entrez votre code de double authentification';
    END IF;
    IF NOT public.auth_recent(public._sec_num('security_stepup_minutes', 10)::int) THEN RAISE EXCEPTION 'SEC_REAUTH|Confirmez votre identité pour ce paiement'; END IF;
  END IF;

  UPDATE wallets SET balance = balance - v_total, updated_at = now() WHERE user_id = uid AND balance >= v_total;
  IF NOT FOUND THEN RAISE EXCEPTION 'SEC_FUNDS|Solde insuffisant : % F nécessaires. Rechargez votre portefeuille puis réessayez', v_total; END IF;

  IF v_order > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (uid, 'purchase', -v_order, 'Achat commande #' || left(o.id::text, 8) || ' (payé à la réception)', o.id, 'wallet', 'completed');
    v_seller_fee := COALESCE(o.fee_total, 0) - COALESCE(o.buyer_fee, 0);
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
    VALUES (o.id, uid, v_order, o.total_price - v_seller_fee, COALESCE(o.fee_total, 0), 'held');
    UPDATE orders SET payment_status = 'paid', updated_at = now() WHERE id = o.id;
    UPDATE payments SET status = 'completed' WHERE order_id = o.id AND status = 'pending';
  END IF;
  IF v_has_del AND v_del > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (uid, 'purchase', -v_del, 'Livraison commande #' || left(o.id::text, 8), o.id, 'wallet', 'completed');
    UPDATE delivery_requests SET app_to_collect = 0, fee_held = true WHERE id = d.id;
  END IF;

  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'order', 'Paiement reçu dans l''app', 'Commande #' || upper(left(o.id::text, 8)) || ' : ' || v_total || ' F payés par le client. Vous pouvez remettre le colis.',
    jsonb_build_object('order_id', o.id)
  FROM unnest(ARRAY[o.seller_id, CASE WHEN v_has_del THEN d.driver_id END]) u WHERE u IS NOT NULL;
  RETURN jsonb_build_object('success', true, 'amount', v_total);
END $$;

-- Till: the latest QR payment received for at least this amount that is not yet linked to a sale.
CREATE OR REPLACE FUNCTION public.till_find_payment(p_amount numeric, p_seller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seller uuid := COALESCE(p_seller, auth.uid()); r record;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_seller(v_seller) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT t.reference_id, t.amount, t.created_at INTO r FROM wallet_transactions t
  WHERE t.user_id = v_seller AND t.type = 'qr_payment' AND t.amount >= p_amount AND t.created_at > now() - interval '15 minutes'
    AND NOT EXISTS (SELECT 1 FROM pos_sales s WHERE s.payment_ref = t.reference_id)
  ORDER BY t.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('ref', r.reference_id, 'amount', round(r.amount), 'at', r.created_at);
END $$;

REVOKE ALL ON FUNCTION public.order_app_due(uuid), public.pay_order_in_app(uuid), public.till_find_payment(numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_app_due(uuid), public.pay_order_in_app(uuid), public.till_find_payment(numeric, uuid) TO authenticated;
