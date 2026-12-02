-- Admin console overview, AI follow-up, platform assistant settings.

-------------------------------------------------------------------------------
-- 1. Platform assistant settings (one row, admins only; the public part through an RPC)
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_ai_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  assistant_name text NOT NULL DEFAULT 'Assistant MIYASHI' CHECK (char_length(assistant_name) BETWEEN 2 AND 40),
  welcome text NOT NULL DEFAULT 'Bonjour 👋 Je réponds à vos questions sur MIYASHI : commandes, paiements, livraison, colis, litiges.'
    CHECK (char_length(welcome) <= 300),
  suggestions text[] NOT NULL DEFAULT ARRAY['Où en est ma dernière commande ?', 'Comment expédier un colis ?', 'Comment marche le paiement à la livraison ?', 'Comment ouvrir un litige ?']
    CHECK (cardinality(suggestions) <= 6),
  instructions text CHECK (instructions IS NULL OR char_length(instructions) <= 3000),
  floating_button boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.platform_ai_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.platform_ai_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage AI settings" ON public.platform_ai_settings;
CREATE POLICY "Admins manage AI settings" ON public.platform_ai_settings FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- What visitors need to show the assistant (no internal instructions).
CREATE OR REPLACE FUNCTION public.get_platform_assistant()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'name', s.assistant_name, 'welcome', s.welcome, 'suggestions', to_jsonb(s.suggestions),
    'floating', s.floating_button,
    'enabled', COALESCE((SELECT enabled FROM feature_flags WHERE key = 'ai_assistant'), true))
  FROM platform_ai_settings s WHERE s.id = 1
$$;
REVOKE EXECUTE ON FUNCTION public.get_platform_assistant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_assistant() TO anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Admin overview: exact counts, what needs action, 14-day series
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM profiles),
    'users_7d', (SELECT count(*) FROM profiles WHERE created_at > now() - interval '7 days'),
    'users_prev_7d', (SELECT count(*) FROM profiles WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days'),
    'orders_30d', (SELECT count(*) FROM orders WHERE created_at > now() - interval '30 days' AND status <> 'cancelled'),
    'orders_prev_30d', (SELECT count(*) FROM orders WHERE created_at BETWEEN now() - interval '60 days' AND now() - interval '30 days' AND status <> 'cancelled'),
    'gmv_30d', (SELECT COALESCE(sum(total_price), 0) FROM orders WHERE created_at > now() - interval '30 days' AND status <> 'cancelled'),
    'gmv_prev_30d', (SELECT COALESCE(sum(total_price), 0) FROM orders WHERE created_at BETWEEN now() - interval '60 days' AND now() - interval '30 days' AND status <> 'cancelled'),
    'products', (SELECT count(*) FROM products WHERE is_active AND deleted_at IS NULL),
    'services', (SELECT count(*) FROM services WHERE is_active),
    'shops', (SELECT count(*) FROM shops),
    'drivers', (SELECT count(*) FROM driver_profiles),
    'drivers_available', (SELECT count(*) FROM driver_profiles WHERE is_available),
    'deliveries_pending', (SELECT count(*) FROM delivery_requests WHERE status = 'pending'),
    'deliveries_active', (SELECT count(*) FROM delivery_requests WHERE status IN ('accepted', 'picked_up')),
    'parcels_today', (SELECT count(*) FROM parcels WHERE created_at > date_trunc('day', now())),
    'parcels_30d', (SELECT count(*) FROM parcels WHERE created_at > now() - interval '30 days'),
    'ai_24h', (SELECT count(*) FROM ai_usage WHERE created_at > now() - interval '24 hours'),
    'assistants_on', (SELECT count(*) FROM shop_assistants WHERE enabled),
    'queue', jsonb_build_object(
      'kyc', (SELECT count(*) FROM kyc_documents WHERE status = 'pending'),
      'disputes', (SELECT count(*) FROM disputes WHERE status NOT IN ('resolved', 'closed', 'rejected')),
      'reports', (SELECT count(*) FROM reports WHERE status = 'pending'),
      'moderation', (SELECT count(*) FROM moderation_flags WHERE status = 'open'),
      'tickets', (SELECT count(*) FROM support_tickets WHERE status IN ('open', 'in_progress')),
      'partners', (SELECT count(*) FROM pickup_partner_applications WHERE status IN ('submitted', 'under_review', 'visit_scheduled')),
      'deliveries_waiting', (SELECT count(*) FROM delivery_requests WHERE status = 'pending' AND created_at < now() - interval '30 minutes')),
    'settings', jsonb_build_object('escrow', public.escrow_enabled(), 'compliance', public.compliance_mode()),
    'daily', (SELECT jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'orders', (SELECT count(*) FROM orders o WHERE o.created_at >= d AND o.created_at < d + interval '1 day' AND o.status <> 'cancelled'),
        'gmv', (SELECT COALESCE(sum(total_price), 0) FROM orders o WHERE o.created_at >= d AND o.created_at < d + interval '1 day' AND o.status <> 'cancelled'),
        'signups', (SELECT count(*) FROM profiles p WHERE p.created_at >= d AND p.created_at < d + interval '1 day'),
        'parcels', (SELECT count(*) FROM parcels x WHERE x.created_at >= d AND x.created_at < d + interval '1 day')) ORDER BY d)
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d),
    'recent_orders', (SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) FROM (
        SELECT o.id, o.total_price, o.status, o.payment_status, o.created_at, COALESCE(p.title, s.title) AS title
        FROM orders o LEFT JOIN products p ON p.id = o.product_id LEFT JOIN services s ON s.id = o.service_id
        ORDER BY o.created_at DESC LIMIT 6) r),
    'recent_users', (SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) FROM (
        SELECT user_id, full_name, avatar_url, created_at FROM profiles ORDER BY created_at DESC LIMIT 6) r)
  ) INTO v;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_overview() TO authenticated;

-------------------------------------------------------------------------------
-- 3. AI follow-up for admins (counts only, no message content)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_ai_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN jsonb_build_object(
    'requests_24h', (SELECT count(*) FROM ai_usage WHERE created_at > now() - interval '24 hours'),
    'requests_30d', (SELECT count(*) FROM ai_usage WHERE created_at > now() - interval '30 days'),
    'users_30d', (SELECT count(DISTINCT user_id) FROM ai_usage WHERE created_at > now() - interval '30 days'),
    'by_action', (SELECT COALESCE(jsonb_agg(jsonb_build_object('action', a, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
        SELECT CASE WHEN action LIKE 'recruit:%' THEN 'recruit' ELSE action END AS a, count(*) n
        FROM ai_usage WHERE created_at > now() - interval '30 days' GROUP BY 1) x),
    'daily', (SELECT jsonb_agg(jsonb_build_object('day', to_char(d, 'YYYY-MM-DD'),
        'n', (SELECT count(*) FROM ai_usage u WHERE u.created_at >= d AND u.created_at < d + interval '1 day')) ORDER BY d)
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d),
    'assistants_on', (SELECT count(*) FROM shop_assistants WHERE enabled),
    'assistants_total', (SELECT count(*) FROM shop_assistants),
    'assistant_replies_month', (SELECT COALESCE(sum(replies), 0) FROM assistant_usage WHERE month = date_trunc('month', now())::date),
    'subscribers', (SELECT count(*) FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.status = 'active' AND s.current_period_end > now() AND p.ai_replies > 0),
    'flags', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled, 'description', description) ORDER BY key), '[]'::jsonb)
        FROM feature_flags WHERE key LIKE 'ai_%')
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_ai_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_overview() TO authenticated;

-------------------------------------------------------------------------------
-- 4. Who can have a personal assistant: anyone who sells or offers something
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_assistant_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_quota int; v_used int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  v_quota := public.assistant_quota(v_uid);
  SELECT replies INTO v_used FROM assistant_usage WHERE owner_id = v_uid AND month = date_trunc('month', now())::date;
  RETURN jsonb_build_object(
    'eligible', EXISTS (SELECT 1 FROM user_roles WHERE user_id = v_uid AND role::text IN ('seller', 'provider', 'freelance', 'employer'))
             OR EXISTS (SELECT 1 FROM shops WHERE owner_id = v_uid)
             OR EXISTS (SELECT 1 FROM products WHERE seller_id = v_uid AND is_active)
             OR EXISTS (SELECT 1 FROM services WHERE provider_id = v_uid AND is_active),
    'products', (SELECT count(*) FROM products WHERE seller_id = v_uid AND is_active AND deleted_at IS NULL),
    'services', (SELECT count(*) FROM services WHERE provider_id = v_uid AND is_active),
    'shop', (SELECT jsonb_build_object('name', name, 'slug', slug) FROM shops WHERE owner_id = v_uid LIMIT 1),
    'quota', v_quota, 'used', COALESCE(v_used, 0),
    'enabled', COALESCE((SELECT enabled FROM shop_assistants WHERE owner_id = v_uid), false),
    'configured', EXISTS (SELECT 1 FROM shop_assistants WHERE owner_id = v_uid));
END $$;
REVOKE EXECUTE ON FUNCTION public.my_assistant_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_assistant_status() TO authenticated;

-------------------------------------------------------------------------------
-- 5. Admins see support tickets and delivery courses; answer a ticket
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins read tickets" ON public.support_tickets;
CREATE POLICY "Admins read tickets" ON public.support_tickets FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins read deliveries" ON public.delivery_requests;
CREATE POLICY "Admins read deliveries" ON public.delivery_requests FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- Status change + answer sent to the user as a notification (the ticket stays the user's).
CREATE OR REPLACE FUNCTION public.admin_answer_ticket(p_id uuid, p_status text, p_reply text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t support_tickets;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF p_status NOT IN ('open', 'in_progress', 'resolved', 'closed') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  UPDATE support_tickets SET status = p_status, updated_at = now() WHERE id = p_id RETURNING * INTO t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket introuvable'; END IF;
  IF NULLIF(btrim(p_reply), '') IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (t.user_id, 'system', 'Réponse du support : ' || left(t.subject, 60), left(btrim(p_reply), 2000), jsonb_build_object('ticket_id', t.id, 'link', '/support'));
  END IF;
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'answer_ticket', 'support_tickets', t.id::text, jsonb_build_object('status', p_status, 'replied', NULLIF(btrim(p_reply), '') IS NOT NULL));
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_answer_ticket(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_answer_ticket(uuid, text, text) TO authenticated;
