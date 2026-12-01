-- Payments: commission by activity and size, 24-hour escrow after delivery, compliance mode,
-- payment providers by country (FedaPay, CinetPay, Flutterwave, Semoa).
--
-- Commission (instead of a flat 10 %):
--   product sales            0.5 % to 1 %   (1 % Free, 0.75 % Pro, 0.5 % Business)
--   small services           3 % to 5 %     (default 4 %, by trade)
--   large services/entities  5 % to 10 %    (hotels, real estate, caterers, companies, or big orders)
--   The admin can set a merchant's rate within these ranges.

-------------------------------------------------------------------------------
-- 1. Platform settings
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Settings are public" ON public.platform_settings;
CREATE POLICY "Settings are public" ON public.platform_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin edits settings" ON public.platform_settings;
CREATE POLICY "Admin edits settings" ON public.platform_settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('compliance_mode', 'false', 'Mode conforme : pas de recharge libre du portefeuille, pas d''épargne ni de factures payées depuis le solde ; chaque achat est payé directement.'),
  ('escrow_hours', '24', 'Heures après la livraison avant le versement automatique au vendeur (sans réclamation).'),
  ('large_service_amount', '500000', 'Montant (FCFA) à partir duquel une prestation est « grande ».')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.setting(p_key text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT value FROM platform_settings WHERE key = p_key
$$;
GRANT EXECUTE ON FUNCTION public.setting(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.compliance_mode()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT value FROM platform_settings WHERE key = 'compliance_mode') = 'true'::jsonb, false)
$$;
GRANT EXECUTE ON FUNCTION public.compliance_mode() TO anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Commission
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commission_rules (
  key text PRIMARY KEY CHECK (key IN ('sale','service_small','service_large')),
  label text NOT NULL,
  rate numeric NOT NULL,
  min_rate numeric NOT NULL,
  max_rate numeric NOT NULL,
  CHECK (min_rate >= 0 AND max_rate <= 0.2 AND min_rate <= rate AND rate <= max_rate)
);
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Commission rules public" ON public.commission_rules;
CREATE POLICY "Commission rules public" ON public.commission_rules FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin edits commission rules" ON public.commission_rules;
CREATE POLICY "Admin edits commission rules" ON public.commission_rules FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
INSERT INTO public.commission_rules (key, label, rate, min_rate, max_rate) VALUES
  ('sale', 'Ventes de produits', 0.01, 0.005, 0.01),
  ('service_small', 'Petites prestations', 0.04, 0.03, 0.05),
  ('service_large', 'Grandes prestations et entreprises', 0.07, 0.05, 0.10)
ON CONFLICT (key) DO NOTHING;

-- Default service rate by trade (within the small or large range of the trade).
CREATE TABLE IF NOT EXISTS public.commission_by_trade (
  business_type text PRIMARY KEY,
  tier text NOT NULL CHECK (tier IN ('service_small','service_large')),
  rate numeric NOT NULL CHECK (rate BETWEEN 0 AND 0.2)
);
ALTER TABLE public.commission_by_trade ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Trade commission public" ON public.commission_by_trade;
CREATE POLICY "Trade commission public" ON public.commission_by_trade FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin edits trade commission" ON public.commission_by_trade;
CREATE POLICY "Admin edits trade commission" ON public.commission_by_trade FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
INSERT INTO public.commission_by_trade (business_type, tier, rate) VALUES
  ('particulier','service_small',0.03), ('artisan','service_small',0.03), ('pressing','service_small',0.03), ('lavage','service_small',0.03),
  ('salon','service_small',0.035), ('boutique','service_small',0.04), ('restaurant','service_small',0.04), ('freelance','service_small',0.05),
  ('traiteur','service_large',0.06), ('hotel','service_large',0.07), ('immobilier','service_large',0.08), ('entreprise','service_large',0.08)
ON CONFLICT (business_type) DO NOTHING;

-- A merchant's own rate, set by the admin (activity, size, negotiation).
CREATE TABLE IF NOT EXISTS public.merchant_commissions (
  user_id uuid PRIMARY KEY,
  sale_rate numeric CHECK (sale_rate IS NULL OR sale_rate BETWEEN 0 AND 0.2),
  service_rate numeric CHECK (service_rate IS NULL OR service_rate BETWEEN 0 AND 0.2),
  note text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.merchant_commissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own commission" ON public.merchant_commissions;
CREATE POLICY "Own commission" ON public.merchant_commissions FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "Admin sets commission" ON public.merchant_commissions;
CREATE POLICY "Admin sets commission" ON public.merchant_commissions FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Rate (fraction) for a sale or a service of this merchant.
CREATE OR REPLACE FUNCTION public.commission_rate(p_seller uuid, p_kind text, p_amount numeric DEFAULT 0)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m merchant_commissions; r commission_rules; t commission_by_trade; v_tier text; v_rate numeric; v_plan text;
BEGIN
  SELECT * INTO m FROM merchant_commissions WHERE user_id = p_seller;
  IF p_kind = 'product' THEN
    SELECT * INTO r FROM commission_rules WHERE key = 'sale';
    v_plan := (public.current_plan(p_seller)).id;
    v_rate := COALESCE(m.sale_rate, CASE v_plan WHEN 'business' THEN r.min_rate WHEN 'pro' THEN round((r.min_rate + r.max_rate) / 2, 4) ELSE r.rate END);
    RETURN LEAST(GREATEST(v_rate, r.min_rate), r.max_rate);
  END IF;
  SELECT c.* INTO t FROM commission_by_trade c JOIN shops s ON s.business_type = c.business_type WHERE s.owner_id = p_seller;
  v_tier := CASE WHEN t.tier = 'service_large' OR COALESCE(p_amount, 0) >= COALESCE((public.setting('large_service_amount'))::numeric, 500000)
                 THEN 'service_large' ELSE 'service_small' END;
  SELECT * INTO r FROM commission_rules WHERE key = v_tier;
  v_rate := COALESCE(m.service_rate, CASE WHEN t.tier = v_tier THEN t.rate END, r.rate);
  -- An admin-set rate may sit anywhere between the small minimum and the large maximum.
  IF m.service_rate IS NOT NULL THEN
    RETURN LEAST(GREATEST(v_rate, (SELECT min_rate FROM commission_rules WHERE key = 'service_small')), (SELECT max_rate FROM commission_rules WHERE key = 'service_large'));
  END IF;
  RETURN LEAST(GREATEST(v_rate, r.min_rate), r.max_rate);
END $$;
GRANT EXECUTE ON FUNCTION public.commission_rate(uuid, text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_fee(p_seller uuid, p_kind text, p_amount numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT round(COALESCE(p_amount, 0) * public.commission_rate(p_seller, p_kind, p_amount))
$$;
REVOKE EXECUTE ON FUNCTION public.platform_fee(uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_fee(uuid, text, numeric) TO authenticated;

-- What a merchant pays, for their dashboard.
CREATE OR REPLACE FUNCTION public.my_commission()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'sale', public.commission_rate(auth.uid(), 'product', 0),
    'service', public.commission_rate(auth.uid(), 'service', 0),
    'service_large', public.commission_rate(auth.uid(), 'service', COALESCE((public.setting('large_service_amount'))::numeric, 500000)),
    'large_from', COALESCE((public.setting('large_service_amount'))::numeric, 500000),
    'custom', EXISTS (SELECT 1 FROM merchant_commissions WHERE user_id = auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.my_commission() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_commission() TO authenticated;

-------------------------------------------------------------------------------
-- 3. Payment providers by country
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_routes (
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  provider text NOT NULL CHECK (provider IN ('fedapay','cinetpay','flutterwave','semoa')),
  priority int NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (country, provider)
);
ALTER TABLE public.payment_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Routes public" ON public.payment_routes;
CREATE POLICY "Routes public" ON public.payment_routes FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin edits routes" ON public.payment_routes;
CREATE POLICY "Admin edits routes" ON public.payment_routes FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
INSERT INTO public.payment_routes (country, provider, priority, enabled) VALUES
  ('TG','fedapay',1,true), ('TG','semoa',2,false), ('TG','cinetpay',3,true),
  ('BJ','fedapay',1,true), ('BJ','cinetpay',2,true),
  ('CI','cinetpay',1,true), ('CI','fedapay',2,true),
  ('SN','cinetpay',1,true), ('SN','fedapay',2,true),
  ('ML','cinetpay',1,true), ('BF','cinetpay',1,true), ('BF','fedapay',2,true),
  ('NE','fedapay',1,true), ('NE','cinetpay',2,true),
  ('CM','cinetpay',1,true), ('CM','flutterwave',2,true),
  ('GA','flutterwave',1,true), ('GA','cinetpay',2,true),
  ('GH','flutterwave',1,true), ('NG','flutterwave',1,true)
ON CONFLICT (country, provider) DO NOTHING;

-- Payments made through CinetPay, Flutterwave or Semoa (FedaPay keeps its own table).
CREATE TABLE IF NOT EXISTS public.provider_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('cinetpay','flutterwave','semoa')),
  user_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),          -- FCFA credited on success
  charge_amount numeric NOT NULL CHECK (charge_amount > 0),
  charge_currency text NOT NULL,                        -- XOF, XAF, GHS, NGN
  country text,
  checkout_id uuid,
  return_path text,
  external_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','failed','cancelled')),
  credited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provider_payments_user_idx ON public.provider_payments (user_id, created_at DESC);
ALTER TABLE public.provider_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own provider payments" ON public.provider_payments;
CREATE POLICY "Own provider payments" ON public.provider_payments FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Called by the payment function after checking the status with the provider's own API.
-- Idempotent; refuses an amount or currency that does not match what was asked.
CREATE OR REPLACE FUNCTION public.credit_from_provider(p_id uuid, p_status text, p_paid_amount numeric, p_paid_currency text, p_external text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t provider_payments; v_checkout jsonb;
BEGIN
  SELECT * INTO t FROM provider_payments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown payment %', p_id; END IF;
  IF t.credited_at IS NOT NULL THEN RETURN jsonb_build_object('credited', false, 'reason', 'already_credited'); END IF;
  IF p_status <> 'approved' THEN
    UPDATE provider_payments SET status = CASE WHEN p_status IN ('failed','cancelled') THEN p_status ELSE status END, external_id = COALESCE(p_external, external_id) WHERE id = t.id;
    RETURN jsonb_build_object('credited', false, 'reason', p_status);
  END IF;
  IF upper(COALESCE(p_paid_currency, '')) <> upper(t.charge_currency) OR COALESCE(p_paid_amount, 0) < t.charge_amount THEN
    UPDATE provider_payments SET status = 'failed', external_id = COALESCE(p_external, external_id) WHERE id = t.id;
    RAISE EXCEPTION 'Amount or currency mismatch for payment %', p_id;
  END IF;
  UPDATE provider_payments SET status = 'approved', external_id = COALESCE(p_external, external_id), credited_at = now() WHERE id = t.id;
  INSERT INTO wallets (user_id) VALUES (t.user_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + t.amount, updated_at = now() WHERE user_id = t.user_id;
  INSERT INTO wallet_transactions (user_id, type, amount, status, payment_method, reference_id, description, metadata)
  VALUES (t.user_id, 'deposit', t.amount, 'completed', t.provider, t.id,
    CASE WHEN t.checkout_id IS NULL THEN 'Recharge ' || t.provider ELSE 'Paiement ' || t.provider END,
    jsonb_build_object('provider', t.provider, 'external_id', p_external, 'charged', t.charge_amount, 'currency', t.charge_currency));
  IF t.checkout_id IS NOT NULL THEN
    v_checkout := public._finalize_checkout(t.checkout_id);
  ELSE
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (t.user_id, 'wallet', 'Paiement confirmé', 'Votre portefeuille a été crédité de ' || t.amount || ' FCFA.', jsonb_build_object('payment_id', t.id));
  END IF;
  RETURN jsonb_build_object('credited', true, 'amount', t.amount, 'checkout', v_checkout);
END $$;
REVOKE EXECUTE ON FUNCTION public.credit_from_provider(uuid, text, numeric, text, text) FROM PUBLIC, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Compliance mode: no free top-up, no savings, no bills paid from the balance
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_compliance() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF public.compliance_mode() THEN
    RAISE EXCEPTION '%', CASE TG_TABLE_NAME
      WHEN 'savings_goals' THEN 'L''épargne est momentanément indisponible. Payez directement votre achat par mobile money.'
      WHEN 'bill_payments' THEN 'Le paiement des factures depuis le portefeuille est momentanément indisponible.'
      ELSE 'Service momentanément indisponible.' END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_compliance ON public.savings_goals;
CREATE TRIGGER guard_compliance BEFORE INSERT ON public.savings_goals FOR EACH ROW EXECUTE FUNCTION public.guard_compliance();
DROP TRIGGER IF EXISTS guard_compliance ON public.bill_payments;
CREATE TRIGGER guard_compliance BEFORE INSERT ON public.bill_payments FOR EACH ROW EXECUTE FUNCTION public.guard_compliance();

-------------------------------------------------------------------------------
-- 5. Every payment uses the new commission; escrow released 24 h after delivery without a claim
-------------------------------------------------------------------------------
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
  v_zone_fee numeric;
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

  IF v_mode = 'wallet' AND v_total > 0 THEN
    UPDATE wallets SET balance = balance - v_total, updated_at = now() WHERE user_id = p_buyer AND balance >= v_total;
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
    delivery_fee_estimate, address_id, source, source_id)
  VALUES (p_buyer, v_seller, v_product_id, v_service_id, v_qty, v_total, v_unit, 'pending',
    CASE WHEN v_mode = 'cod' THEN 'cod_pending' ELSE 'paid' END,
    v_ship,
    CASE WHEN COALESCE(p->>'promo_code','') <> '' THEN concat_ws(' ', p->>'notes', '[Promo: ' || (p->>'promo_code') || ']') ELSE p->>'notes' END,
    v_variant_id, v_vlabel, v_mode, v_fulfil, NULLIF(p->>'pickup_point_id','')::uuid, NULLIF(p->>'delivery_zone_id','')::uuid,
    v_zone_fee, v_address_id, COALESCE(p->>'source','checkout'), NULLIF(p->>'source_id','')::uuid)
  RETURNING id INTO v_order;

  IF v_mode = 'wallet' THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (p_buyer, 'purchase', -v_total, 'Achat commande #' || left(v_order::text, 8), v_order, 'wallet', 'completed');
  END IF;

  INSERT INTO payments (order_id, payer_id, amount, payment_method, status, metadata)
  VALUES (v_order, p_buyer, v_total, v_mode, CASE WHEN v_mode = 'cod' THEN 'pending' ELSE 'completed' END,
    jsonb_build_object('promo_code', p->>'promo_code', 'discount', v_discount, 'source', p->>'source'));

  IF v_mode <> 'cod' THEN
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
    VALUES (v_order, p_buyer, v_total, v_total - public.platform_fee(v_seller, CASE WHEN v_product_id IS NOT NULL THEN 'product' ELSE 'service' END, v_total),
      public.platform_fee(v_seller, CASE WHEN v_product_id IS NOT NULL THEN 'product' ELSE 'service' END, v_total), 'held');
  END IF;

  IF v_product_id IS NOT NULL THEN
    INSERT INTO order_codes (order_id, buyer_id, code) VALUES (v_order, p_buyer, lpad((floor(random() * 1000000))::int::text, 6, '0'));
  END IF;

  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_seller, 'order', 'Nouvelle commande',
    'Commande #' || left(v_order::text, 8) || ' — ' || v_total::text || ' FCFA' || CASE WHEN v_mode = 'cod' THEN ' (paiement à la livraison)' ELSE '' END,
    jsonb_build_object('order_id', v_order));

  RETURN jsonb_build_object('success', true, 'order_id', v_order, 'total_price', v_total, 'discount', v_discount);
END $function$;

CREATE OR REPLACE FUNCTION public.accept_quote(p_quote_id uuid, p_address text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q quotes; v_order uuid; v_notes text;
BEGIN
  SELECT * INTO q FROM quotes WHERE id = p_quote_id AND client_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR q.status <> 'sent' THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF q.valid_until < current_date THEN UPDATE quotes SET status = 'expired' WHERE id = q.id; RAISE EXCEPTION 'Devis expiré'; END IF;
  UPDATE wallets SET balance = balance - q.total, updated_at = now() WHERE user_id = auth.uid() AND balance >= q.total;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  v_notes := 'Devis : ' || q.title ||
    CASE WHEN q.start_date IS NOT NULL THEN ' · début ' || to_char(q.start_date, 'DD/MM/YYYY') ELSE '' END ||
    CASE WHEN q.duration_days IS NOT NULL THEN ' · ' || q.duration_days || ' j' ELSE '' END ||
    CASE WHEN q.on_site THEN ' · sur place : ' || COALESCE(q.location, '') ELSE '' END ||
    CASE WHEN q.terms IS NOT NULL THEN E'\nConditions acceptées : ' || left(q.terms, 1500) ELSE '' END;
  INSERT INTO orders (buyer_id, seller_id, service_id, quantity, total_price, unit_price, status, payment_status, shipping_address, notes, payment_mode, source, source_id)
  VALUES (auth.uid(), q.provider_id, q.service_id, 1, q.total, q.total, 'pending', 'paid', COALESCE(p_address, q.location, ''), v_notes, 'wallet', 'quote', q.id)
  RETURNING id INTO v_order;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
  VALUES (auth.uid(), 'purchase', -q.total, 'Devis accepté : ' || q.title, v_order, 'wallet', 'completed');
  INSERT INTO payments (order_id, payer_id, amount, payment_method, status, metadata) VALUES (v_order, auth.uid(), q.total, 'wallet', 'completed', jsonb_build_object('quote_id', q.id));
  INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status)
  VALUES (v_order, auth.uid(), q.total, q.total - public.platform_fee(q.provider_id, 'service', q.total), public.platform_fee(q.provider_id, 'service', q.total), 'held');
  UPDATE quotes SET status = 'accepted', order_id = v_order, terms_accepted_at = now() WHERE id = q.id;
  IF q.request_id IS NOT NULL THEN UPDATE service_requests SET status = 'accepted', updated_at = now() WHERE id = q.request_id; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (q.provider_id, 'quote', 'Devis accepté et payé 🎉',
    q.title || ' — ' || q.total::text || ' FCFA sont bloqués en séquestre : vous pouvez commencer.', jsonb_build_object('quote_id', q.id, 'order_id', v_order));
  RETURN jsonb_build_object('success', true, 'order_id', v_order);
END $function$;

CREATE OR REPLACE FUNCTION public.confirm_handover(p_order_id uuid, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o orders; c order_codes; d delivery_requests; v_driver uuid; v_comm numeric;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order_id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  v_driver := d.driver_id;
  IF NOT (public.can_manage_seller(o.seller_id) OR auth.uid() = v_driver
          OR (o.pickup_point_id IS NOT NULL AND to_regclass('public.pickup_points') IS NOT NULL AND public.is_pickup_partner(o.pickup_point_id))) THEN
    RAISE EXCEPTION 'Non autorisé';
  END IF;
  SELECT * INTO c FROM order_codes WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pas de code pour cette commande'; END IF;
  IF c.used_at IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF c.attempts >= 5 THEN RAISE EXCEPTION 'Trop d''essais : contactez le support'; END IF;
  IF c.code <> trim(COALESCE(p_code, '')) THEN
    UPDATE order_codes SET attempts = attempts + 1 WHERE order_id = p_order_id;
    RETURN jsonb_build_object('success', false, 'error', 'Code incorrect', 'attempts_left', 4 - c.attempts);
  END IF;
  UPDATE order_codes SET used_at = now() WHERE order_id = p_order_id;

  IF o.payment_mode = 'cod' THEN
    v_comm := public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price);
    UPDATE orders SET status = 'completed', payment_status = 'paid', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id;
    UPDATE payments SET status = 'completed' WHERE order_id = o.id;
    INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
    IF v_driver IS NOT NULL AND v_driver <> o.seller_id THEN
      UPDATE wallets SET balance = balance + (o.total_price - v_comm), total_earned = total_earned + (o.total_price - v_comm), updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'escrow_release', o.total_price - v_comm, 'Vente payée à la livraison #' || left(o.id::text, 8), o.id, 'completed');
      UPDATE driver_profiles SET commission_balance = COALESCE(commission_balance, 0) + o.total_price + COALESCE(d.commission, 0) WHERE user_id = v_driver;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_driver, 'delivery', 'Espèces à reverser',
        'Vous avez encaissé ' || round(o.total_price + COALESCE(d.total_delivery_price, 0)) || ' FCFA. Gardez votre livraison (' ||
        round(COALESCE(d.total_delivery_price, 0) - COALESCE(d.commission, 0)) || ' FCFA) et reversez ' || round(o.total_price + COALESCE(d.commission, 0)) || ' FCFA depuis votre portefeuille.',
        jsonb_build_object('order_id', o.id));
    ELSE
      UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'commission', -v_comm, 'Commission paiement à la livraison #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status, released_at)
    VALUES (o.id, o.buyer_id, o.total_price, o.total_price - v_comm, v_comm, 'released', now());
  ELSE
    UPDATE orders SET status = 'shipped', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id AND status NOT IN ('completed','cancelled');
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.buyer_id, 'order', 'Commande remise',
    'La remise de la commande #' || left(o.id::text, 8) || ' est confirmée.' ||
    CASE WHEN o.payment_mode <> 'cod' THEN ' Confirmez la réception pour libérer le paiement.' ELSE '' END, jsonb_build_object('order_id', o.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.confirm_order_reception(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_order orders; v_escrow escrow_transactions; v_delivery delivery_requests; v_seller_amount numeric; v_driver_amount numeric;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id AND buyer_id = auth.uid() AND status = 'shipped' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found or not authorized'; END IF;
  UPDATE orders SET status = 'completed', delivery_status = 'delivered', updated_at = now() WHERE id = p_order_id;
  SELECT * INTO v_escrow FROM escrow_transactions WHERE order_id = p_order_id AND status = 'held' FOR UPDATE;
  IF FOUND THEN
    UPDATE escrow_transactions SET status = 'released', released_at = now() WHERE id = v_escrow.id;
    v_seller_amount := COALESCE(v_escrow.seller_amount, v_order.total_price - public.platform_fee(v_order.seller_id, CASE WHEN v_order.product_id IS NOT NULL THEN 'product' ELSE 'service' END, v_order.total_price));
    INSERT INTO wallets (user_id, balance, total_earned) VALUES (v_order.seller_id, v_seller_amount, v_seller_amount)
    ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + v_seller_amount, total_earned = wallets.total_earned + v_seller_amount, updated_at = now();
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id)
    VALUES (v_order.seller_id, 'escrow_release', v_seller_amount, 'Vente commande #' || left(p_order_id::text, 8), p_order_id);
  END IF;
  SELECT * INTO v_delivery FROM delivery_requests WHERE order_id = p_order_id AND status = 'delivered' AND fee_held ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND AND v_delivery.driver_id IS NOT NULL THEN
    v_driver_amount := COALESCE(v_delivery.total_delivery_price, 0) - COALESCE(v_delivery.commission, 0);
    UPDATE delivery_requests SET fee_held = false WHERE id = v_delivery.id;
    IF v_driver_amount > 0 THEN
      INSERT INTO wallets (user_id, balance, total_earned) VALUES (v_delivery.driver_id, v_driver_amount, v_driver_amount)
      ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + v_driver_amount, total_earned = wallets.total_earned + v_driver_amount, updated_at = now();
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id)
      VALUES (v_delivery.driver_id, 'escrow_release', v_driver_amount, 'Livraison commande #' || left(p_order_id::text, 8), p_order_id);
    END IF;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.resolve_dispute(p_dispute_id uuid, p_outcome text, p_refund numeric DEFAULT 0, p_resolution text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d disputes; o orders; e escrow_transactions; v_refund numeric; v_rest numeric; v_seller numeric;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  IF p_outcome NOT IN ('refund_full','refund_partial','release','reject') THEN RAISE EXCEPTION 'Décision inconnue'; END IF;
  SELECT * INTO d FROM disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND OR d.status IN ('resolved','closed','rejected') THEN RAISE EXCEPTION 'Litige introuvable ou déjà clos'; END IF;
  SELECT * INTO o FROM orders WHERE id = d.order_id FOR UPDATE;
  SELECT * INTO e FROM escrow_transactions WHERE order_id = o.id AND status = 'held' FOR UPDATE;

  IF p_outcome = 'reject' THEN
    UPDATE disputes SET status = 'rejected', resolution = left(p_resolution, 2000), refund_amount = 0, updated_at = now() WHERE id = d.id;
  ELSE
    IF e.id IS NULL THEN RAISE EXCEPTION 'Aucun paiement bloqué pour cette commande (paiement à la livraison ou déjà libéré) : réglez-le à la main'; END IF;
    v_refund := CASE p_outcome WHEN 'refund_full' THEN e.total_amount WHEN 'release' THEN 0 ELSE LEAST(GREATEST(round(COALESCE(p_refund, 0)), 0), e.total_amount) END;
    IF p_outcome = 'refund_partial' AND (v_refund <= 0 OR v_refund >= e.total_amount) THEN RAISE EXCEPTION 'Montant partiel entre 1 et % FCFA', e.total_amount - 1; END IF;
    v_rest := e.total_amount - v_refund;
    -- same rate as when the order was paid
    v_seller := v_rest - round(v_rest * COALESCE(e.platform_commission / NULLIF(e.total_amount, 0), 0));
    IF v_refund > 0 THEN
      UPDATE wallets SET balance = balance + v_refund, updated_at = now() WHERE user_id = o.buyer_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.buyer_id, 'refund', v_refund, 'Remboursement litige #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    IF v_seller > 0 THEN
      INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
      UPDATE wallets SET balance = balance + v_seller, total_earned = total_earned + v_seller, updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'escrow_release', v_seller, 'Litige réglé #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    UPDATE escrow_transactions SET status = CASE WHEN v_refund = e.total_amount THEN 'refunded' ELSE 'released' END, released_at = now(),
      seller_amount = v_seller, platform_commission = v_rest - v_seller WHERE id = e.id;
    UPDATE orders SET status = CASE WHEN v_refund = e.total_amount THEN 'refunded' ELSE 'completed' END WHERE id = o.id;
    UPDATE disputes SET status = 'resolved', resolution = left(p_resolution, 2000), refund_amount = v_refund, updated_at = now() WHERE id = d.id;
  END IF;
  INSERT INTO dispute_events (dispute_id, user_id, event_type, content) VALUES (d.id, auth.uid(), 'resolution',
    CASE p_outcome WHEN 'reject' THEN 'Réclamation rejetée' WHEN 'release' THEN 'Paiement versé au vendeur' WHEN 'refund_full' THEN 'Remboursement intégral'
      ELSE 'Remboursement partiel de ' || v_refund || ' FCFA' END || COALESCE(' — ' || left(p_resolution, 500), ''));
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'dispute', 'Litige réglé', COALESCE(left(p_resolution, 200), 'Décision prise par l''équipe MIYASHI.'), jsonb_build_object('dispute_id', d.id)
  FROM unnest(ARRAY[d.opened_by, d.against_user]) u WHERE u IS NOT NULL;
  RETURN jsonb_build_object('success', true, 'refund', COALESCE(v_refund, 0));
END $function$;

CREATE OR REPLACE FUNCTION public.accounting_export(p_from date, p_to date, p_seller uuid DEFAULT NULL::uuid)
 RETURNS TABLE(order_date date, order_ref text, label text, payment text, total_ttc numeric, vat_rate numeric, total_ht numeric, vat numeric, commission numeric, net numeric, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    COALESCE(e.platform_commission, public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price)), o.total_price - COALESCE(e.platform_commission, public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price)), o.status
  FROM orders o LEFT JOIN products p ON p.id = o.product_id LEFT JOIN services sv ON sv.id = o.service_id
  LEFT JOIN LATERAL (SELECT platform_commission FROM escrow_transactions x WHERE x.order_id = o.id ORDER BY created_at DESC LIMIT 1) e ON true
  WHERE o.seller_id = v_seller AND (o.created_at AT TIME ZONE 'Africa/Lome')::date BETWEEN p_from AND p_to AND o.status NOT IN ('cancelled')
  ORDER BY o.created_at;
END $function$;

CREATE OR REPLACE FUNCTION public.auto_release_escrow()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; n int := 0;
BEGIN
  FOR r IN SELECT o.id, o.buyer_id FROM orders o
    WHERE o.status = 'shipped' AND o.actual_delivery < now() - make_interval(hours => COALESCE((public.setting('escrow_hours'))::int, 24))
      AND EXISTS (SELECT 1 FROM escrow_transactions e WHERE e.order_id = o.id AND e.status = 'held')
      AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id AND d.status NOT IN ('resolved','closed','rejected'))
  LOOP
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', r.buyer_id, 'role', 'authenticated')::text, true);
    PERFORM public.confirm_order_reception(r.id);
    n := n + 1;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN n;
END $function$;


-- With a 24-hour escrow, the release job runs every hour (it ran once a day for the 7-day rule).
DO $$ BEGIN
  PERFORM cron.unschedule('miyashi-escrow-auto-release') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-escrow-auto-release');
  PERFORM cron.schedule('miyashi-escrow-auto-release', '7 * * * *', 'SELECT public.auto_release_escrow()');
END $$;
