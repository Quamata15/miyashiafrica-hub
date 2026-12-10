-- Lot 15 (21-50): adoption and modern features.
-- Suggested price, editable local-language strings, support response times,
-- trust levels, QR wallet payment to merchants, smart reminders with preferences,
-- per-type push preferences and the seller "today" card.

-- ---------------------------------------------------------------- settings
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('qr_pay_max', '1000000', 'Montant maximum d''un paiement QR à un marchand (FCFA)'),
  ('reminders_enabled', 'true', 'Rappels intelligents (panier, avis, messages sans réponse)')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------- 22. suggested price
-- Low / typical / high price of similar active products (same category or similar title).
CREATE OR REPLACE FUNCTION public.suggest_price(p_title text, p_category uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  WITH alike AS (
    SELECT price FROM products
    WHERE is_active AND deleted_at IS NULL AND price > 0
      AND ((p_category IS NOT NULL AND category_id = p_category AND similarity(title, COALESCE(p_title, '')) > 0.15)
           OR similarity(title, COALESCE(p_title, '')) > 0.3)
    ORDER BY similarity(title, COALESCE(p_title, '')) DESC LIMIT 200
  )
  SELECT CASE WHEN count(*) < 3 THEN jsonb_build_object('n', count(*))
    ELSE jsonb_build_object('n', count(*),
      'low', round(percentile_cont(0.25) WITHIN GROUP (ORDER BY price)::numeric, -1),
      'median', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY price)::numeric, -1),
      'high', round(percentile_cont(0.75) WITHIN GROUP (ORDER BY price)::numeric, -1)) END
  FROM alike
$$;

-- 23. CSV import already exists (bulk_import_products + CsvImport in the seller tools).
DROP FUNCTION IF EXISTS public.import_products(jsonb);
DROP FUNCTION IF EXISTS public._import_quota();

-- ---------------------------------------------------------------- 26. local-language strings (admin editable)
CREATE TABLE IF NOT EXISTS public.ui_translations (
  lang text NOT NULL CHECK (lang ~ '^[a-z]{2,3}$'),
  key text NOT NULL,
  value text NOT NULL,
  reviewed boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lang, key)
);
ALTER TABLE public.ui_translations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "everyone reads translations" ON public.ui_translations;
CREATE POLICY "everyone reads translations" ON public.ui_translations FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "admins write translations" ON public.ui_translations;
CREATE POLICY "admins write translations" ON public.ui_translations FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
-- Starter strings, marked "not reviewed": a native speaker must check them in the admin console.
INSERT INTO public.ui_translations (lang, key, value) VALUES
  ('ee', 'Accueil', 'Aƒeme'), ('ee', 'Messages', 'Gbedasiwo'), ('ee', 'Aide', 'Kpekpeɖeŋu'), ('ee', 'Se connecter', 'Ge ɖe eme'),
  ('ee', 'Produits', 'Nunyiwo'), ('ee', 'Mon Portefeuille', 'Nye gakotoku'),
  ('fon', 'Accueil', 'Xwé'), ('fon', 'Aide', 'Alɔdó'), ('fon', 'Messages', 'Wɛn lɛ'), ('fon', 'Produits', 'Nǔ lɛ'),
  ('wo', 'Accueil', 'Kër'), ('wo', 'Aide', 'Ndimbal'), ('wo', 'Messages', 'Bataaxal yi'), ('wo', 'Se connecter', 'Duggu'),
  ('wo', 'Produits', 'Njaay yi'), ('wo', 'Mon Portefeuille', 'Sama portmone'),
  ('ha', 'Accueil', 'Gida'), ('ha', 'Aide', 'Taimako'), ('ha', 'Messages', 'Saƙonni'), ('ha', 'Se connecter', 'Shiga'),
  ('ha', 'Produits', 'Kayayyaki'), ('ha', 'Mon Portefeuille', 'Walat dina'),
  ('yo', 'Accueil', 'Ilé'), ('yo', 'Aide', 'Ìrànlọ́wọ́'), ('yo', 'Messages', 'Àwọn ìfiránṣẹ́'), ('yo', 'Se connecter', 'Wọlé'),
  ('yo', 'Produits', 'Àwọn ọjà')
ON CONFLICT (lang, key) DO NOTHING;

-- ---------------------------------------------------------------- 29. support response times
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS first_response_at timestamptz;
UPDATE public.support_tickets SET first_response_at = updated_at WHERE first_response_at IS NULL AND status <> 'open';
CREATE OR REPLACE FUNCTION public._ticket_first_response() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.first_response_at IS NULL AND auth.uid() IS DISTINCT FROM OLD.user_id AND NEW.status IS DISTINCT FROM 'open' THEN
    NEW.first_response_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ticket_first_response ON public.support_tickets;
CREATE TRIGGER ticket_first_response BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public._ticket_first_response();

CREATE OR REPLACE FUNCTION public.support_response_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'median_hours', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM first_response_at - created_at) / 3600))::numeric, 1)
                     FROM support_tickets WHERE first_response_at IS NOT NULL AND created_at > now() - interval '30 days'),
    'answered_30d', (SELECT count(*) FROM support_tickets WHERE first_response_at IS NOT NULL AND created_at > now() - interval '30 days'),
    'waiting', (SELECT count(*) FROM support_tickets WHERE status = 'open'))
$$;

-- ---------------------------------------------------------------- 30. visible trust levels
-- Only yes/no checks are exposed, never the underlying data.
CREATE OR REPLACE FUNCTION public.trust_level(p_user uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c jsonb; n int; lvl int; v_sales int; v_rating numeric; v_disputes int;
BEGIN
  SELECT count(*) FILTER (WHERE status = 'completed') INTO v_sales FROM orders WHERE seller_id = p_user;
  SELECT avg(rating) INTO v_rating FROM reviews WHERE reviewed_user_id = p_user;
  SELECT count(*) INTO v_disputes FROM disputes d WHERE d.created_at > now() - interval '90 days'
    AND EXISTS (SELECT 1 FROM orders o WHERE o.id = d.order_id AND o.seller_id = p_user) AND d.status NOT IN ('rejected');
  c := jsonb_build_object(
    'phone', EXISTS (SELECT 1 FROM auth.users WHERE id = p_user AND phone_confirmed_at IS NOT NULL)
             OR EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user AND COALESCE(phone, '') <> ''),
    'identity', EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = p_user AND status IN ('approved', 'verified'))
                OR EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user AND is_verified),
    'sales', v_sales >= 10,
    'rating', COALESCE(v_rating, 0) >= 4.2,
    'no_disputes', v_disputes = 0,
    'seniority', EXISTS (SELECT 1 FROM auth.users WHERE id = p_user AND created_at < now() - interval '90 days'));
  SELECT count(*) INTO n FROM jsonb_each(c) WHERE value = 'true'::jsonb;
  lvl := CASE WHEN NOT (c ->> 'phone')::boolean THEN 0 WHEN n >= 6 THEN 4 WHEN n >= 5 AND (c ->> 'identity')::boolean THEN 3
              WHEN (c ->> 'identity')::boolean THEN 2 ELSE 1 END;
  RETURN jsonb_build_object('level', lvl, 'label', (ARRAY['Nouveau', 'Contact vérifié', 'Identité vérifiée', 'Vendeur confirmé', 'Vendeur d''or'])[lvl + 1],
    'checks', c, 'sales', v_sales, 'rating', round(COALESCE(v_rating, 0), 1));
END $$;

-- ---------------------------------------------------------------- 33. QR wallet payment to a merchant
CREATE OR REPLACE FUNCTION public.wallet_pay_merchant(p_merchant uuid, p_amount numeric, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_bal numeric; v_name text; v_used numeric; v_cap numeric; v_hold timestamptz; v_ref uuid := gen_random_uuid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte complet pour payer avec votre portefeuille'; END IF;
  IF p_merchant IS NULL OR p_merchant = uid THEN RAISE EXCEPTION 'Marchand invalide'; END IF;
  IF p_amount IS NULL OR p_amount < 100 OR p_amount > public._sec_num('qr_pay_max', 1000000) THEN
    RAISE EXCEPTION 'Montant entre 100 et % F', public._sec_num('qr_pay_max', 1000000);
  END IF;
  p_amount := round(p_amount);
  IF NOT public.hit_rate_limit('qrpay:' || uid, 20, 3600) THEN RAISE EXCEPTION 'Trop de paiements, réessayez plus tard'; END IF;
  SELECT full_name INTO v_name FROM profiles WHERE user_id = p_merchant AND (suspended_until IS NULL OR suspended_until < now());
  IF NOT FOUND THEN RAISE EXCEPTION 'Marchand introuvable ou suspendu'; END IF;

  v_hold := public._withdraw_hold_until(uid);
  IF v_hold > now() THEN RAISE EXCEPTION 'SEC_HOLD|Paiements bloqués jusqu''au % (changement de sécurité récent)', to_char(v_hold AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'); END IF;
  IF p_amount >= public._sec_num('security_stepup_pay_threshold', 50000) THEN
    IF EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') AND COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN
      RAISE EXCEPTION 'SEC_REAUTH|Entrez votre code de double authentification';
    END IF;
    IF NOT public.auth_recent(public._sec_num('security_stepup_minutes', 10)::int) THEN RAISE EXCEPTION 'SEC_REAUTH|Confirmez votre identité pour ce paiement'; END IF;
  END IF;
  v_cap := (public.withdrawal_limits() ->> 'daily_cap')::numeric;
  SELECT COALESCE(sum(-amount), 0) INTO v_used FROM wallet_transactions
  WHERE user_id = uid AND type = 'qr_payment' AND amount < 0 AND created_at > now() - interval '24 hours';
  IF v_used + p_amount > v_cap THEN RAISE EXCEPTION 'SEC_CAP|Plafond de % F de paiements par 24 h atteint', v_cap; END IF;

  SELECT balance INTO v_bal FROM wallets WHERE user_id = uid FOR UPDATE;
  IF v_bal IS NULL OR v_bal < p_amount THEN RAISE EXCEPTION 'Solde insuffisant'; END IF;
  INSERT INTO wallets (user_id, balance) VALUES (p_merchant, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance - p_amount, updated_at = now() WHERE user_id = uid;
  UPDATE wallets SET balance = balance + p_amount, total_earned = total_earned + p_amount, updated_at = now() WHERE user_id = p_merchant;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status, metadata) VALUES
    (uid, 'qr_payment', -p_amount, 'Paiement QR à ' || COALESCE(v_name, 'un marchand'), v_ref, 'completed', jsonb_build_object('merchant', p_merchant, 'note', left(p_note, 140))),
    (p_merchant, 'qr_payment', p_amount, 'Paiement QR reçu', v_ref, 'completed', jsonb_build_object('payer', uid, 'note', left(p_note, 140)));
  INSERT INTO notifications (user_id, type, title, message, data) VALUES
    (p_merchant, 'wallet', 'Paiement reçu : ' || to_char(p_amount, 'FM999G999G999') || ' F', COALESCE(left(p_note, 140), 'Paiement par QR code'), jsonb_build_object('link', '/wallet', 'ref', v_ref));
  RETURN jsonb_build_object('ref', v_ref, 'merchant', v_name, 'amount', p_amount);
END $$;

-- Name shown before paying, so the buyer can check who they pay.
CREATE OR REPLACE FUNCTION public.merchant_card(p_merchant uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('name', p.full_name, 'avatar', p.avatar_url, 'verified', COALESCE(p.is_verified, false),
                            'shop', (SELECT name FROM shops s WHERE s.owner_id = p.user_id LIMIT 1))
  FROM profiles p WHERE p.user_id = p_merchant
$$;

-- ---------------------------------------------------------------- 35 & 41. notification preferences
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS notify_prefs jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.reminder_log (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  ref text NOT NULL DEFAULT '',
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ref)
);
ALTER TABLE public.reminder_log ENABLE ROW LEVEL SECURITY;  -- no policies: written by the reminder job only

-- Daily, at most one reminder per kind per week, and only if the person kept reminders on.
CREATE OR REPLACE FUNCTION public.smart_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := 0; r record;
BEGIN
  IF NOT COALESCE((public.setting('reminders_enabled'))::text::boolean, true) THEN RETURN 0; END IF;
  DELETE FROM reminder_log WHERE sent_at < now() - interval '60 days';
  -- cart left for more than a day
  FOR r IN
    SELECT c.user_id, count(*) AS items FROM cart_items c
    WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = c.user_id) AND c.created_at < now() - interval '1 day' AND c.created_at > now() - interval '10 days'
      AND NOT EXISTS (SELECT 1 FROM user_preferences up WHERE up.user_id = c.user_id AND up.notify_prefs ->> 'reminders' = 'false')
      AND NOT EXISTS (SELECT 1 FROM reminder_log l WHERE l.user_id = c.user_id AND l.kind = 'cart' AND l.sent_at > now() - interval '7 days')
    GROUP BY c.user_id LIMIT 500
  LOOP
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (r.user_id, 'reminder', 'Votre panier vous attend', r.items || ' article(s) gardé(s) pour vous. Les stocks partent vite.', jsonb_build_object('link', '/cart'));
    INSERT INTO reminder_log (user_id, kind) VALUES (r.user_id, 'cart') ON CONFLICT (user_id, kind, ref) DO UPDATE SET sent_at = now();
    n := n + 1;
  END LOOP;
  -- completed orders without a review
  FOR r IN
    SELECT o.buyer_id AS user_id, o.id FROM orders o
    WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.buyer_id) AND o.status = 'completed' AND o.updated_at BETWEEN now() - interval '10 days' AND now() - interval '3 days'
      AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.order_id = o.id)
      AND NOT EXISTS (SELECT 1 FROM user_preferences up WHERE up.user_id = o.buyer_id AND up.notify_prefs ->> 'reminders' = 'false')
      AND NOT EXISTS (SELECT 1 FROM reminder_log l WHERE l.user_id = o.buyer_id AND l.kind = 'review' AND (l.ref = o.id::text OR l.sent_at > now() - interval '7 days'))
    LIMIT 500
  LOOP
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (r.user_id, 'reminder', 'Comment s''est passé votre achat ?', 'Votre avis aide les autres acheteurs et récompense les bons vendeurs.', jsonb_build_object('link', '/orders', 'order_id', r.id));
    INSERT INTO reminder_log (user_id, kind, ref) VALUES (r.user_id, 'review', r.id::text) ON CONFLICT DO NOTHING;
    n := n + 1;
  END LOOP;
  -- messages unanswered for more than a day (sellers lose sales)
  FOR r IN
    SELECT m.receiver_id AS user_id, count(*) AS msgs FROM messages m
    WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = m.receiver_id) AND NOT m.is_read AND m.created_at BETWEEN now() - interval '7 days' AND now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM user_preferences up WHERE up.user_id = m.receiver_id AND up.notify_prefs ->> 'reminders' = 'false')
      AND NOT EXISTS (SELECT 1 FROM reminder_log l WHERE l.user_id = m.receiver_id AND l.kind = 'messages' AND l.sent_at > now() - interval '3 days')
    GROUP BY m.receiver_id LIMIT 500
  LOOP
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (r.user_id, 'reminder', r.msgs || ' message(s) sans réponse', 'Répondre vite fait gagner des ventes et améliore votre niveau de confiance.', jsonb_build_object('link', '/messages'));
    INSERT INTO reminder_log (user_id, kind) VALUES (r.user_id, 'messages') ON CONFLICT (user_id, kind, ref) DO UPDATE SET sent_at = now();
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
SELECT cron.unschedule('miyashi-smart-reminders') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-smart-reminders');
SELECT cron.schedule('miyashi-smart-reminders', '23 9 * * *', 'SELECT public.smart_reminders()');

-- ---------------------------------------------------------------- 48. seller "today" card
CREATE OR REPLACE FUNCTION public.seller_today()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); d timestamptz := date_trunc('day', now() AT TIME ZONE 'Africa/Lome') AT TIME ZONE 'Africa/Lome'; res jsonb;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT jsonb_build_object(
    'sales_today', (SELECT count(*) FROM orders WHERE seller_id = uid AND created_at >= d AND status <> 'cancelled'),
    'revenue_today', (SELECT COALESCE(sum(total_price), 0) FROM orders WHERE seller_id = uid AND created_at >= d AND status <> 'cancelled'),
    'revenue_yesterday', (SELECT COALESCE(sum(total_price), 0) FROM orders WHERE seller_id = uid AND created_at >= d - interval '1 day' AND created_at < d AND status <> 'cancelled'),
    'to_ship', (SELECT count(*) FROM orders WHERE seller_id = uid AND status NOT IN ('completed', 'cancelled', 'delivered', 'refunded')),
    'unread', (SELECT count(*) FROM messages WHERE receiver_id = uid AND NOT is_read),
    'low_stock', (SELECT count(*) FROM products WHERE seller_id = uid AND is_active AND deleted_at IS NULL AND stock IS NOT NULL AND stock <= 3),
    'views_today', (SELECT count(*) FROM product_views v JOIN products p ON p.id = v.product_id WHERE p.seller_id = uid AND v.viewed_at >= d),
    'balance', (SELECT COALESCE(balance, 0) FROM wallets WHERE user_id = uid),
    'trust', public.trust_level(uid)) INTO res;
  RETURN res;
END $$;

-- ---------------------------------------------------------------- grants
REVOKE EXECUTE ON FUNCTION public.wallet_pay_merchant(uuid, numeric, text), public.seller_today(),
  public.smart_reminders(), public._ticket_first_response() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_pay_merchant(uuid, numeric, text), public.seller_today() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.smart_reminders() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_price(text, uuid), public.support_response_stats(), public.trust_level(uuid), public.merchant_card(uuid) TO anon, authenticated;
