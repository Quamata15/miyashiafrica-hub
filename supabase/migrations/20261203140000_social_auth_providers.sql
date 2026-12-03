-- Social sign-in (Google, Facebook, LinkedIn) and e-mail delivery through Resend.
--
-- Token verification and session creation are done by Supabase Auth (GoTrue), server side:
--   * Google and LinkedIn (OpenID Connect): the ID token's signature (provider JWKS), issuer,
--     audience (our client ID), expiry and nonce are checked before any session exists;
--   * Facebook (OAuth 2): the code is exchanged server to server with the app secret, then the
--     profile is read from the Graph API with that token.
--   Accounts with the same verified e-mail are linked to one user (one row in auth.users, one
--   row per provider in auth.identities). The session is the same Supabase JWT as e-mail sign-in.
--
-- This migration mirrors those identities into our own tables (provider / provider_id), and
-- routes every auth e-mail through the auth-email function (French templates, Resend, and no
-- password-reset e-mail for accounts that have no password).

-- 1. Sign-up method on the profile, and every linked identity.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS provider_id text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_provider_chk;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_provider_chk
  CHECK (provider IS NULL OR provider IN ('email', 'phone', 'google', 'facebook', 'linkedin', 'apple'));
COMMENT ON COLUMN public.profiles.provider IS 'How the account was created: email | phone | google | facebook | linkedin | apple';
COMMENT ON COLUMN public.profiles.provider_id IS 'Account id at that provider (OIDC sub / Facebook id); the user id for e-mail and phone';

CREATE TABLE IF NOT EXISTS public.user_auth_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('email', 'phone', 'google', 'facebook', 'linkedin', 'apple')),
  provider_id text NOT NULL,
  email text,
  linked_at timestamptz NOT NULL DEFAULT now(),
  last_sign_in_at timestamptz,
  UNIQUE (provider, provider_id)
);
CREATE INDEX IF NOT EXISTS user_auth_providers_user_idx ON public.user_auth_providers (user_id);
ALTER TABLE public.user_auth_providers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own providers" ON public.user_auth_providers;
CREATE POLICY "own providers" ON public.user_auth_providers FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "admins read providers" ON public.user_auth_providers;
CREATE POLICY "admins read providers" ON public.user_auth_providers FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'));
REVOKE INSERT, UPDATE, DELETE ON public.user_auth_providers FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.auth_provider_name(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'linkedin_oidc' THEN 'linkedin' ELSE p END
$$;

-- 2. Mirror auth.identities (written by Supabase Auth after it has verified the provider token).
CREATE OR REPLACE FUNCTION public.sync_auth_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_provider text := public.auth_provider_name(NEW.provider);
BEGIN
  IF v_provider NOT IN ('email', 'phone', 'google', 'facebook', 'linkedin', 'apple') THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.user_auth_providers AS u (user_id, provider, provider_id, email, linked_at, last_sign_in_at)
  VALUES (NEW.user_id, v_provider, NEW.provider_id, NEW.email, coalesce(NEW.created_at, now()), NEW.last_sign_in_at)
  ON CONFLICT (provider, provider_id) DO UPDATE
    SET user_id = EXCLUDED.user_id, email = EXCLUDED.email, last_sign_in_at = EXCLUDED.last_sign_in_at;
  -- The first identity is the sign-up method; linking another provider later keeps it.
  UPDATE public.profiles SET provider = v_provider, provider_id = NEW.provider_id
   WHERE user_id = NEW.user_id AND provider IS NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_auth_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_identity_saved ON auth.identities;
CREATE TRIGGER on_auth_identity_saved AFTER INSERT OR UPDATE ON auth.identities
  FOR EACH ROW EXECUTE FUNCTION public.sync_auth_identity();

-- Backfill existing accounts.
INSERT INTO public.user_auth_providers (user_id, provider, provider_id, email, linked_at, last_sign_in_at)
SELECT i.user_id, public.auth_provider_name(i.provider), i.provider_id, i.email, coalesce(i.created_at, now()), i.last_sign_in_at
  FROM auth.identities i
 WHERE public.auth_provider_name(i.provider) IN ('email', 'phone', 'google', 'facebook', 'linkedin', 'apple')
ON CONFLICT (provider, provider_id) DO NOTHING;
UPDATE public.profiles p SET provider = f.provider, provider_id = f.provider_id
  FROM (SELECT DISTINCT ON (user_id) user_id, provider, provider_id FROM public.user_auth_providers ORDER BY user_id, linked_at) f
 WHERE p.user_id = f.user_id AND p.provider IS NULL;

-- 3. Auth e-mails: Supabase Auth "Send Email" hook -> auth-email function (Resend).
CREATE OR REPLACE FUNCTION public.call_internal_function(p_fn text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_url text;
BEGIN
  IF p_fn NOT IN ('notifications-cron','notify-dispatch','embed','moderate','health','backup-export','newsletter','shop-assistant','auth-message','auth-email') THEN
    RAISE EXCEPTION 'Unknown function %', p_fn;
  END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
  RETURN net.http_post(
    url := rtrim(COALESCE(v_url, 'https://decycxufopbagjdpejul.supabase.co'), '/') || '/functions/v1/' || p_fn,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notifications_cron_secret')),
    body := p_body, timeout_milliseconds := 30000);
END $function$;

CREATE OR REPLACE FUNCTION public.send_email_hook(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text := lower(coalesce(event->'user'->>'email', ''));
BEGIN
  -- At most 6 auth e-mails per address per hour (sign-up, reset, magic link…), 500 per hour overall.
  IF NOT public.hit_rate_limit('authmail:' || md5(v_email), 6, 3600) OR NOT public.hit_rate_limit('authmail:all', 500, 3600) THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 429, 'message', 'Trop d''e-mails demandés. Réessayez dans une heure.'));
  END IF;
  PERFORM public.call_internal_function('auth-email', jsonb_build_object('user', event->'user', 'email_data', event->'email_data'));
  RETURN '{}'::jsonb;
END $$;
REVOKE ALL ON FUNCTION public.send_email_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_email_hook(jsonb) TO supabase_auth_admin;
