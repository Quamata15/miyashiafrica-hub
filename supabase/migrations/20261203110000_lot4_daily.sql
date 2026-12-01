-- Lot 4 — everyday life:
--  1. Field agents: they sign up merchants on the spot, verify shops on site, earn a bonus per active shop
--  2. Everyday payments (electricity, water, airtime, TV, school, transport) from the wallet
--  3. Shopping list compared with nearby sellers and reference market prices

-------------------------------------------------------------------------------
-- 1. Field agents
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.field_agents (
  user_id uuid PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended')),
  zone text NOT NULL CHECK (char_length(zone) BETWEEN 2 AND 120),
  motivation text CHECK (motivation IS NULL OR char_length(motivation) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  approved_by uuid
);
ALTER TABLE public.field_agents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own agent profile" ON public.field_agents;
CREATE POLICY "Own agent profile" ON public.field_agents FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.is_field_agent(p_user uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM field_agents WHERE user_id = p_user AND status = 'approved')
$$;

CREATE OR REPLACE FUNCTION public.apply_field_agent(p_zone text, p_motivation text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez votre compte pour devenir agent'; END IF;
  INSERT INTO field_agents (user_id, zone, motivation) VALUES (auth.uid(), btrim(p_zone), left((public.mask_contacts(p_motivation)).masked, 1000))
  ON CONFLICT (user_id) DO UPDATE SET zone = EXCLUDED.zone, motivation = EXCLUDED.motivation WHERE field_agents.status = 'pending';
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_field_agent(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_field_agent(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_field_agent(p_user uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  IF p_status NOT IN ('approved','suspended','pending') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE field_agents SET status = p_status, approved_at = CASE WHEN p_status = 'approved' THEN now() END, approved_by = auth.uid() WHERE user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidature introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message) VALUES (p_user, 'partner',
    CASE p_status WHEN 'approved' THEN 'Vous êtes agent MIYASHI 🎉' WHEN 'suspended' THEN 'Compte agent suspendu' ELSE 'Candidature agent en attente' END,
    CASE p_status WHEN 'approved' THEN 'Inscrivez les commerces de votre zone depuis la page « Agent terrain ».' ELSE 'Contactez le support pour en savoir plus.' END);
END $$;
REVOKE EXECUTE ON FUNCTION public.review_field_agent(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_field_agent(uuid, text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.merchant_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL,
  code text NOT NULL UNIQUE,
  business_name text NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 80),
  business_type text NOT NULL,
  city text,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_by uuid UNIQUE,
  claimed_at timestamptz,
  activated_at timestamptz
);
ALTER TABLE public.merchant_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Agent invites" ON public.merchant_invites;
CREATE POLICY "Agent invites" ON public.merchant_invites FOR SELECT TO authenticated
  USING (agent_id = auth.uid() OR claimed_by = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.agent_invite_merchant(p_name text, p_business_type text, p_city text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_code text;
BEGIN
  IF NOT public.is_field_agent() THEN RAISE EXCEPTION 'Réservé aux agents MIYASHI validés'; END IF;
  IF NOT public.hit_rate_limit('agent_invite:' || auth.uid(), 40, 86400) THEN RAISE EXCEPTION 'Trop d''inscriptions aujourd''hui'; END IF;
  IF p_business_type NOT IN ('boutique','restaurant','traiteur','pressing','lavage','hotel','immobilier','salon','artisan','freelance','particulier','entreprise') THEN
    RAISE EXCEPTION 'Type d''activité inconnu';
  END IF;
  LOOP
    v_code := public._ticket_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM merchant_invites WHERE code = v_code);
  END LOOP;
  INSERT INTO merchant_invites (agent_id, code, business_name, business_type, city, note)
  VALUES (auth.uid(), v_code, left((public.mask_contacts(btrim(p_name))).masked, 80), p_business_type, left(btrim(p_city), 80), left((public.mask_contacts(p_note)).masked, 500));
  RETURN jsonb_build_object('code', v_code);
END $$;
REVOKE EXECUTE ON FUNCTION public.agent_invite_merchant(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_invite_merchant(text, text, text, text) TO authenticated;

-- Public preview of an invitation (business name and agent zone only).
CREATE OR REPLACE FUNCTION public.merchant_invite_info(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('business_name', i.business_name, 'business_type', i.business_type, 'city', i.city, 'claimed', i.claimed_by IS NOT NULL)
  FROM merchant_invites i WHERE i.code = upper(btrim(p_code))
$$;
GRANT EXECUTE ON FUNCTION public.merchant_invite_info(text) TO anon, authenticated;

-- The merchant takes the invitation with their own account: the right space opens and the
-- business page is created with the name and trade the agent entered.
CREATE OR REPLACE FUNCTION public.claim_merchant_invite(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i merchant_invites; v_role app_role; v_slug text; v_shop uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez votre compte (e-mail et mot de passe) pour récupérer votre page'; END IF;
  SELECT * INTO i FROM merchant_invites WHERE code = upper(btrim(p_code)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Code inconnu'; END IF;
  IF i.claimed_by IS NOT NULL THEN
    IF i.claimed_by = auth.uid() THEN RETURN jsonb_build_object('shop_id', (SELECT id FROM shops WHERE owner_id = auth.uid())); END IF;
    RAISE EXCEPTION 'Ce code a déjà été utilisé';
  END IF;
  IF i.agent_id = auth.uid() THEN RAISE EXCEPTION 'Un agent ne peut pas utiliser son propre code'; END IF;
  v_role := CASE WHEN i.business_type IN ('pressing','lavage','salon','artisan','traiteur','hotel','immobilier','freelance') THEN 'provider' ELSE 'seller' END;
  IF NOT public.has_role(auth.uid(), v_role) THEN PERFORM public.assign_own_role(v_role); END IF;
  SELECT id INTO v_shop FROM shops WHERE owner_id = auth.uid();
  IF v_shop IS NULL THEN
    v_slug := trim(BOTH '-' FROM regexp_replace(lower(public.f_unaccent(i.business_name)), '[^a-z0-9]+', '-', 'g'));
    v_slug := left(COALESCE(NULLIF(v_slug, ''), 'boutique'), 40) || '-' || lower(substr(i.code, 1, 4));
    INSERT INTO shops (owner_id, slug, name, city, business_type) VALUES (auth.uid(), v_slug, i.business_name, i.city, i.business_type) RETURNING id INTO v_shop;
  END IF;
  UPDATE merchant_invites SET claimed_by = auth.uid(), claimed_at = now() WHERE id = i.id;
  INSERT INTO notifications (user_id, type, title, message) VALUES (i.agent_id, 'partner', 'Commerce inscrit ✅',
    i.business_name || ' a récupéré sa page. Bonus versé à sa première vente.');
  RETURN jsonb_build_object('shop_id', v_shop, 'role', v_role);
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_merchant_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_merchant_invite(text) TO authenticated;

-- 1 500 FCFA to the agent at the merchant's first completed sale (online or with a ticket paid).
CREATE OR REPLACE FUNCTION public.agent_on_first_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i merchant_invites;
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    SELECT * INTO i FROM merchant_invites WHERE claimed_by = NEW.seller_id AND activated_at IS NULL FOR UPDATE;
    IF FOUND THEN
      UPDATE merchant_invites SET activated_at = now() WHERE id = i.id;
      INSERT INTO wallets (user_id) VALUES (i.agent_id) ON CONFLICT (user_id) DO NOTHING;
      UPDATE wallets SET balance = balance + 1500, total_earned = total_earned + 1500, updated_at = now() WHERE user_id = i.agent_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (i.agent_id, 'agent_bonus', 1500, 'Bonus agent : ' || i.business_name, 'completed');
      INSERT INTO notifications (user_id, type, title, message) VALUES (i.agent_id, 'wallet', 'Bonus agent 🎉', i.business_name || ' a fait sa première vente : 1 500 FCFA crédités.');
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS agent_on_first_sale ON public.orders;
CREATE TRIGGER agent_on_first_sale AFTER UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.agent_on_first_sale();
REVOKE EXECUTE ON FUNCTION public.agent_on_first_sale() FROM PUBLIC, anon, authenticated;

-- An agent (or the admin) visited the place: "Vérifié sur place" badge.
CREATE OR REPLACE FUNCTION public.verify_shop_onsite(p_shop uuid, p_ok boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s shops;
BEGIN
  IF NOT (public.is_field_agent() OR public.is_admin()) THEN RAISE EXCEPTION 'Réservé aux agents MIYASHI'; END IF;
  SELECT * INTO s FROM shops WHERE id = p_shop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Boutique introuvable'; END IF;
  IF s.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas vérifier votre propre boutique'; END IF;
  UPDATE shops SET verified_onsite_at = CASE WHEN p_ok THEN now() END, verified_onsite_by = CASE WHEN p_ok THEN auth.uid() END WHERE id = s.id;
  INSERT INTO notifications (user_id, type, title, message) VALUES (s.owner_id, 'partner',
    CASE WHEN p_ok THEN 'Boutique vérifiée sur place ✅' ELSE 'Vérification sur place retirée' END,
    CASE WHEN p_ok THEN 'Un agent MIYASHI a confirmé votre adresse : le badge s''affiche sur votre page.' ELSE 'Contactez le support pour une nouvelle visite.' END);
END $$;
REVOKE EXECUTE ON FUNCTION public.verify_shop_onsite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_shop_onsite(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_agent_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'status', (SELECT status FROM field_agents WHERE user_id = auth.uid()),
    'zone', (SELECT zone FROM field_agents WHERE user_id = auth.uid()),
    'invites', (SELECT count(*) FROM merchant_invites WHERE agent_id = auth.uid()),
    'claimed', (SELECT count(*) FROM merchant_invites WHERE agent_id = auth.uid() AND claimed_by IS NOT NULL),
    'active', (SELECT count(*) FROM merchant_invites WHERE agent_id = auth.uid() AND activated_at IS NOT NULL),
    'verified', (SELECT count(*) FROM shops WHERE verified_onsite_by = auth.uid()),
    'earned', COALESCE((SELECT sum(amount) FROM wallet_transactions WHERE user_id = auth.uid() AND type = 'agent_bonus'), 0))
$$;
REVOKE EXECUTE ON FUNCTION public.my_agent_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_agent_stats() TO authenticated;

-------------------------------------------------------------------------------
-- 2. Everyday payments
-- Paid from the wallet; the MIYASHI team settles them with the provider and enters the
-- receipt (automatic once an aggregator is connected). Failed = refunded.
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bill_providers (
  id serial PRIMARY KEY,
  country text NOT NULL,
  category text NOT NULL CHECK (category IN ('electricite','eau','credit','internet','tv','ecole','transport')),
  name text NOT NULL,
  ref_label text NOT NULL DEFAULT 'Numéro de compteur ou de client',
  min_amount numeric NOT NULL DEFAULT 100,
  max_amount numeric NOT NULL DEFAULT 500000,
  is_active boolean NOT NULL DEFAULT true,
  note text,
  UNIQUE (country, name)
);
ALTER TABLE public.bill_providers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Bill providers public" ON public.bill_providers;
CREATE POLICY "Bill providers public" ON public.bill_providers FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin edits bill providers" ON public.bill_providers;
CREATE POLICY "Admin edits bill providers" ON public.bill_providers FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.bill_providers (country, category, name, ref_label, min_amount, max_amount) VALUES
  ('TG','electricite','CEET (prépayé Cash Power)','Numéro de compteur',500,300000),
  ('TG','eau','TdE','Numéro de police',500,300000),
  ('TG','credit','Togocom (crédit et forfaits)','Numéro à recharger',100,50000),
  ('TG','credit','Moov Africa Togo (crédit et forfaits)','Numéro à recharger',100,50000),
  ('TG','tv','Canal+ Togo','Numéro d''abonné',1000,100000),
  ('BJ','electricite','SBEE (prépayé)','Numéro de compteur',500,300000),
  ('BJ','eau','SONEB','Numéro de police',500,300000),
  ('BJ','credit','MTN Bénin (crédit et forfaits)','Numéro à recharger',100,50000),
  ('BJ','credit','Moov Africa Bénin (crédit et forfaits)','Numéro à recharger',100,50000),
  ('BJ','tv','Canal+ Bénin','Numéro d''abonné',1000,100000),
  ('CI','electricite','CIE (prépayé et factures)','Numéro de compteur ou référence',500,500000),
  ('CI','eau','SODECI','Référence client',500,500000),
  ('CI','credit','Orange CI (crédit et forfaits)','Numéro à recharger',100,50000),
  ('CI','credit','MTN CI (crédit et forfaits)','Numéro à recharger',100,50000),
  ('CI','credit','Moov Africa CI (crédit et forfaits)','Numéro à recharger',100,50000),
  ('SN','electricite','Senelec (Woyofal et factures)','Numéro de compteur',500,500000),
  ('SN','eau','SEN''EAU','Référence client',500,500000),
  ('SN','credit','Orange Sénégal (crédit et forfaits)','Numéro à recharger',100,50000),
  ('SN','credit','Free Sénégal (crédit et forfaits)','Numéro à recharger',100,50000),
  ('BF','electricite','SONABEL','Numéro de compteur',500,300000),
  ('BF','credit','Orange Burkina (crédit)','Numéro à recharger',100,50000),
  ('ML','electricite','EDM-SA (Isago)','Numéro de compteur',500,300000),
  ('ML','credit','Orange Mali (crédit)','Numéro à recharger',100,50000)
ON CONFLICT (country, name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.bill_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider_id int NOT NULL REFERENCES public.bill_providers(id),
  account_ref text NOT NULL CHECK (char_length(account_ref) BETWEEN 3 AND 40),
  amount numeric NOT NULL CHECK (amount > 0),
  fee numeric NOT NULL DEFAULT 0 CHECK (fee >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  receipt_ref text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processed_by uuid
);
CREATE INDEX IF NOT EXISTS bill_payments_user_idx ON public.bill_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bill_payments_pending_idx ON public.bill_payments (created_at) WHERE status = 'pending';
ALTER TABLE public.bill_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own bills" ON public.bill_payments;
CREATE POLICY "Own bills" ON public.bill_payments FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.pay_bill(p_provider int, p_account_ref text, p_amount numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr bill_providers; v_amt numeric := round(p_amount); v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez votre compte pour payer vos factures'; END IF;
  IF NOT public.hit_rate_limit('pay_bill:' || auth.uid(), 15, 86400) THEN RAISE EXCEPTION 'Trop de paiements aujourd''hui'; END IF;
  SELECT * INTO pr FROM bill_providers WHERE id = p_provider AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service indisponible'; END IF;
  IF v_amt < pr.min_amount OR v_amt > pr.max_amount THEN RAISE EXCEPTION 'Montant entre % et % FCFA', pr.min_amount, pr.max_amount; END IF;
  IF btrim(COALESCE(p_account_ref, '')) !~ '^[A-Za-z0-9 +./-]{3,40}$' THEN RAISE EXCEPTION 'Référence invalide'; END IF;
  UPDATE wallets SET balance = balance - v_amt, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_amt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : rechargez votre portefeuille'; END IF;
  INSERT INTO bill_payments (user_id, provider_id, account_ref, amount) VALUES (auth.uid(), pr.id, btrim(p_account_ref), v_amt) RETURNING id INTO v_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (auth.uid(), 'bill', -v_amt, pr.name || ' — ' || btrim(p_account_ref), v_id, 'completed');
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'partner', 'Paiement à traiter : ' || pr.name, v_amt || ' FCFA — réf. ' || btrim(p_account_ref), jsonb_build_object('bill_id', v_id)
  FROM user_roles ur WHERE ur.role = 'admin';
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.pay_bill(int, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_bill(int, text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.settle_bill(p_id uuid, p_ok boolean, p_ref text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b bill_payments; v_name text;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  SELECT * INTO b FROM bill_payments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR b.status <> 'pending' THEN RAISE EXCEPTION 'Paiement introuvable ou déjà traité'; END IF;
  SELECT name INTO v_name FROM bill_providers WHERE id = b.provider_id;
  IF p_ok THEN
    IF btrim(COALESCE(p_ref, '')) = '' THEN RAISE EXCEPTION 'Saisissez la référence du reçu (code de recharge, numéro de transaction)'; END IF;
    UPDATE bill_payments SET status = 'done', receipt_ref = left(btrim(p_ref), 120), processed_at = now(), processed_by = auth.uid() WHERE id = b.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (b.user_id, 'wallet', v_name || ' payé ✅',
      b.amount || ' FCFA — reçu : ' || left(btrim(p_ref), 120), jsonb_build_object('bill_id', b.id));
  ELSE
    UPDATE bill_payments SET status = 'failed', failure_reason = left(p_ref, 300), processed_at = now(), processed_by = auth.uid() WHERE id = b.id;
    UPDATE wallets SET balance = balance + b.amount, updated_at = now() WHERE user_id = b.user_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (b.user_id, 'bill_refund', b.amount, 'Remboursement ' || v_name, b.id, 'completed');
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (b.user_id, 'wallet', v_name || ' : paiement impossible',
      COALESCE(left(p_ref, 200), 'Référence refusée par le fournisseur.') || ' Montant remboursé sur votre portefeuille.', jsonb_build_object('bill_id', b.id));
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.settle_bill(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_bill(uuid, boolean, text) TO authenticated;

-------------------------------------------------------------------------------
-- 3. Shopping list
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.market_prices (
  id serial PRIMARY KEY,
  label text NOT NULL,
  unit text NOT NULL,
  city text NOT NULL DEFAULT 'Lomé',
  price numeric NOT NULL CHECK (price > 0),
  verified boolean NOT NULL DEFAULT false,   -- shown to shoppers only once checked by the admin
  source text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (label, unit, city)
);
ALTER TABLE public.market_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Market prices public" ON public.market_prices;
CREATE POLICY "Market prices public" ON public.market_prices FOR SELECT USING (verified OR public.is_admin());
DROP POLICY IF EXISTS "Admin edits market prices" ON public.market_prices;
CREATE POLICY "Admin edits market prices" ON public.market_prices FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Starting list for the admin to check and correct (not shown until verified).
INSERT INTO public.market_prices (label, unit, city, price, source) VALUES
  ('Riz parfumé', 'sac de 25 kg', 'Lomé', 18000, 'à vérifier'),
  ('Riz', 'kg', 'Lomé', 700, 'à vérifier'),
  ('Huile végétale', 'bidon de 5 L', 'Lomé', 6500, 'à vérifier'),
  ('Sucre en poudre', 'kg', 'Lomé', 800, 'à vérifier'),
  ('Gari', 'kg', 'Lomé', 500, 'à vérifier'),
  ('Maïs', 'kg', 'Lomé', 350, 'à vérifier'),
  ('Farine de blé', 'kg', 'Lomé', 600, 'à vérifier'),
  ('Oignons', 'kg', 'Lomé', 600, 'à vérifier'),
  ('Tomate concentrée', 'boîte de 400 g', 'Lomé', 600, 'à vérifier'),
  ('Lait concentré sucré', 'boîte', 'Lomé', 650, 'à vérifier'),
  ('Gaz butane', 'bouteille de 12 kg', 'Lomé', 6500, 'à vérifier'),
  ('Savon de ménage', 'morceau', 'Lomé', 250, 'à vérifier')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.shopping_lists (
  user_id uuid PRIMARY KEY,
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 60),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.shopping_lists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own shopping list" ON public.shopping_lists;
CREATE POLICY "Own shopping list" ON public.shopping_lists FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- For each item: the verified market price and the 3 cheapest offers in stock
-- (within 25 km when a position is given, else in the city), promotions included.
CREATE OR REPLACE FUNCTION public.compare_basket(p_items text[], p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL, p_city text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_item text; v_out jsonb := '[]'::jsonb; v_q text; v_near boolean := p_lat IS NOT NULL AND p_lng IS NOT NULL;
BEGIN
  FOREACH v_item IN ARRAY p_items[1:30] LOOP
    v_q := public.f_unaccent(lower(btrim(v_item)));
    CONTINUE WHEN char_length(v_q) < 2;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'item', btrim(v_item),
      'ref', (SELECT jsonb_build_object('price', m.price, 'unit', m.unit, 'city', m.city) FROM market_prices m
              WHERE m.verified AND public.f_unaccent(lower(m.label)) LIKE '%' || v_q || '%' AND (p_city IS NULL OR m.city ILIKE p_city)
              ORDER BY m.updated_at DESC LIMIT 1),
      'offers', COALESCE((SELECT jsonb_agg(o ORDER BY (o->>'price')::numeric, (o->>'distance_km')::numeric NULLS LAST) FROM (
        SELECT jsonb_build_object('product_id', p.id, 'title', p.title, 'price', public.quote_product_price(p.id, NULL, 1),
          'list_price', p.price, 'image', p.images[1], 'shop', s.name, 'shop_slug', s.slug, 'distance_km', round(n.distance_km::numeric, 1)) o
        FROM products p
        LEFT JOIN shops s ON s.owner_id = p.seller_id
        LEFT JOIN products_near(p_lat, p_lng, 25, 2000) n ON v_near AND n.product_id = p.id
        WHERE p.is_active AND p.deleted_at IS NULL AND COALESCE(p.stock, 0) > 0
          AND public.f_unaccent(lower(p.title)) LIKE '%' || v_q || '%'
          AND (CASE WHEN v_near THEN n.product_id IS NOT NULL WHEN p_city IS NOT NULL THEN p.location ILIKE '%' || p_city || '%' ELSE true END)
        ORDER BY public.quote_product_price(p.id, NULL, 1) LIMIT 3) x), '[]'::jsonb)));
  END LOOP;
  RETURN v_out;
END $$;
GRANT EXECUTE ON FUNCTION public.compare_basket(text[], double precision, double precision, text) TO anon, authenticated;

-------------------------------------------------------------------------------
-- 4. USSD (phones without internet): next savings instalment, paid from the wallet.
-- Called only by the ussd function (service role), with the account found from the phone number.
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ussd_savings(p_user uuid, p_pay boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g savings_goals; v_amt numeric; v_bal numeric;
BEGIN
  SELECT * INTO g FROM savings_goals WHERE user_id = p_user AND status = 'active' AND saved_amount < target_amount
  ORDER BY next_due_date NULLS LAST, created_at LIMIT 1;
  IF NOT FOUND THEN RETURN 'Aucune epargne en cours.'; END IF;
  v_amt := LEAST(COALESCE(g.installment_amount, g.target_amount - g.saved_amount), g.target_amount - g.saved_amount);
  SELECT balance INTO v_bal FROM wallets WHERE user_id = p_user;
  IF NOT p_pay THEN
    RETURN left(g.title, 30) || ' : ' || g.saved_amount || '/' || g.target_amount || ' F. Prochaine tranche ' || v_amt || ' F'
      || COALESCE(' avant le ' || to_char(g.next_due_date, 'DD/MM'), '') || '. Solde ' || COALESCE(v_bal, 0) || ' F.';
  END IF;
  -- contribute_savings checks the caller: act as the account owner inside this transaction only
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM public.contribute_savings(g.id, v_amt);
  RETURN 'Tranche de ' || v_amt || ' F payee pour ' || left(g.title, 30) || '. Merci !';
EXCEPTION WHEN OTHERS THEN
  RETURN 'Paiement impossible : ' || left(SQLERRM, 100);
END $$;
REVOKE EXECUTE ON FUNCTION public.ussd_savings(uuid, boolean) FROM PUBLIC, anon, authenticated;
