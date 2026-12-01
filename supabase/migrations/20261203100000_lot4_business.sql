-- Lot 4 — for every kind of business, from the roadside shoemaker to the large company:
--  1. Plans (Free, Pro, Business) and the AI assistant add-on, paid from the wallet
--  2. Business pages by trade (template, tagline, editable sections), on-site verification
--  3. Shop AI assistant that answers customers in the inbox (Business plan or add-on)
--  4. Trade modules: restaurant menu, second-hand items, hotel rooms, real-estate visits,
--     drop-off tickets (dry cleaning, car wash, shoemaker, tailoring, repairs)
--  5. In-store till (works offline, synced later) with receipts

-------------------------------------------------------------------------------
-- 1. Plans
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plans (
  id text PRIMARY KEY,
  kind text NOT NULL DEFAULT 'plan' CHECK (kind IN ('plan','addon')),
  name text NOT NULL,
  tagline text,
  price_month numeric NOT NULL DEFAULT 0 CHECK (price_month >= 0),
  max_listings int CHECK (max_listings IS NULL OR max_listings > 0),   -- NULL = unlimited
  ai_replies int NOT NULL DEFAULT 0 CHECK (ai_replies >= 0),            -- assistant replies per month
  features text[] NOT NULL DEFAULT '{}',
  sort int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Plans are public" ON public.plans;
CREATE POLICY "Plans are public" ON public.plans FOR SELECT USING (is_active OR public.is_admin());
DROP POLICY IF EXISTS "Admin edits plans" ON public.plans;
CREATE POLICY "Admin edits plans" ON public.plans FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.plans (id, kind, name, tagline, price_month, max_listings, ai_replies, features, sort) VALUES
  ('gratuit', 'plan', 'Gratuit', 'Pour démarrer sans rien payer', 0, 30, 0,
   ARRAY['Page boutique ou entreprise par métier','30 produits ou services','Paiement sécurisé, livraison et séquestre','Caisse de boutique et reçus','Tickets de dépôt (pressing, lavage, réparation…)','Rendez-vous, devis et factures'], 1),
  ('pro', 'plan', 'Pro', 'Pour les commerces qui grandissent', 2500, 300, 0,
   ARRAY['Tout le Gratuit','300 produits ou services','Badge Pro sur votre page et vos fiches'], 2),
  ('business', 'plan', 'Business', 'Pour les entreprises et grandes boutiques', 9900, NULL, 300,
   ARRAY['Tout le Pro','Produits et services illimités','Assistant IA inclus : 300 réponses par mois','Badge Business'], 3),
  ('assistant', 'addon', 'Assistant IA', 'Répond à vos clients 24 h/24', 3000, NULL, 500,
   ARRAY['500 réponses par mois','Répond avec votre catalogue, vos prix et vos horaires','Prépare la commande et parle de la livraison','Vous reprenez la main à tout moment'], 4)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plan_id text NOT NULL REFERENCES public.plans(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled','expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL,
  auto_renew boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_active ON public.subscriptions (user_id, plan_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS subscriptions_renew_idx ON public.subscriptions (current_period_end) WHERE status = 'active';
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own subscriptions" ON public.subscriptions;
CREATE POLICY "Own subscriptions" ON public.subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Money movements of the new features in the double-entry ledger.
CREATE OR REPLACE FUNCTION public.ledger_counterparty(p_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_type
    WHEN 'deposit' THEN 'external:fedapay'
    WHEN 'purchase' THEN 'escrow'
    WHEN 'escrow_release' THEN 'escrow'
    WHEN 'refund' THEN 'escrow'
    WHEN 'savings' THEN 'hold:savings'
    WHEN 'group_buy' THEN 'hold:group_buy'
    WHEN 'commission' THEN 'platform_revenue'
    WHEN 'withdrawal' THEN 'payout_pending'
    WHEN 'boost' THEN 'platform_revenue'
    WHEN 'subscription' THEN 'platform_revenue'
    WHEN 'bill' THEN 'payout:bills'
    WHEN 'bill_refund' THEN 'payout:bills'
    WHEN 'agent_bonus' THEN 'marketing'
    WHEN 'referral_bonus' THEN 'marketing'
    ELSE 'adjustment' END
$$;

-- The plan a person is on now (Free when nothing paid is running).
CREATE OR REPLACE FUNCTION public.current_plan(p_user uuid DEFAULT auth.uid())
RETURNS public.plans LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT p FROM subscriptions s JOIN plans p ON p.id = s.plan_id
     WHERE s.user_id = p_user AND s.status = 'active' AND s.current_period_end > now() AND p.kind = 'plan'
     ORDER BY p.price_month DESC LIMIT 1),
    (SELECT p FROM plans p WHERE p.id = 'gratuit'))
$$;
GRANT EXECUTE ON FUNCTION public.current_plan(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.assistant_quota(p_user uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(sum(p.ai_replies), 0)::int FROM subscriptions s JOIN plans p ON p.id = s.plan_id
  WHERE s.user_id = p_user AND s.status = 'active' AND s.current_period_end > now()
$$;
REVOKE EXECUTE ON FUNCTION public.assistant_quota(uuid) FROM PUBLIC, anon, authenticated;

-- Subscribe or renew from the wallet: 1, 3 or 12 months (12 months = 10 paid).
-- Changing plan credits the unused days of the previous one.
CREATE OR REPLACE FUNCTION public.subscribe_plan(p_plan text, p_months int DEFAULT 1)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pl plans; cur record; v_price numeric; v_credit numeric := 0; v_due numeric; v_end timestamptz; v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez votre compte pour choisir une formule'; END IF;
  IF p_months NOT IN (1, 3, 12) THEN RAISE EXCEPTION 'Durée : 1, 3 ou 12 mois'; END IF;
  SELECT * INTO pl FROM plans WHERE id = p_plan AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Formule inconnue'; END IF;
  IF NOT public.hit_rate_limit('subscribe:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;

  IF pl.price_month = 0 THEN
    -- Back to Free: paid plans stop at the end of the period already paid.
    UPDATE subscriptions s SET auto_renew = false FROM plans p WHERE p.id = s.plan_id AND p.kind = 'plan' AND s.user_id = auth.uid() AND s.status = 'active';
    RETURN jsonb_build_object('success', true, 'plan', 'gratuit', 'charged', 0);
  END IF;

  v_price := pl.price_month * CASE p_months WHEN 12 THEN 10 ELSE p_months END;
  SELECT s.*, p.price_month INTO cur FROM subscriptions s JOIN plans p ON p.id = s.plan_id
  WHERE s.user_id = auth.uid() AND s.status = 'active' AND p.kind = pl.kind AND s.current_period_end > now()
  ORDER BY p.price_month DESC LIMIT 1 FOR UPDATE OF s;

  IF cur.id IS NOT NULL AND cur.plan_id = pl.id THEN
    v_end := cur.current_period_end + make_interval(months => p_months);
  ELSE
    IF cur.id IS NOT NULL AND pl.kind = 'plan' THEN
      -- unused days, valued on the length of the last month paid (never more than what was paid)
      v_credit := round(cur.price_month * GREATEST(0, extract(epoch FROM cur.current_period_end - now()))
        / extract(epoch FROM cur.current_period_end - (cur.current_period_end - interval '1 month')));
    END IF;
    v_end := now() + make_interval(months => p_months);
  END IF;
  v_due := GREATEST(v_price - v_credit, 0);

  IF v_due > 0 THEN
    UPDATE wallets SET balance = balance - v_due, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_due;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires. Rechargez votre portefeuille.', v_due; END IF;
    INSERT INTO wallet_transactions (user_id, type, amount, description, status)
    VALUES (auth.uid(), 'subscription', -v_due, 'Formule ' || pl.name || ' — ' || p_months || ' mois', 'completed');
  END IF;

  IF cur.id IS NOT NULL AND cur.plan_id = pl.id THEN
    UPDATE subscriptions SET current_period_end = v_end, auto_renew = true WHERE id = cur.id RETURNING id INTO v_id;
  ELSE
    IF cur.id IS NOT NULL AND pl.kind = 'plan' THEN UPDATE subscriptions SET status = 'cancelled', current_period_end = now() WHERE id = cur.id; END IF;
    INSERT INTO subscriptions (user_id, plan_id, current_period_end) VALUES (auth.uid(), pl.id, v_end) RETURNING id INTO v_id;
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (auth.uid(), 'wallet', 'Formule ' || pl.name || ' activée',
    'Valable jusqu''au ' || to_char(v_end AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY') || '. Renouvellement automatique depuis votre portefeuille (désactivable).',
    jsonb_build_object('plan', pl.id));
  RETURN jsonb_build_object('success', true, 'subscription_id', v_id, 'plan', pl.id, 'charged', v_due, 'credit', v_credit, 'until', v_end);
END $$;
REVOKE EXECUTE ON FUNCTION public.subscribe_plan(text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscribe_plan(text, int) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_plan_auto_renew(p_plan text, p_on boolean)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE subscriptions SET auto_renew = p_on WHERE user_id = auth.uid() AND plan_id = p_plan AND status = 'active';
$$;
REVOKE EXECUTE ON FUNCTION public.set_plan_auto_renew(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_plan_auto_renew(text, boolean) TO authenticated;

-- What the person has and uses: plan, add-ons, listings, assistant replies this month.
CREATE OR REPLACE FUNCTION public.my_plan()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pl plans := public.current_plan(auth.uid());
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'plan', to_jsonb(pl),
    'subscriptions', COALESCE((SELECT jsonb_agg(jsonb_build_object('plan_id', s.plan_id, 'name', p.name, 'kind', p.kind, 'until', s.current_period_end, 'auto_renew', s.auto_renew) ORDER BY p.sort)
      FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = auth.uid() AND s.status = 'active' AND s.current_period_end > now()), '[]'::jsonb),
    'listings', (SELECT count(*) FROM products WHERE seller_id = auth.uid() AND deleted_at IS NULL) + (SELECT count(*) FROM services WHERE provider_id = auth.uid()),
    'ai_quota', public.assistant_quota(auth.uid()),
    'ai_used', COALESCE((SELECT replies FROM assistant_usage WHERE owner_id = auth.uid() AND month = date_trunc('month', now())::date), 0));
END $$;

-- Listing limit of the plan (existing listings are kept; only new ones are refused).
CREATE OR REPLACE FUNCTION public.guard_plan_listings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := CASE TG_TABLE_NAME WHEN 'products' THEN (to_jsonb(NEW)->>'seller_id')::uuid ELSE (to_jsonb(NEW)->>'provider_id')::uuid END;
  pl plans; n int;
BEGIN
  IF public.has_role(v_owner, 'admin') THEN RETURN NEW; END IF;
  pl := public.current_plan(v_owner);
  IF pl.max_listings IS NULL THEN RETURN NEW; END IF;
  n := (SELECT count(*) FROM products WHERE seller_id = v_owner AND deleted_at IS NULL) + (SELECT count(*) FROM services WHERE provider_id = v_owner);
  IF n >= pl.max_listings THEN
    RAISE EXCEPTION 'Votre formule % permet % produits ou services. Passez à une formule supérieure dans « Formules ».', pl.name, pl.max_listings;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_plan_listings ON public.products;
CREATE TRIGGER guard_plan_listings BEFORE INSERT ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_plan_listings();
DROP TRIGGER IF EXISTS guard_plan_listings ON public.services;
CREATE TRIGGER guard_plan_listings BEFORE INSERT ON public.services FOR EACH ROW EXECUTE FUNCTION public.guard_plan_listings();
REVOKE EXECUTE ON FUNCTION public.guard_plan_listings() FROM PUBLIC, anon, authenticated;

-- Daily: renew from the wallet, or let the plan expire (back to Free); reminder 3 days before.
CREATE OR REPLACE FUNCTION public.renew_subscriptions()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; n int := 0;
BEGIN
  FOR s IN SELECT sb.*, p.name, p.price_month FROM subscriptions sb JOIN plans p ON p.id = sb.plan_id
           WHERE sb.status = 'active' AND sb.current_period_end <= now() FOR UPDATE OF sb SKIP LOCKED LOOP
    IF s.auto_renew AND s.price_month > 0 AND EXISTS (SELECT 1 FROM wallets WHERE user_id = s.user_id AND balance >= s.price_month) THEN
      UPDATE wallets SET balance = balance - s.price_month, updated_at = now() WHERE user_id = s.user_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (s.user_id, 'subscription', -s.price_month, 'Renouvellement ' || s.name, 'completed');
      UPDATE subscriptions SET current_period_end = GREATEST(current_period_end, now()) + interval '1 month' WHERE id = s.id;
      INSERT INTO notifications (user_id, type, title, message) VALUES (s.user_id, 'wallet', 'Formule ' || s.name || ' renouvelée', s.price_month || ' FCFA prélevés sur votre portefeuille.');
    ELSE
      UPDATE subscriptions SET status = 'expired' WHERE id = s.id;
      INSERT INTO notifications (user_id, type, title, message) VALUES (s.user_id, 'wallet', 'Formule ' || s.name || ' terminée',
        CASE WHEN s.auto_renew THEN 'Solde insuffisant pour le renouvellement. Rechargez puis réactivez-la dans « Formules ».' ELSE 'Vous êtes revenu à la formule Gratuite.' END);
    END IF;
    n := n + 1;
  END LOOP;
  INSERT INTO notifications (user_id, type, title, message)
  SELECT sb.user_id, 'wallet', 'Formule ' || p.name || ' : renouvellement dans 3 jours',
    CASE WHEN COALESCE(w.balance, 0) >= p.price_month THEN p.price_month || ' FCFA seront prélevés sur votre portefeuille.'
         ELSE 'Gardez au moins ' || p.price_month || ' FCFA sur votre portefeuille pour la garder.' END
  FROM subscriptions sb JOIN plans p ON p.id = sb.plan_id LEFT JOIN wallets w ON w.user_id = sb.user_id
  WHERE sb.status = 'active' AND sb.auto_renew AND p.price_month > 0
    AND sb.current_period_end BETWEEN now() + interval '3 days' AND now() + interval '4 days';
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.renew_subscriptions() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  PERFORM cron.unschedule('miyashi-renew-subscriptions') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-renew-subscriptions');
  PERFORM cron.schedule('miyashi-renew-subscriptions', '17 5 * * *', 'SELECT public.renew_subscriptions()');
END $$;

-------------------------------------------------------------------------------
-- 2. Business pages by trade
-------------------------------------------------------------------------------
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS business_type text NOT NULL DEFAULT 'boutique',
  ADD COLUMN IF NOT EXISTS tagline text,
  ADD COLUMN IF NOT EXISTS sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS verified_onsite_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_onsite_by uuid;
ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_business_type_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_business_type_check CHECK (business_type IN
  ('boutique','restaurant','traiteur','pressing','lavage','hotel','immobilier','salon','artisan','freelance','particulier','entreprise'));
ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_tagline_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_tagline_check CHECK (tagline IS NULL OR char_length(tagline) <= 120);
ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_sections_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_sections_check CHECK (jsonb_typeof(sections) = 'array' AND jsonb_array_length(sections) <= 12 AND pg_column_size(sections) < 60000);

-- Sections: [{type: about|gallery|faq|services|team|hours|map|reviews|cta, title, text, images[], items[{label|q, a}]}]
-- Their texts follow the same rule as listings: no phone numbers, e-mails or WhatsApp links.
CREATE OR REPLACE FUNCTION public.guard_shop_sections() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_text text; r record;
BEGIN
  IF current_user NOT IN ('authenticated','anon') OR public.is_admin() THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.sections) e WHERE e->>'type' NOT IN ('about','gallery','faq','services','team','hours','map','reviews','cta')) THEN
    RAISE EXCEPTION 'Section inconnue';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.sections) e, jsonb_array_elements_text(COALESCE(e->'images', '[]')) u WHERE u !~ '^https://') THEN
    RAISE EXCEPTION 'Image invalide dans une section';
  END IF;
  SELECT string_agg(t, ' ') INTO v_text FROM (
    SELECT NEW.tagline t
    UNION ALL SELECT jsonb_path_query(NEW.sections, '$[*].title') #>> '{}'
    UNION ALL SELECT jsonb_path_query(NEW.sections, '$[*].text') #>> '{}'
    UNION ALL SELECT jsonb_path_query(NEW.sections, '$[*].items[*].label') #>> '{}'
    UNION ALL SELECT jsonb_path_query(NEW.sections, '$[*].items[*].q') #>> '{}'
    UNION ALL SELECT jsonb_path_query(NEW.sections, '$[*].items[*].a') #>> '{}') x;
  SELECT * INTO r FROM public.mask_contacts(v_text);
  IF r.hits > 0 THEN
    RAISE EXCEPTION 'Retirez les numéros de téléphone, e-mails et liens WhatsApp ou réseaux sociaux de votre page : sur MIYASHI, les échanges et les paiements se font sur la plateforme.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_shop_sections ON public.shops;
CREATE TRIGGER guard_shop_sections BEFORE INSERT OR UPDATE OF sections, tagline ON public.shops FOR EACH ROW EXECUTE FUNCTION public.guard_shop_sections();

-- Owners cannot mark themselves as verified on site.
CREATE OR REPLACE FUNCTION public.guard_shop_verification() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated','anon') AND NOT public.is_admin()
     AND (NEW.verified_onsite_at IS DISTINCT FROM OLD.verified_onsite_at OR NEW.verified_onsite_by IS DISTINCT FROM OLD.verified_onsite_by) THEN
    RAISE EXCEPTION 'La vérification sur place est faite par un agent MIYASHI';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_shop_verification ON public.shops;
CREATE TRIGGER guard_shop_verification BEFORE UPDATE ON public.shops FOR EACH ROW EXECUTE FUNCTION public.guard_shop_verification();

-- Public badge of a shop owner's plan (Pro / Business), for pages and listings.
CREATE OR REPLACE FUNCTION public.plan_badges(p_users uuid[])
RETURNS TABLE (user_id uuid, plan_id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u, (public.current_plan(u)).id FROM unnest(p_users[1:200]) u
$$;
GRANT EXECUTE ON FUNCTION public.plan_badges(uuid[]) TO anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Shop AI assistant
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shop_assistants (
  owner_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  tone text NOT NULL DEFAULT 'chaleureux' CHECK (tone IN ('chaleureux','professionnel','bref')),
  instructions text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  faq jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(faq) = 'array' AND jsonb_array_length(faq) <= 30),
  delivery_note text CHECK (delivery_note IS NULL OR char_length(delivery_note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.shop_assistants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own assistant" ON public.shop_assistants;
CREATE POLICY "Own assistant" ON public.shop_assistants FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin()) WITH CHECK (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.assistant_usage (
  owner_id uuid NOT NULL,
  month date NOT NULL,
  replies int NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, month)
);
ALTER TABLE public.assistant_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own usage" ON public.assistant_usage;
CREATE POLICY "Own usage" ON public.assistant_usage FOR SELECT TO authenticated USING (owner_id = auth.uid() OR public.is_admin());

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assistant_paused_until timestamptz;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_ai boolean NOT NULL DEFAULT false;

-- Customers cannot post as the assistant.
CREATE OR REPLACE FUNCTION public.guard_ai_flag() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NEW.is_ai AND current_user IN ('authenticated','anon') THEN NEW.is_ai := false; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_ai_flag ON public.messages;
CREATE TRIGGER guard_ai_flag BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_ai_flag();

-- Counts one reply if the owner still has some this month (called by the assistant function).
CREATE OR REPLACE FUNCTION public.take_assistant_reply(p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_quota int := public.assistant_quota(p_owner); v_used int;
BEGIN
  IF v_quota <= 0 OR NOT EXISTS (SELECT 1 FROM shop_assistants WHERE owner_id = p_owner AND enabled) THEN RETURN false; END IF;
  INSERT INTO assistant_usage (owner_id, month, replies) VALUES (p_owner, date_trunc('month', now())::date, 0) ON CONFLICT DO NOTHING;
  UPDATE assistant_usage SET replies = replies + 1 WHERE owner_id = p_owner AND month = date_trunc('month', now())::date AND replies < v_quota
  RETURNING replies INTO v_used;
  IF v_used IS NULL THEN RETURN false; END IF;
  IF v_used = v_quota - 20 OR v_used = v_quota THEN
    INSERT INTO notifications (user_id, type, title, message) VALUES (p_owner, 'wallet', 'Assistant IA : ' || v_used || '/' || v_quota || ' réponses',
      CASE WHEN v_used = v_quota THEN 'Quota du mois atteint : vos clients reçoivent de nouveau vos réponses à vous. Ajoutez l''option Assistant IA pour continuer.'
           ELSE 'Il reste 20 réponses ce mois-ci.' END);
  END IF;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.take_assistant_reply(uuid) FROM PUBLIC, anon, authenticated;

-- New customer message to an owner whose assistant is on: ask the assistant. When the owner
-- writes by hand, the assistant steps back for 2 hours in that conversation.
CREATE OR REPLACE FUNCTION public.route_to_assistant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_ai THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM shop_assistants WHERE owner_id = NEW.sender_id AND enabled) THEN
    UPDATE conversations SET assistant_paused_until = now() + interval '2 hours' WHERE id = NEW.conversation_id;
    RETURN NULL;
  END IF;
  IF NEW.receiver_id IS NULL OR NEW.receiver_id = NEW.sender_id OR COALESCE(NEW.message_type, 'text') NOT IN ('text','audio')
     OR public.has_role(NEW.sender_id, 'admin') THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM shop_assistants WHERE owner_id = NEW.receiver_id AND enabled)
     AND COALESCE((SELECT assistant_paused_until FROM conversations WHERE id = NEW.conversation_id), '-infinity') < now() THEN
    PERFORM public.call_internal_function('shop-assistant', jsonb_build_object('message_id', NEW.id));
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS route_to_assistant ON public.messages;
CREATE TRIGGER route_to_assistant AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.route_to_assistant();
REVOKE EXECUTE ON FUNCTION public.route_to_assistant() FROM PUBLIC, anon, authenticated;

-- The owner pauses (minutes > 0) or hands back (0) a conversation to the assistant.
CREATE OR REPLACE FUNCTION public.set_assistant_pause(p_conversation uuid, p_minutes int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE conversations SET assistant_paused_until = CASE WHEN p_minutes > 0 THEN now() + make_interval(mins => LEAST(p_minutes, 60 * 24 * 30)) END
  WHERE id = p_conversation AND auth.uid() IN (participant_1, participant_2);
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversation introuvable'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_assistant_pause(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_assistant_pause(uuid, int) TO authenticated;

-------------------------------------------------------------------------------
-- 4. Trade modules
-------------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS condition text NOT NULL DEFAULT 'neuf',
  ADD COLUMN IF NOT EXISTS menu_section text,
  ADD COLUMN IF NOT EXISTS prep_minutes int,
  ADD COLUMN IF NOT EXISTS audio_url text;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_condition_check;
ALTER TABLE public.products ADD CONSTRAINT products_condition_check CHECK (condition IN ('neuf','occasion','reconditionne'));
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_trade_check;
ALTER TABLE public.products ADD CONSTRAINT products_trade_check CHECK ((menu_section IS NULL OR char_length(menu_section) <= 60)
  AND (prep_minutes IS NULL OR prep_minutes BETWEEN 0 AND 600) AND (audio_url IS NULL OR audio_url ~ '^https://'));

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'service',
  ADD COLUMN IF NOT EXISTS units int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS capacity int,
  ADD COLUMN IF NOT EXISTS attrs jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS audio_url text;
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_kind_check;
ALTER TABLE public.services ADD CONSTRAINT services_kind_check CHECK (kind IN ('service','room','property'));
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_trade_check;
ALTER TABLE public.services ADD CONSTRAINT services_trade_check CHECK (units BETWEEN 1 AND 500 AND (capacity IS NULL OR capacity BETWEEN 1 AND 100)
  AND jsonb_typeof(attrs) = 'object' AND pg_column_size(attrs) < 4000 AND (audio_url IS NULL OR audio_url ~ '^https://'));

-- Hotel and guest-house stays: one room type = one service of kind "room" (price per night, units = rooms).
CREATE TABLE IF NOT EXISTS public.stays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL,
  guest_id uuid NOT NULL,
  check_in date NOT NULL,
  check_out date NOT NULL,
  guests int NOT NULL DEFAULT 1 CHECK (guests BETWEEN 1 AND 100),
  nights int NOT NULL,
  total numeric NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled','completed')),
  order_id uuid,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS stays_room_idx ON public.stays (service_id, check_in, check_out) WHERE status = 'confirmed';
ALTER TABLE public.stays ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Stay parties" ON public.stays;
CREATE POLICY "Stay parties" ON public.stays FOR SELECT TO authenticated USING (auth.uid() IN (guest_id, provider_id) OR public.is_admin());

-- Rooms left for every night of the period (the smallest number over the nights).
CREATE OR REPLACE FUNCTION public.room_availability(p_service uuid, p_check_in date, p_check_out date)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN p_check_out <= p_check_in OR p_check_out - p_check_in > 60 THEN 0 ELSE
    (SELECT s.units FROM services s WHERE s.id = p_service AND s.kind = 'room' AND s.is_active)
    - COALESCE((SELECT max(c) FROM (SELECT count(st.id) c FROM generate_series(p_check_in, p_check_out - 1, interval '1 day') n(night)
        LEFT JOIN stays st ON st.service_id = p_service AND st.status = 'confirmed' AND n.night >= st.check_in AND n.night < st.check_out
        GROUP BY n.night) x), 0)::int END
$$;
GRANT EXECUTE ON FUNCTION public.room_availability(uuid, date, date) TO anon, authenticated;

-- Book and pay (wallet, held in escrow like every service until the stay is over).
CREATE OR REPLACE FUNCTION public.book_stay(p_service uuid, p_check_in date, p_check_out date, p_guests int DEFAULT 1, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s services; v_nights int := p_check_out - p_check_in; v_id uuid; r jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('book_stay:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de réservations, réessayez plus tard'; END IF;
  SELECT * INTO s FROM services WHERE id = p_service AND kind = 'room' AND is_active FOR UPDATE;
  IF NOT FOUND OR s.price IS NULL THEN RAISE EXCEPTION 'Chambre introuvable'; END IF;
  IF s.provider_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas réserver votre propre chambre'; END IF;
  IF p_check_in < (now() AT TIME ZONE 'Africa/Lome')::date THEN RAISE EXCEPTION 'La date d''arrivée est passée'; END IF;
  IF v_nights < 1 OR v_nights > 60 THEN RAISE EXCEPTION 'Séjour de 1 à 60 nuits'; END IF;
  IF s.capacity IS NOT NULL AND p_guests > s.capacity THEN RAISE EXCEPTION 'Cette chambre accueille % personne(s) au maximum', s.capacity; END IF;
  IF public.room_availability(p_service, p_check_in, p_check_out) < 1 THEN RAISE EXCEPTION 'Plus de chambre libre à ces dates'; END IF;
  INSERT INTO stays (service_id, provider_id, guest_id, check_in, check_out, guests, nights, total, notes)
  VALUES (s.id, s.provider_id, auth.uid(), p_check_in, p_check_out, GREATEST(p_guests, 1), v_nights, s.price * v_nights,
    left((public.mask_contacts(p_notes)).masked, 500))
  RETURNING id INTO v_id;
  r := public._place_order(auth.uid(), jsonb_build_object('service_id', s.id, 'quantity', v_nights, 'unit_price_override', s.price,
    'payment_mode', 'wallet', 'source', 'stay', 'source_id', v_id,
    'notes', 'Séjour du ' || to_char(p_check_in, 'DD/MM/YYYY') || ' au ' || to_char(p_check_out, 'DD/MM/YYYY') || ' — ' || p_guests || ' pers.'));
  UPDATE stays SET order_id = (r->>'order_id')::uuid WHERE id = v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.provider_id, 'booking', 'Nouvelle réservation 🛏️',
    s.title || ' : du ' || to_char(p_check_in, 'DD/MM') || ' au ' || to_char(p_check_out, 'DD/MM') || ' (' || v_nights || ' nuit(s), ' || p_guests || ' pers.). Payé en séquestre.',
    jsonb_build_object('stay_id', v_id, 'order_id', r->>'order_id'));
  RETURN jsonb_build_object('success', true, 'stay_id', v_id, 'order_id', r->>'order_id', 'total', s.price * v_nights, 'nights', v_nights);
END $$;
REVOKE EXECUTE ON FUNCTION public.book_stay(uuid, date, date, int, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_stay(uuid, date, date, int, text) TO authenticated;

-- Free cancellation until the day before arrival (refund to the wallet); later, through a dispute.
CREATE OR REPLACE FUNCTION public.cancel_stay(p_stay uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE st stays;
BEGIN
  SELECT * INTO st FROM stays WHERE id = p_stay FOR UPDATE;
  IF NOT FOUND OR auth.uid() NOT IN (st.guest_id, st.provider_id) OR st.status <> 'confirmed' THEN RAISE EXCEPTION 'Réservation introuvable'; END IF;
  IF auth.uid() = st.guest_id AND st.check_in <= (now() AT TIME ZONE 'Africa/Lome')::date THEN
    RAISE EXCEPTION 'Annulation gratuite jusqu''à la veille de l''arrivée. Ensuite, ouvrez un litige.';
  END IF;
  UPDATE stays SET status = 'cancelled' WHERE id = st.id;
  -- The refund follows the order cancellation (escrow back to the guest).
  UPDATE orders SET status = 'cancelled' WHERE id = st.order_id AND status IN ('pending','processing');
  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (CASE WHEN auth.uid() = st.guest_id THEN st.provider_id ELSE st.guest_id END, 'booking', 'Réservation annulée',
    'Séjour du ' || to_char(st.check_in, 'DD/MM') || ' au ' || to_char(st.check_out, 'DD/MM') || ' annulé. Le paiement est remboursé sur le portefeuille.',
    jsonb_build_object('stay_id', st.id));
END $$;
REVOKE EXECUTE ON FUNCTION public.cancel_stay(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_stay(uuid) TO authenticated;

-- Real estate: a listing is a service of kind "property" (attrs: transaction, type, rooms,
-- surface, district, furnished). Visits are free appointments the owner confirms.
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check CHECK (status IN ('requested','confirmed','cancelled','done'));
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'service';

CREATE OR REPLACE FUNCTION public.request_visit(p_service uuid, p_at timestamptz, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s services; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('visit:' || auth.uid(), 10, 86400) THEN RAISE EXCEPTION 'Trop de demandes de visite aujourd''hui'; END IF;
  SELECT * INTO s FROM services WHERE id = p_service AND kind = 'property' AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF s.provider_id = auth.uid() THEN RAISE EXCEPTION 'C''est votre annonce'; END IF;
  IF p_at < now() + interval '2 hours' OR p_at > now() + interval '60 days' THEN RAISE EXCEPTION 'Choisissez une date entre 2 heures et 60 jours'; END IF;
  INSERT INTO bookings (provider_id, client_id, service_id, starts_at, ends_at, status, kind, notes)
  VALUES (s.provider_id, auth.uid(), s.id, p_at, p_at + interval '45 minutes', 'requested', 'visit', left((public.mask_contacts(p_note)).masked, 500))
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.provider_id, 'booking', 'Demande de visite 🏠',
    s.title || ' — ' || to_char(p_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || '. Confirmez ou proposez un autre moment dans la messagerie.',
    jsonb_build_object('booking_id', v_id));
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.request_visit(uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_visit(uuid, timestamptz, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.answer_visit(p_booking uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b bookings;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND OR b.provider_id <> auth.uid() OR b.status <> 'requested' THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  UPDATE bookings SET status = CASE WHEN p_accept THEN 'confirmed' ELSE 'cancelled' END WHERE id = b.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (b.client_id, 'booking',
    CASE WHEN p_accept THEN 'Visite confirmée ✅' ELSE 'Visite refusée' END,
    CASE WHEN p_accept THEN 'Rendez-vous le ' || to_char(b.starts_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || '.' ELSE 'Le propriétaire propose de convenir d''un autre moment dans la messagerie.' END,
    jsonb_build_object('booking_id', b.id));
END $$;
REVOKE EXECUTE ON FUNCTION public.answer_visit(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_visit(uuid, boolean) TO authenticated;

-- Drop-off tickets: dry cleaning, car wash, shoemaker, tailor, phone repair… created at the
-- counter, even for customers without an account; anyone with the code can follow it.
CREATE TABLE IF NOT EXISTS public.work_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  code text NOT NULL UNIQUE,
  client_id uuid,
  client_label text CHECK (client_label IS NULL OR char_length(client_label) <= 80),
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 50),
  total numeric NOT NULL DEFAULT 0 CHECK (total >= 0),
  paid boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','ready','delivered','cancelled')),
  due_at timestamptz,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS work_tickets_owner_idx ON public.work_tickets (owner_id, created_at DESC);
ALTER TABLE public.work_tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Ticket parties" ON public.work_tickets;
CREATE POLICY "Ticket parties" ON public.work_tickets FOR SELECT TO authenticated
  USING (public.can_manage_seller(owner_id) OR client_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public._ticket_code() RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '')
  FROM (SELECT extensions.gen_random_bytes(6) b) x, generate_series(0, 5) i
$$;

CREATE OR REPLACE FUNCTION public.create_ticket(p_items jsonb, p_client_label text DEFAULT NULL, p_due_at timestamptz DEFAULT NULL,
  p_paid boolean DEFAULT false, p_notes text DEFAULT NULL, p_owner uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := COALESCE(p_owner, auth.uid()); v_code text; v_total numeric; v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_seller(v_owner) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF NOT (public.has_role(v_owner, 'seller') OR public.has_role(v_owner, 'provider')) THEN RAISE EXCEPTION 'Ouvrez l''espace Vendeur ou Prestataire'; END IF;
  IF NOT public.hit_rate_limit('ticket:' || v_owner, 500, 86400) THEN RAISE EXCEPTION 'Trop de tickets aujourd''hui'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Ajoutez au moins un article'; END IF;
  SELECT COALESCE(sum(GREATEST(COALESCE((i->>'qty')::numeric, 1), 0) * GREATEST(COALESCE((i->>'unit_price')::numeric, 0), 0)), 0) INTO v_total FROM jsonb_array_elements(p_items) i;
  LOOP
    v_code := public._ticket_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM work_tickets WHERE code = v_code);
  END LOOP;
  INSERT INTO work_tickets (owner_id, code, client_label, items, total, paid, due_at, notes, history)
  VALUES (v_owner, v_code, left(btrim(p_client_label), 80),
    (SELECT jsonb_agg(jsonb_build_object('label', left((public.mask_contacts(i->>'label')).masked, 120), 'qty', GREATEST(COALESCE((i->>'qty')::numeric, 1), 0),
      'unit_price', GREATEST(COALESCE((i->>'unit_price')::numeric, 0), 0))) FROM jsonb_array_elements(p_items) i),
    v_total, p_paid, p_due_at, left(p_notes, 500), jsonb_build_array(jsonb_build_object('status', 'received', 'at', now())))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'code', v_code, 'total', v_total);
END $$;
REVOKE EXECUTE ON FUNCTION public.create_ticket(jsonb, text, timestamptz, boolean, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_ticket(jsonb, text, timestamptz, boolean, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_ticket_status(p_id uuid, p_status text, p_paid boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t work_tickets; v_shop text;
BEGIN
  SELECT * INTO t FROM work_tickets WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_manage_seller(t.owner_id) THEN RAISE EXCEPTION 'Ticket introuvable'; END IF;
  IF p_status NOT IN ('received','in_progress','ready','delivered','cancelled') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE work_tickets SET status = p_status, paid = COALESCE(p_paid, paid), updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('status', p_status, 'at', now())) WHERE id = t.id;
  IF t.client_id IS NOT NULL AND p_status IN ('ready','delivered') AND p_status <> t.status THEN
    SELECT name INTO v_shop FROM shops WHERE owner_id = t.owner_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.client_id, 'order',
      CASE p_status WHEN 'ready' THEN 'C''est prêt ✅' ELSE 'Ticket remis' END,
      COALESCE(v_shop, 'Votre prestataire') || ' — ticket ' || t.code || CASE p_status WHEN 'ready' THEN ' : vous pouvez passer le récupérer.' ELSE ' : merci !' END,
      jsonb_build_object('ticket', t.code));
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_ticket_status(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ticket_status(uuid, text, boolean) TO authenticated;

-- Public follow-up by code (no customer data), and "follow this ticket" for signed-in customers.
CREATE OR REPLACE FUNCTION public.track_ticket(p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t work_tickets; s shops;
BEGIN
  SELECT * INTO t FROM work_tickets WHERE code = upper(btrim(p_code));
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = t.owner_id;
  RETURN jsonb_build_object('code', t.code, 'status', t.status, 'items', t.items, 'total', t.total, 'paid', t.paid, 'due_at', t.due_at,
    'created_at', t.created_at, 'history', t.history, 'shop', jsonb_build_object('name', s.name, 'slug', s.slug, 'city', s.city), 'following', t.client_id = auth.uid());
END $$;
GRANT EXECUTE ON FUNCTION public.track_ticket(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.follow_ticket(p_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  UPDATE work_tickets SET client_id = auth.uid() WHERE code = upper(btrim(p_code)) AND client_id IS NULL AND owner_id <> auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket introuvable ou déjà suivi'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.follow_ticket(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.follow_ticket(text) TO authenticated;

-------------------------------------------------------------------------------
-- 5. In-store till
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pos_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL,
  cashier_id uuid NOT NULL,
  offline_id text CHECK (offline_id IS NULL OR char_length(offline_id) <= 64),
  receipt_code text NOT NULL UNIQUE,
  items jsonb NOT NULL,
  total numeric NOT NULL CHECK (total >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash','mobile_money','card','other')),
  sold_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, offline_id)
);
CREATE INDEX IF NOT EXISTS pos_sales_seller_idx ON public.pos_sales (seller_id, sold_at DESC);
ALTER TABLE public.pos_sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Till of the shop" ON public.pos_sales;
CREATE POLICY "Till of the shop" ON public.pos_sales FOR SELECT TO authenticated USING (public.can_manage_seller(seller_id) OR public.is_admin());

-- One sale at the counter. Idempotent with offline_id (sales made without network are sent later).
-- Items: [{product_id?, variant_id?, label?, qty, unit_price?}]. Stock goes down for catalogue items.
CREATE OR REPLACE FUNCTION public.pos_sale(p_items jsonb, p_payment text DEFAULT 'cash', p_offline_id text DEFAULT NULL,
  p_sold_at timestamptz DEFAULT NULL, p_seller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seller uuid := COALESCE(p_seller, auth.uid()); ex pos_sales; it jsonb; v_items jsonb := '[]'::jsonb; v_total numeric := 0;
  v_pid uuid; v_vid uuid; v_qty numeric; v_price numeric; v_label text; v_code text; v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_seller(v_seller) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF p_offline_id IS NOT NULL THEN
    SELECT * INTO ex FROM pos_sales WHERE seller_id = v_seller AND offline_id = p_offline_id;
    IF FOUND THEN RETURN jsonb_build_object('id', ex.id, 'receipt_code', ex.receipt_code, 'total', ex.total, 'duplicate', true); END IF;
  END IF;
  IF p_payment NOT IN ('cash','mobile_money','card','other') THEN RAISE EXCEPTION 'Moyen de paiement inconnu'; END IF;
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
  LOOP
    v_code := public._ticket_code() || public._ticket_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM pos_sales WHERE receipt_code = v_code);
  END LOOP;
  INSERT INTO pos_sales (seller_id, cashier_id, offline_id, receipt_code, items, total, payment_method, sold_at)
  VALUES (v_seller, auth.uid(), p_offline_id, v_code, v_items, v_total, p_payment,
    LEAST(GREATEST(COALESCE(p_sold_at, now()), now() - interval '14 days'), now()))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'receipt_code', v_code, 'total', v_total);
END $$;
REVOKE EXECUTE ON FUNCTION public.pos_sale(jsonb, text, text, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_sale(jsonb, text, text, timestamptz, uuid) TO authenticated;

-- Day at the till: totals by payment method, number of sales, best items; online sales too.
CREATE OR REPLACE FUNCTION public.pos_summary(p_day date DEFAULT NULL, p_seller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seller uuid := COALESCE(p_seller, auth.uid()); v_day date := COALESCE(p_day, (now() AT TIME ZONE 'Africa/Lome')::date);
BEGIN
  IF NOT public.can_manage_seller(v_seller) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN jsonb_build_object(
    'day', v_day,
    'sales', (SELECT count(*) FROM pos_sales WHERE seller_id = v_seller AND (sold_at AT TIME ZONE 'Africa/Lome')::date = v_day),
    'total', COALESCE((SELECT sum(total) FROM pos_sales WHERE seller_id = v_seller AND (sold_at AT TIME ZONE 'Africa/Lome')::date = v_day), 0),
    'by_method', COALESCE((SELECT jsonb_object_agg(payment_method, s) FROM (SELECT payment_method, sum(total) s FROM pos_sales
      WHERE seller_id = v_seller AND (sold_at AT TIME ZONE 'Africa/Lome')::date = v_day GROUP BY 1) x), '{}'::jsonb),
    'top', COALESCE((SELECT jsonb_agg(x ORDER BY x.qty DESC) FROM (SELECT i->>'label' label, sum((i->>'qty')::numeric) qty, sum((i->>'qty')::numeric * (i->>'unit_price')::numeric) amount
      FROM pos_sales, jsonb_array_elements(items) i WHERE seller_id = v_seller AND (sold_at AT TIME ZONE 'Africa/Lome')::date = v_day GROUP BY 1 ORDER BY 2 DESC LIMIT 5) x), '[]'::jsonb),
    'online', COALESCE((SELECT sum(total_price) FROM orders WHERE seller_id = v_seller AND payment_status IN ('paid','cod_pending')
      AND (created_at AT TIME ZONE 'Africa/Lome')::date = v_day), 0));
END $$;
REVOKE EXECUTE ON FUNCTION public.pos_summary(date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_summary(date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_receipt(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('code', p.receipt_code, 'items', p.items, 'total', p.total, 'payment_method', p.payment_method, 'sold_at', p.sold_at,
    'shop', jsonb_build_object('name', s.name, 'slug', s.slug, 'city', s.city, 'vat_number', s.vat_number))
  FROM pos_sales p LEFT JOIN shops s ON s.owner_id = p.seller_id WHERE p.receipt_code = upper(btrim(p_code))
$$;
GRANT EXECUTE ON FUNCTION public.get_receipt(text) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public._ticket_code() FROM PUBLIC, anon, authenticated;

-- The assistant function is one of the internal functions the database may call.
CREATE OR REPLACE FUNCTION public.call_internal_function(p_fn text, p_body jsonb DEFAULT '{}'::jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text;
BEGIN
  IF p_fn NOT IN ('notifications-cron','notify-dispatch','embed','moderate','health','backup-export','newsletter','shop-assistant') THEN
    RAISE EXCEPTION 'Unknown function %', p_fn;
  END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
  RETURN net.http_post(
    url := rtrim(COALESCE(v_url, 'https://decycxufopbagjdpejul.supabase.co'), '/') || '/functions/v1/' || p_fn,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notifications_cron_secret')),
    body := p_body, timeout_milliseconds := 30000);
END $$;
REVOKE EXECUTE ON FUNCTION public.call_internal_function(text, jsonb) FROM PUBLIC, anon, authenticated;
-- A business page belongs to a seller or a provider (dry cleaner, hotel, salon, real estate…).
DROP TRIGGER IF EXISTS enforce_space ON public.shops;
CREATE TRIGGER enforce_space BEFORE INSERT ON public.shops FOR EACH ROW EXECUTE FUNCTION public.enforce_space('owner_id', '-', 'seller', 'provider');

-- Voice presentations of products and services (sellers who prefer to speak, in any language).
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/webm','audio/ogg','audio/mp4','audio/mpeg']
WHERE id = 'product-media';
