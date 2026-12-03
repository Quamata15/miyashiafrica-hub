-- Security audit (46 points): access fixes found by the parallel attack review, login lockout,
-- per-address newsletter limit. Nothing here removes a feature the app uses: every client write
-- that remains (messages.is_read, conversations.last_message_at, driver own profile) is kept.

-- 1. Escrow rows are only written by server functions (payments, confirmations, disputes).
DROP POLICY IF EXISTS "System can create escrow transactions" ON public.escrow_transactions;
DROP POLICY IF EXISTS "Participants can update escrow" ON public.escrow_transactions;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.escrow_transactions FROM anon, authenticated;

-- 2. Payments, subscriptions and loyalty points are created by server functions only.
DROP POLICY IF EXISTS "Users can create payments" ON public.payments;
DROP POLICY IF EXISTS "Users can create subscriptions" ON public.user_subscriptions;
DROP POLICY IF EXISTS "Users can insert own loyalty" ON public.loyalty_points;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.payments, public.user_subscriptions, public.loyalty_points FROM anon, authenticated;

-- 3. Orders: delivery fields are set by the delivery flow (server functions), never by a user.
CREATE OR REPLACE FUNCTION public.guard_order_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;  -- server functions
  IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.total_price IS DISTINCT FROM OLD.total_price OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.product_id IS DISTINCT FROM OLD.product_id OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.unit_price IS DISTINCT FROM OLD.unit_price
     OR NEW.payment_mode IS DISTINCT FROM OLD.payment_mode OR NEW.variant_id IS DISTINCT FROM OLD.variant_id THEN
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
END $function$;

-- 4. Chat attachments: only the two people of the conversation can upload to it or open its files.
--    Path: <uploader id>/<conversation id>/<file>.
DROP POLICY IF EXISTS "Users can view chat attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload chat attachments" ON storage.objects;
DROP POLICY IF EXISTS "Chat participants can view attachments" ON storage.objects;
DROP POLICY IF EXISTS "Chat participants can upload attachments" ON storage.objects;
CREATE POLICY "Chat participants can view attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-attachments' AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id::text = (storage.foldername(name))[2]
      AND (SELECT auth.uid()) IN (c.participant_1, c.participant_2)));
CREATE POLICY "Chat participants can upload attachments" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (SELECT 1 FROM public.conversations c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND (SELECT auth.uid()) IN (c.participant_1, c.participant_2)));

-- 5. Messages: the receiver may only mark a message as read. Conversations: participants may only
--    bump the last activity time (participants can never be swapped).
REVOKE UPDATE ON public.messages FROM anon, authenticated;
GRANT UPDATE (is_read) ON public.messages TO authenticated;
REVOKE UPDATE ON public.conversations FROM anon, authenticated;
GRANT UPDATE (last_message_at) ON public.conversations TO authenticated;
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_attachment_https;
ALTER TABLE public.messages ADD CONSTRAINT messages_attachment_https
  CHECK (attachment_url IS NULL OR attachment_url ~ '^https://');

-- 6. Driver profiles: licence number, agent code and commission stay private. Everyone else reads the
--    public view (what the driver choice screen needs).
DROP POLICY IF EXISTS "Driver profiles viewable by everyone" ON public.driver_profiles;
DROP POLICY IF EXISTS "Drivers can view own profile" ON public.driver_profiles;
DROP POLICY IF EXISTS "Admins can view driver profiles" ON public.driver_profiles;
CREATE POLICY "Drivers can view own profile" ON public.driver_profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Admins can view driver profiles" ON public.driver_profiles FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'::app_role));

DROP VIEW IF EXISTS public.driver_profiles_public;
CREATE VIEW public.driver_profiles_public WITH (security_invoker = off, security_barrier = true) AS
  SELECT id, user_id, zone, vehicle_type, is_available, average_rating, badge, total_deliveries,
         loyalty_points, photo_url, created_at, updated_at
  FROM public.driver_profiles;
REVOKE ALL ON public.driver_profiles_public FROM anon, authenticated;
GRANT SELECT ON public.driver_profiles_public TO anon, authenticated;

-- 7. Newsletter: at most 3 confirmation e-mails a day to the same address (anti-harassment).
CREATE OR REPLACE FUNCTION public.subscribe_newsletter(p_email text, p_source text DEFAULT 'footer'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_email text := lower(btrim(p_email)); s newsletter_subscribers; v_key text;
BEGIN
  v_key := 'newsletter:' || COALESCE(auth.uid()::text, current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', 'anon');
  IF NOT public.hit_rate_limit(v_key, 5, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  IF length(v_email) > 254 OR v_email !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' THEN RAISE EXCEPTION 'Adresse e-mail invalide'; END IF;
  IF NOT public.hit_rate_limit('nl_email:' || md5(v_email), 3, 86400) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT * INTO s FROM newsletter_subscribers WHERE lower(email) = v_email;
  IF FOUND AND s.confirmed_at IS NOT NULL AND s.unsubscribed_at IS NULL THEN RETURN jsonb_build_object('status', 'already'); END IF;
  IF FOUND THEN
    UPDATE newsletter_subscribers SET unsubscribed_at = NULL, confirmed_at = NULL, token = encode(extensions.gen_random_bytes(18), 'hex'),
      user_id = COALESCE(user_id, auth.uid()) WHERE id = s.id RETURNING * INTO s;
  ELSE
    INSERT INTO newsletter_subscribers (email, user_id, source) VALUES (v_email, auth.uid(), left(p_source, 40)) RETURNING * INTO s;
  END IF;
  PERFORM public.call_internal_function('newsletter', jsonb_build_object('subscriber_id', s.id, 'action', 'confirm'));
  RETURN jsonb_build_object('status', 'pending');
END $function$;

-- 8. Login lockout: 5 wrong passwords for one address lock it for 15 minutes (on top of Supabase Auth's
--    own per-IP limits). Addresses are stored hashed.
CREATE TABLE IF NOT EXISTS public.login_attempts (
  email_hash text PRIMARY KEY,
  failures int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.login_guard(p_email text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r login_attempts;
BEGIN
  SELECT * INTO r FROM login_attempts WHERE email_hash = md5(lower(btrim(coalesce(p_email, ''))));
  IF FOUND AND r.locked_until > now() THEN
    RETURN jsonb_build_object('locked', true, 'retry_after', ceil(extract(epoch FROM r.locked_until - now()))::int);
  END IF;
  RETURN jsonb_build_object('locked', false);
END $function$;

CREATE OR REPLACE FUNCTION public.login_failed(p_email text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_hash text := md5(lower(btrim(coalesce(p_email, '')))); r login_attempts;
BEGIN
  IF NOT public.hit_rate_limit('login_failed:' || COALESCE(current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', 'anon'), 30, 900) THEN
    RETURN jsonb_build_object('locked', true, 'retry_after', 900);
  END IF;
  INSERT INTO login_attempts AS a (email_hash, failures, updated_at) VALUES (v_hash, 1, now())
  ON CONFLICT (email_hash) DO UPDATE SET
    failures = CASE WHEN a.updated_at < now() - interval '15 minutes' THEN 1 ELSE a.failures + 1 END,
    updated_at = now()
  RETURNING * INTO r;
  IF r.failures >= 5 THEN
    UPDATE login_attempts SET locked_until = now() + interval '15 minutes', failures = 0 WHERE email_hash = v_hash RETURNING * INTO r;
    RETURN jsonb_build_object('locked', true, 'retry_after', 900);
  END IF;
  RETURN jsonb_build_object('locked', false, 'left', 5 - r.failures);
END $function$;

CREATE OR REPLACE FUNCTION public.login_ok()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM login_attempts WHERE email_hash = md5(lower(coalesce((SELECT email FROM auth.users WHERE id = auth.uid()), '')));
END $function$;

REVOKE ALL ON FUNCTION public.login_guard(text), public.login_failed(text), public.login_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.login_guard(text), public.login_failed(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_ok() TO authenticated;

-- 9. The agent-code generator must see every code to keep them unique, now that drivers only read
--    their own profile.
ALTER FUNCTION public.set_driver_agent_code() SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.set_driver_agent_code() FROM PUBLIC, anon, authenticated;
