-- Lot 15 — account and money protection.
-- Security events, withdrawal holds after sensitive changes, step-up confirmation, mandatory 2FA above a balance,
-- recovery codes, device list, new-login alerts, progressive lockout, guest-account limits, payout numbers
-- (encrypted, 48 h delay for a new one), new-account fund hold, KYC daily caps, staff roles, tamper-evident
-- admin journal, anti-scam chat guard, vulnerability reports, status incidents, backup watch.

-- ───────────────────────── settings ─────────────────────────
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('security_withdraw_hold_hours', '48', 'Heures pendant lesquelles les retraits sont bloqués après un changement de mot de passe, téléphone, e-mail ou double authentification'),
  ('security_stepup_minutes', '10', 'Un retrait exige une connexion confirmée il y a moins de N minutes'),
  ('security_mfa_required_balance', '200000', 'Solde (F) au-delà duquel vendeurs, chauffeurs et prestataires doivent activer la double authentification pour retirer'),
  ('security_new_account_days', '30', 'Un compte est « récent » pendant N jours'),
  ('security_new_account_hold_days', '7', 'Les gains d''un compte récent sont retirables après N jours'),
  ('security_daily_cap_unverified', '50000', 'Plafond de retrait sur 24 h sans identité vérifiée (F)'),
  ('security_daily_cap_verified', '1000000', 'Plafond de retrait sur 24 h avec identité vérifiée (F)'),
  ('security_four_eyes_threshold', '100000', 'Montant (F) à partir duquel un second administrateur doit valider un remboursement ou un paiement'),
  ('security_stepup_pay_threshold', '50000', 'Paiement par QR au-delà duquel une confirmation d''identité est demandée (F)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._sec_num(p_key text, p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN value::text::numeric
                               WHEN jsonb_typeof(value) = 'string' THEN NULLIF(value #>> '{}', '')::numeric END
                   FROM platform_settings WHERE key = p_key), p_default)
$$;

-- ───────────────────────── helpers ─────────────────────────
-- public.is_guest(p_user uuid DEFAULT auth.uid()) already exists (guest checkout) and is reused here.

/** True when the session was signed in (password, code, passkey, 2FA) less than p_minutes ago. */
CREATE OR REPLACE FUNCTION public.auth_recent(p_minutes integer)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT max((a ->> 'timestamp')::bigint)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof((SELECT auth.jwt()) -> 'amr') = 'array' THEN (SELECT auth.jwt()) -> 'amr' ELSE '[]'::jsonb END) a
  ) >= extract(epoch FROM now()) - p_minutes * 60, false)
$$;

/** Short readable device name from a browser user agent. */
CREATE OR REPLACE FUNCTION public._ua_label(p_ua text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
      WHEN p_ua IS NULL OR p_ua = '' THEN 'Appareil inconnu'
      ELSE
        CASE WHEN p_ua ~* 'edg/' THEN 'Edge' WHEN p_ua ~* 'opr/|opera' THEN 'Opera' WHEN p_ua ~* 'samsungbrowser' THEN 'Samsung Internet'
             WHEN p_ua ~* 'firefox|fxios' THEN 'Firefox' WHEN p_ua ~* 'chrome|crios' THEN 'Chrome' WHEN p_ua ~* 'safari' THEN 'Safari'
             WHEN p_ua ~* 'okhttp|dart|capacitor' THEN 'Application MIYASHI' ELSE 'Navigateur' END
        || ' · ' ||
        CASE WHEN p_ua ~* 'iphone' THEN 'iPhone' WHEN p_ua ~* 'ipad' THEN 'iPad' WHEN p_ua ~* 'android' THEN 'Android'
             WHEN p_ua ~* 'windows' THEN 'Windows' WHEN p_ua ~* 'mac os|macintosh' THEN 'Mac' WHEN p_ua ~* 'linux' THEN 'Linux' ELSE 'autre système' END
    END
$$;

-- ───────────────────────── encryption (key kept in Vault) ─────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'miyashi_data_key') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'miyashi_data_key', 'Clé de chiffrement des données sensibles (numéros de retrait)');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public._data_key()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'miyashi_data_key'
$$;
CREATE OR REPLACE FUNCTION public._enc(p text)
RETURNS bytea LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT extensions.pgp_sym_encrypt(p, public._data_key())
$$;
CREATE OR REPLACE FUNCTION public._dec(p bytea)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT extensions.pgp_sym_decrypt(p, public._data_key())
$$;
CREATE OR REPLACE FUNCTION public._phone_hash(p_digits text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT encode(extensions.hmac(p_digits, public._data_key(), 'sha256'), 'hex')
$$;
REVOKE ALL ON FUNCTION public._data_key(), public._enc(text), public._dec(bytea), public._phone_hash(text) FROM PUBLIC, anon, authenticated;

-- ───────────────────────── security events ─────────────────────────
CREATE TABLE IF NOT EXISTS public.security_events (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS security_events_user_idx ON public.security_events (user_id, created_at DESC);
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own security events" ON public.security_events;
CREATE POLICY "own security events" ON public.security_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- kinds that freeze withdrawals for security_withdraw_hold_hours
CREATE OR REPLACE FUNCTION public._sec_event(p_user uuid, p_kind text, p_detail jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_msg text;
BEGIN
  INSERT INTO security_events (user_id, kind, detail) VALUES (p_user, p_kind, COALESCE(p_detail, '{}'::jsonb));
  v_title := CASE p_kind
    WHEN 'password_changed' THEN 'Mot de passe modifié'
    WHEN 'email_changed' THEN 'Adresse e-mail modifiée'
    WHEN 'phone_changed' THEN 'Numéro de téléphone modifié'
    WHEN 'mfa_removed' THEN 'Double authentification retirée'
    WHEN 'recovery_code_used' THEN 'Code de secours utilisé'
    WHEN 'payout_added' THEN 'Nouveau numéro de retrait'
    WHEN 'not_me' THEN 'Connexions inconnues coupées'
    ELSE NULL END;
  IF v_title IS NOT NULL THEN
    v_msg := CASE WHEN p_kind IN ('password_changed','email_changed','phone_changed','mfa_removed','recovery_code_used','not_me')
      THEN 'Par sécurité, les retraits sont bloqués ' || public._sec_num('security_withdraw_hold_hours', 48)::int || ' h. Si ce n''est pas vous, ouvrez « Sécurité du compte » et cliquez « Ce n''est pas moi ».'
      ELSE 'Si ce n''est pas vous, ouvrez « Sécurité du compte » tout de suite.' END;
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (p_user, 'security', v_title, v_msg, jsonb_build_object('link', '/securite', 'kind', p_kind));
  END IF;
EXCEPTION WHEN others THEN
  -- never block a sign-in or a profile change because of a notification problem
  RAISE WARNING 'security event not recorded: %', SQLERRM;
END $$;
REVOKE ALL ON FUNCTION public._sec_event(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._withdraw_hold_until(p_user uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT max(created_at) + make_interval(hours => public._sec_num('security_withdraw_hold_hours', 48)::int)
  FROM security_events
  WHERE user_id = p_user AND kind IN ('password_changed','email_changed','phone_changed','mfa_removed','recovery_code_used','not_me')
$$;

-- password / e-mail / phone changes, recorded by the database itself (cannot be skipped by the app)
CREATE OR REPLACE FUNCTION public._on_auth_user_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.encrypted_password IS NOT NULL AND NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
    PERFORM public._sec_event(NEW.id, 'password_changed');
  END IF;
  IF OLD.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
    PERFORM public._sec_event(NEW.id, 'email_changed');
  END IF;
  IF OLD.phone IS NOT NULL AND OLD.phone <> '' AND NEW.phone IS DISTINCT FROM OLD.phone THEN
    PERFORM public._sec_event(NEW.id, 'phone_changed');
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS miyashi_security_changes ON auth.users;
CREATE TRIGGER miyashi_security_changes AFTER UPDATE OF encrypted_password, email, phone ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public._on_auth_user_change();

CREATE OR REPLACE FUNCTION public._on_mfa_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status = 'verified' THEN
    PERFORM public._sec_event(OLD.user_id, 'mfa_removed', jsonb_build_object('type', OLD.factor_type));
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
    INSERT INTO security_events (user_id, kind, detail) VALUES (NEW.user_id, 'mfa_added', jsonb_build_object('type', NEW.factor_type));
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS miyashi_mfa_changes ON auth.mfa_factors;
CREATE TRIGGER miyashi_mfa_changes AFTER UPDATE OR DELETE ON auth.mfa_factors
  FOR EACH ROW EXECUTE FUNCTION public._on_mfa_change();

-- ───────────────────────── progressive lockout ─────────────────────────
ALTER TABLE public.login_attempts ADD COLUMN IF NOT EXISTS lock_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.login_attempts ADD COLUMN IF NOT EXISTS last_lock timestamptz;

CREATE OR REPLACE FUNCTION public.login_failed(p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hash text := md5(lower(btrim(coalesce(p_email, '')))); r login_attempts; v_level int; v_wait interval;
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
    -- each new lock within 24 h lasts longer: 15 min, 1 h, 6 h, then 24 h
    v_level := CASE WHEN r.last_lock > now() - interval '24 hours' THEN r.lock_count + 1 ELSE 1 END;
    v_wait := CASE v_level WHEN 1 THEN interval '15 minutes' WHEN 2 THEN interval '1 hour' WHEN 3 THEN interval '6 hours' ELSE interval '24 hours' END;
    UPDATE login_attempts SET locked_until = now() + v_wait, failures = 0, lock_count = v_level, last_lock = now()
    WHERE email_hash = v_hash RETURNING * INTO r;
    RETURN jsonb_build_object('locked', true, 'retry_after', ceil(extract(epoch FROM v_wait))::int);
  END IF;
  RETURN jsonb_build_object('locked', false, 'left', 5 - r.failures);
END $$;

-- ───────────────────────── recovery codes ─────────────────────────
CREATE TABLE IF NOT EXISTS public.mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mfa_recovery_codes_user_idx ON public.mfa_recovery_codes (user_id);
ALTER TABLE public.mfa_recovery_codes ENABLE ROW LEVEL SECURITY;  -- no policy: only the functions below read it

CREATE OR REPLACE FUNCTION public.generate_recovery_codes()
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_codes text[] := '{}'; v_code text; i int;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  IF uid IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Connexion avec un compte complet requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') THEN
    RAISE EXCEPTION 'Activez d''abord la double authentification';
  END IF;
  IF COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN RAISE EXCEPTION 'Confirmez d''abord votre code de double authentification'; END IF;
  DELETE FROM mfa_recovery_codes WHERE user_id = uid;
  FOR i IN 1..10 LOOP
    SELECT string_agg(substr(alphabet, 1 + (get_byte(b, k) % 32), 1), '' ORDER BY k) INTO v_code
    FROM (SELECT extensions.gen_random_bytes(8) b) s, generate_series(0, 7) k;
    v_code := substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    v_codes := v_codes || v_code;
    INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (uid, extensions.crypt(v_code, extensions.gen_salt('bf', 8)));
  END LOOP;
  INSERT INTO security_events (user_id, kind) VALUES (uid, 'recovery_codes_created');
  RETURN v_codes;
END $$;

CREATE OR REPLACE FUNCTION public.recovery_codes_left()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM mfa_recovery_codes WHERE user_id = auth.uid() AND used_at IS NULL
$$;

/** Lost authenticator: a recovery code removes the 2FA factors so the user can sign in and set it up again. */
CREATE OR REPLACE FUNCTION public.use_recovery_code(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); r record;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Connectez-vous d''abord avec votre mot de passe'); END IF;
  IF NOT public.hit_rate_limit('recovery:' || uid, 5, 900) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Trop d''essais. Réessayez dans 15 minutes.');
  END IF;
  IF length(v_code) <> 8 THEN RETURN jsonb_build_object('ok', false, 'error', 'Code incorrect'); END IF;
  v_code := substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
  FOR r IN SELECT id, code_hash FROM mfa_recovery_codes WHERE user_id = uid AND used_at IS NULL LOOP
    IF extensions.crypt(v_code, r.code_hash) = r.code_hash THEN
      UPDATE mfa_recovery_codes SET used_at = now() WHERE id = r.id;
      DELETE FROM auth.mfa_factors WHERE user_id = uid AND factor_type IN ('totp', 'phone');
      PERFORM public._sec_event(uid, 'recovery_code_used');
      RETURN jsonb_build_object('ok', true, 'left', (SELECT count(*) FROM mfa_recovery_codes WHERE user_id = uid AND used_at IS NULL));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', false, 'error', 'Code incorrect ou déjà utilisé');
END $$;

-- ───────────────────────── devices and sessions ─────────────────────────
CREATE OR REPLACE FUNCTION public.my_sessions()
RETURNS TABLE (id uuid, device text, ip text, created_at timestamptz, last_active timestamptz, current boolean, strong boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, public._ua_label(s.user_agent),
         CASE WHEN s.ip IS NULL THEN NULL WHEN family(s.ip) = 4 THEN regexp_replace(host(s.ip), '\.\d+$', '.x') ELSE left(host(s.ip), 12) || '…' END,
         s.created_at, COALESCE(s.refreshed_at AT TIME ZONE 'UTC', s.updated_at, s.created_at),
         s.id::text = (auth.jwt() ->> 'session_id'), s.aal::text = 'aal2'
  FROM auth.sessions s
  WHERE s.user_id = auth.uid() AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY s.id::text = (auth.jwt() ->> 'session_id') DESC, COALESCE(s.refreshed_at AT TIME ZONE 'UTC', s.updated_at, s.created_at) DESC
$$;

CREATE OR REPLACE FUNCTION public.revoke_my_session(p_session uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_session::text = auth.jwt() ->> 'session_id' THEN RAISE EXCEPTION 'Pour cet appareil, utilisez « Se déconnecter »'; END IF;
  DELETE FROM auth.sessions WHERE id = p_session AND user_id = auth.uid();
  INSERT INTO security_events (user_id, kind, detail) VALUES (auth.uid(), 'session_revoked', jsonb_build_object('session', p_session));
END $$;

/** "Ce n'est pas moi": cuts every other session and freezes withdrawals. */
CREATE OR REPLACE FUNCTION public.not_me()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  DELETE FROM auth.sessions WHERE user_id = auth.uid() AND id::text IS DISTINCT FROM (auth.jwt() ->> 'session_id');
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM public._sec_event(auth.uid(), 'not_me', jsonb_build_object('sessions_closed', n));
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_other_sessions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  DELETE FROM auth.sessions WHERE user_id = auth.uid() AND id::text IS DISTINCT FROM (auth.jwt() ->> 'session_id');
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO security_events (user_id, kind, detail) VALUES (auth.uid(), 'sessions_revoked', jsonb_build_object('count', n));
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.my_security_events(p_limit integer DEFAULT 30)
RETURNS TABLE (kind text, detail jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT kind, detail, created_at FROM security_events WHERE user_id = auth.uid()
  ORDER BY created_at DESC LIMIT LEAST(GREATEST(p_limit, 1), 100)
$$;

CREATE OR REPLACE FUNCTION public.my_security_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'withdraw_hold_until', (SELECT CASE WHEN h > now() THEN h END FROM (SELECT public._withdraw_hold_until(auth.uid()) h) x),
    'has_mfa', EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = auth.uid() AND status = 'verified'),
    'recovery_codes_left', (SELECT count(*) FROM mfa_recovery_codes WHERE user_id = auth.uid() AND used_at IS NULL),
    'sessions', (SELECT count(*) FROM auth.sessions WHERE user_id = auth.uid()),
    'mfa_required_balance', public._sec_num('security_mfa_required_balance', 200000),
    'is_guest', public.is_guest())
$$;

-- new-login alerts: a scheduled job compares each new session with the devices already known
CREATE TABLE IF NOT EXISTS public.known_devices (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  label text,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_hash)
);
ALTER TABLE public.known_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own devices" ON public.known_devices;
CREATE POLICY "own devices" ON public.known_devices FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.session_scan (session_id uuid PRIMARY KEY, seen_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.session_scan ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.scan_new_sessions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; v_hash text; v_label text; v_known boolean; v_any boolean; n int := 0;
BEGIN
  FOR s IN
    SELECT se.id, se.user_id, se.user_agent, se.ip, se.created_at FROM auth.sessions se
    LEFT JOIN session_scan sc ON sc.session_id = se.id
    WHERE sc.session_id IS NULL AND se.created_at > now() - interval '1 day'
    ORDER BY se.created_at
  LOOP
    INSERT INTO session_scan (session_id) VALUES (s.id) ON CONFLICT DO NOTHING;
    CONTINUE WHEN EXISTS (SELECT 1 FROM auth.users u WHERE u.id = s.user_id AND u.is_anonymous);
    v_label := public._ua_label(s.user_agent);
    -- same browser family + system + network area (first two parts of the IP)
    v_hash := md5(v_label || '|' || COALESCE(CASE WHEN family(s.ip) = 4 THEN split_part(host(s.ip), '.', 1) || '.' || split_part(host(s.ip), '.', 2) ELSE left(host(s.ip), 9) END, ''));
    SELECT EXISTS (SELECT 1 FROM known_devices WHERE user_id = s.user_id AND device_hash = v_hash),
           EXISTS (SELECT 1 FROM known_devices WHERE user_id = s.user_id) INTO v_known, v_any;
    IF NOT v_known THEN
      INSERT INTO known_devices (user_id, device_hash, label) VALUES (s.user_id, v_hash, v_label) ON CONFLICT DO NOTHING;
      IF v_any THEN
        INSERT INTO security_events (user_id, kind, detail) VALUES (s.user_id, 'new_device', jsonb_build_object('device', v_label, 'session', s.id));
        INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.user_id, 'security', 'Nouvelle connexion à votre compte',
          v_label || ', le ' || to_char(s.created_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || '. Si ce n''est pas vous, ouvrez « Sécurité du compte » et cliquez « Ce n''est pas moi ».',
          jsonb_build_object('link', '/securite', 'kind', 'new_device'));
        n := n + 1;
      END IF;
    ELSE
      UPDATE known_devices SET last_seen = now() WHERE user_id = s.user_id AND device_hash = v_hash;
    END IF;
  END LOOP;
  DELETE FROM session_scan WHERE seen_at < now() - interval '3 days';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.scan_new_sessions() FROM PUBLIC, anon, authenticated;

-- devices of the sessions already open are known (no alert storm on the first run)
INSERT INTO public.known_devices (user_id, device_hash, label)
SELECT DISTINCT ON (se.user_id, h) se.user_id, h, public._ua_label(se.user_agent)
FROM auth.sessions se,
LATERAL (SELECT md5(public._ua_label(se.user_agent) || '|' || COALESCE(CASE WHEN family(se.ip) = 4 THEN split_part(host(se.ip), '.', 1) || '.' || split_part(host(se.ip), '.', 2) ELSE left(host(se.ip), 9) END, '')) h) x
ON CONFLICT DO NOTHING;
INSERT INTO public.session_scan (session_id) SELECT id FROM auth.sessions ON CONFLICT DO NOTHING;

DO $$ BEGIN
  PERFORM cron.unschedule('miyashi-new-logins') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-new-logins');
  PERFORM cron.schedule('miyashi-new-logins', '*/5 * * * *', 'SELECT public.scan_new_sessions()');
END $$;

-- ───────────────────────── payout numbers (encrypted) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.payout_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  method text NOT NULL,
  phone_enc bytea NOT NULL,
  phone_hash text NOT NULL,
  phone_masked text NOT NULL,
  usable_from timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, phone_hash)
);
ALTER TABLE public.payout_methods ENABLE ROW LEVEL SECURITY;  -- read through my_payout_numbers()

CREATE OR REPLACE FUNCTION public._mask_phone(p_digits text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN length(p_digits) <= 4 THEN '••' ELSE '•• •• ' || right(p_digits, 4) END
$$;

CREATE OR REPLACE FUNCTION public.my_payout_numbers()
RETURNS TABLE (id uuid, method text, phone_masked text, usable_from timestamptz, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id, method, phone_masked, usable_from, created_at FROM payout_methods WHERE user_id = auth.uid() ORDER BY created_at
$$;

CREATE OR REPLACE FUNCTION public._payout_first_free(p_user uuid, p_digits text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- the very first number, or a number already used for a past withdrawal, is usable at once
  SELECT NOT EXISTS (SELECT 1 FROM payout_methods WHERE user_id = p_user)
     AND (NOT EXISTS (SELECT 1 FROM wallet_transactions WHERE user_id = p_user AND type = 'withdrawal')
          OR EXISTS (SELECT 1 FROM wallet_transactions WHERE user_id = p_user AND type = 'withdrawal'
                     AND regexp_replace(COALESCE(metadata ->> 'phone', ''), '\D', '', 'g') = p_digits))
$$;

CREATE OR REPLACE FUNCTION public.add_payout_number(p_method text, p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_digits text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'); v_from timestamptz; v_id uuid;
BEGIN
  IF uid IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte complet pour retirer de l''argent'; END IF;
  IF length(v_digits) < 8 OR length(v_digits) > 15 THEN RAISE EXCEPTION 'Numéro invalide'; END IF;
  IF COALESCE(p_method, '') !~ '^[a-z_]{2,20}$' OR p_method = 'card' THEN RAISE EXCEPTION 'Moyen de retrait inconnu'; END IF;
  IF EXISTS (SELECT 1 FROM payout_methods WHERE user_id = uid AND phone_hash = public._phone_hash(v_digits)) THEN
    RAISE EXCEPTION 'Ce numéro est déjà enregistré';
  END IF;
  IF (SELECT count(*) FROM payout_methods WHERE user_id = uid) >= 5 THEN RAISE EXCEPTION 'Cinq numéros au maximum : supprimez-en un d''abord'; END IF;
  IF NOT public.auth_recent(public._sec_num('security_stepup_minutes', 10)::int) THEN
    RAISE EXCEPTION 'SEC_REAUTH|Confirmez votre identité pour ajouter un numéro de retrait';
  END IF;
  v_from := CASE WHEN public._payout_first_free(uid, v_digits) THEN now()
                 ELSE now() + make_interval(hours => public._sec_num('security_withdraw_hold_hours', 48)::int) END;
  INSERT INTO payout_methods (user_id, method, phone_enc, phone_hash, phone_masked, usable_from)
  VALUES (uid, p_method, public._enc(v_digits), public._phone_hash(v_digits), public._mask_phone(v_digits), v_from)
  RETURNING id INTO v_id;
  IF v_from > now() THEN PERFORM public._sec_event(uid, 'payout_added', jsonb_build_object('masked', public._mask_phone(v_digits))); END IF;
  RETURN jsonb_build_object('id', v_id, 'usable_from', v_from, 'phone_masked', public._mask_phone(v_digits));
END $$;

CREATE OR REPLACE FUNCTION public.delete_payout_number(p_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM payout_methods WHERE id = p_id AND user_id = auth.uid()
$$;

-- ───────────────────────── withdrawal with every protection ─────────────────────────
-- The old one-argument version recorded no transaction: nobody may call it any more.
REVOKE EXECUTE ON FUNCTION public.debit_wallet(numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.withdrawal_limits()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_bal numeric := 0; v_locked numeric := 0; v_today numeric := 0; v_kyc boolean; v_cap numeric; v_new boolean;
BEGIN
  IF uid IS NULL THEN RETURN NULL; END IF;
  SELECT COALESCE(balance, 0) INTO v_bal FROM wallets WHERE user_id = uid;
  v_bal := COALESCE(v_bal, 0);
  SELECT created_at > now() - make_interval(days => public._sec_num('security_new_account_days', 30)::int) INTO v_new FROM auth.users WHERE id = uid;
  IF v_new THEN
    SELECT COALESCE(sum(amount), 0) INTO v_locked FROM wallet_transactions
    WHERE user_id = uid AND amount > 0 AND status = 'completed'
      AND type NOT IN ('refund', 'bill_refund', 'withdrawal_reversal')
      AND created_at > now() - make_interval(days => public._sec_num('security_new_account_hold_days', 7)::int);
  END IF;
  v_kyc := EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = uid AND status IN ('approved', 'verified'))
        OR EXISTS (SELECT 1 FROM profiles WHERE user_id = uid AND is_verified);
  v_cap := CASE WHEN v_kyc THEN public._sec_num('security_daily_cap_verified', 1000000) ELSE public._sec_num('security_daily_cap_unverified', 50000) END;
  SELECT COALESCE(-sum(amount), 0) INTO v_today FROM wallet_transactions
  WHERE user_id = uid AND type = 'withdrawal' AND status <> 'failed' AND created_at > now() - interval '24 hours';
  RETURN jsonb_build_object(
    'balance', v_bal, 'held_new_account', LEAST(v_locked, v_bal), 'verified', v_kyc, 'daily_cap', v_cap, 'used_24h', v_today,
    'available', GREATEST(LEAST(v_bal - v_locked, v_cap - v_today), 0),
    'hold_until', (SELECT CASE WHEN h > now() THEN h END FROM (SELECT public._withdraw_hold_until(uid) h) x));
END $$;

CREATE OR REPLACE FUNCTION public.debit_wallet(p_amount numeric, p_payment_method text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_bal numeric; v_hold timestamptz; lim jsonb; v_digits text; v_hash text; pm payout_methods;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte complet pour retirer de l''argent'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  IF NOT public.hit_rate_limit('withdraw:' || uid, 10, 3600) THEN RAISE EXCEPTION 'Trop de demandes de retrait, réessayez plus tard'; END IF;

  v_hold := public._withdraw_hold_until(uid);
  IF v_hold > now() THEN
    RAISE EXCEPTION 'SEC_HOLD|Retraits bloqués jusqu''au % (changement de sécurité récent sur le compte)', to_char(v_hold AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI');
  END IF;

  SELECT balance INTO v_bal FROM wallets WHERE user_id = uid FOR UPDATE;
  IF v_bal IS NULL OR v_bal < p_amount THEN RAISE EXCEPTION 'Insufficient balance or wallet not found'; END IF;

  -- professionals with a large balance must protect their account with 2FA
  IF v_bal >= public._sec_num('security_mfa_required_balance', 200000)
     AND EXISTS (SELECT 1 FROM user_roles WHERE user_id = uid AND role IN ('seller', 'provider', 'driver', 'freelance', 'employer'))
     AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') THEN
    RAISE EXCEPTION 'SEC_MFA_REQUIRED|Activez la double authentification pour retirer (solde supérieur à % F)', public._sec_num('security_mfa_required_balance', 200000);
  END IF;
  IF EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') AND COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN
    RAISE EXCEPTION 'SEC_REAUTH|Entrez votre code de double authentification';
  END IF;
  IF NOT public.auth_recent(public._sec_num('security_stepup_minutes', 10)::int) THEN
    RAISE EXCEPTION 'SEC_REAUTH|Confirmez votre identité pour retirer';
  END IF;

  lim := public.withdrawal_limits();
  IF p_amount > (lim ->> 'balance')::numeric - (lim ->> 'held_new_account')::numeric THEN
    RAISE EXCEPTION 'SEC_FUNDS_HELD|Compte récent : % F sont retirables après % jours', (lim ->> 'held_new_account'), public._sec_num('security_new_account_hold_days', 7)::int;
  END IF;
  IF (lim ->> 'used_24h')::numeric + p_amount > (lim ->> 'daily_cap')::numeric THEN
    RAISE EXCEPTION 'SEC_CAP|Plafond de % F par 24 h atteint%', (lim ->> 'daily_cap'), CASE WHEN (lim ->> 'verified')::boolean THEN '' ELSE ' : vérifiez votre identité pour le relever' END;
  END IF;

  -- payout number: known and usable, or the very first one (registered now)
  IF COALESCE(p_payment_method, '') <> 'card' THEN
    v_digits := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
    IF length(v_digits) < 8 THEN RAISE EXCEPTION 'Numéro de retrait invalide'; END IF;
    v_hash := public._phone_hash(v_digits);
    SELECT * INTO pm FROM payout_methods WHERE user_id = uid AND phone_hash = v_hash;
    IF NOT FOUND THEN
      IF NOT public._payout_first_free(uid, v_digits) THEN
        RAISE EXCEPTION 'SEC_NEW_NUMBER|Nouveau numéro : ajoutez-le d''abord, il sera utilisable après % h', public._sec_num('security_withdraw_hold_hours', 48)::int;
      END IF;
      INSERT INTO payout_methods (user_id, method, phone_enc, phone_hash, phone_masked)
      VALUES (uid, COALESCE(p_payment_method, 'mobile_money'), public._enc(v_digits), v_hash, public._mask_phone(v_digits))
      RETURNING * INTO pm;
    ELSIF pm.usable_from > now() THEN
      RAISE EXCEPTION 'SEC_NEW_NUMBER|Ce numéro sera utilisable le %', to_char(pm.usable_from AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI');
    END IF;
  END IF;

  UPDATE wallets SET balance = balance - p_amount, total_withdrawn = total_withdrawn + p_amount, updated_at = now()
  WHERE user_id = uid AND balance >= p_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient balance or wallet not found'; END IF;

  -- the number itself stays encrypted; the transaction only shows its last digits
  INSERT INTO wallet_transactions (user_id, type, amount, description, payment_method, status, metadata)
  VALUES (uid, 'withdrawal', -p_amount, 'Retrait via ' || COALESCE(p_payment_method, 'unknown'), p_payment_method, 'pending',
    CASE WHEN pm.id IS NOT NULL THEN jsonb_build_object('payout_method_id', pm.id, 'phone_masked', pm.phone_masked) ELSE '{}'::jsonb END);
END $$;

-- ───────────────────────── guest accounts: no selling, no withdrawals, no identity papers ─────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['products','product_variants','services','shops','jobs','kyc_documents','reviews','mobility_vehicles','companies',
                           'company_members','promo_codes','delivery_drivers','freelance_profiles','service_packages','payout_methods'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS "no guest insert" ON public.%I', t);
      EXECUTE format('CREATE POLICY "no guest insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_guest())', t);
      EXECUTE format('DROP POLICY IF EXISTS "no guest update" ON public.%I', t);
      EXECUTE format('CREATE POLICY "no guest update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_guest())', t);
    END IF;
  END LOOP;
END $$;

-- ───────────────────────── tamper-evident admin journal ─────────────────────────
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS prev_hash text;
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS hash text;
-- copy of the author kept in the chain: actor_id itself is emptied if that account is later deleted
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS actor_ref text;
UPDATE public.admin_audit_log SET actor_ref = actor_id::text WHERE actor_ref IS NULL AND actor_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public._audit_row_hash(p_prev text, r public.admin_audit_log)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT encode(extensions.digest(COALESCE(p_prev, '') || '|' || r.id || '|' || COALESCE(r.actor_ref, '') || '|' || COALESCE(r.action, '') || '|' ||
    COALESCE(r.target_table, '') || '|' || COALESCE(r.target_id, '') || '|' || COALESCE(r.before::text, '') || '|' || COALESCE(r.after::text, '') || '|' ||
    to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), 'sha256'), 'hex')
$$;

CREATE OR REPLACE FUNCTION public._audit_chain()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.actor_id IS NULL AND OLD.actor_id IS NOT NULL
     AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
    RETURN NEW;  -- the author's account was deleted (foreign key ON DELETE SET NULL); actor_ref keeps the trace
  END IF;
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Le journal d''administration ne peut être ni modifié ni effacé'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('miyashi_admin_audit_chain'));
  NEW.actor_ref := COALESCE(NEW.actor_ref, NEW.actor_id::text);
  NEW.created_at := COALESCE(NEW.created_at, now());
  SELECT hash INTO NEW.prev_hash FROM admin_audit_log WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1;
  NEW.hash := public._audit_row_hash(NEW.prev_hash, NEW);
  RETURN NEW;
END $$;

-- chain the rows already there, oldest first
DO $$
DECLARE r public.admin_audit_log; v_prev text := NULL;
BEGIN
  FOR r IN SELECT * FROM public.admin_audit_log ORDER BY id LOOP
    UPDATE public.admin_audit_log SET prev_hash = v_prev, hash = public._audit_row_hash(v_prev, r) WHERE id = r.id RETURNING hash INTO v_prev;
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS audit_chain ON public.admin_audit_log;
CREATE TRIGGER audit_chain BEFORE INSERT OR UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public._audit_chain();
REVOKE UPDATE, DELETE, TRUNCATE ON public.admin_audit_log FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_verify_audit_chain()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.admin_audit_log; v_prev text := NULL; n int := 0;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  FOR r IN SELECT * FROM admin_audit_log ORDER BY id LOOP
    n := n + 1;
    IF r.prev_hash IS DISTINCT FROM v_prev OR r.hash IS DISTINCT FROM public._audit_row_hash(v_prev, r) THEN
      RETURN jsonb_build_object('ok', false, 'checked', n, 'broken_at', r.id, 'at', r.created_at);
    END IF;
    v_prev := r.hash;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'checked', n);
END $$;

CREATE OR REPLACE FUNCTION public._admin_log(p_action text, p_table text, p_target text, p_after jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after) VALUES (auth.uid(), p_action, p_table, p_target, p_after)
$$;
REVOKE ALL ON FUNCTION public._admin_log(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ───────────────────────── staff roles ─────────────────────────
/** Admin, or a staff member of this team signed in with 2FA. */
CREATE OR REPLACE FUNCTION public.is_staff(p_team text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'admin')
    OR (EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role::text = p_team)
        AND COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'))
$$;

CREATE OR REPLACE FUNCTION public.my_staff_teams()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(role::text ORDER BY role::text), '{}') FROM user_roles
  WHERE user_id = auth.uid() AND role::text IN ('admin', 'support', 'moderator', 'finance')
$$;

CREATE OR REPLACE FUNCTION public.admin_set_staff_role(p_user uuid, p_team text, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF p_team NOT IN ('support', 'moderator', 'finance') THEN RAISE EXCEPTION 'Équipe inconnue'; END IF;
  IF p_on THEN
    INSERT INTO user_roles (user_id, role) SELECT p_user, p_team::app_role
    WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_user AND role::text = p_team);
  ELSE
    DELETE FROM user_roles WHERE user_id = p_user AND role::text = p_team;
  END IF;
  PERFORM public._admin_log(CASE WHEN p_on THEN 'staff_role_granted' ELSE 'staff_role_removed' END, 'user_roles', p_user::text, jsonb_build_object('team', p_team));
END $$;

CREATE OR REPLACE FUNCTION public.admin_staff_list()
RETURNS TABLE (user_id uuid, full_name text, teams text[], has_mfa boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN QUERY
  SELECT r.user_id, p.full_name, array_agg(r.role::text ORDER BY r.role::text),
         EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = r.user_id AND f.status = 'verified')
  FROM user_roles r LEFT JOIN profiles p ON p.user_id = r.user_id
  WHERE r.role::text IN ('admin', 'support', 'moderator', 'finance')
  GROUP BY r.user_id, p.full_name ORDER BY p.full_name;
END $$;

-- staff read/write access to the tables of their team
DO $$
DECLARE x record;
BEGIN
  FOR x IN SELECT * FROM (VALUES
      ('support_tickets', 'support'), ('disputes', 'support'), ('orders', 'support'),
      ('reports', 'moderator'), ('moderation_flags', 'moderator'), ('kyc_documents', 'moderator'), ('vendor_violations', 'moderator'), ('sanctions', 'moderator'),
      ('wallet_transactions', 'finance'), ('wallets', 'finance'), ('escrow_transactions', 'finance')) v(t, team)
  LOOP
    IF to_regclass('public.' || x.t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS "staff %s read" ON public.%I', x.team, x.t);
      EXECUTE format('CREATE POLICY "staff %s read" ON public.%I FOR SELECT TO authenticated USING (public.is_staff(%L))', x.team, x.t, x.team);
      IF x.t IN ('support_tickets', 'disputes', 'reports', 'moderation_flags', 'kyc_documents', 'vendor_violations') THEN
        EXECUTE format('DROP POLICY IF EXISTS "staff %s update" ON public.%I', x.team, x.t);
        EXECUTE format('CREATE POLICY "staff %s update" ON public.%I FOR UPDATE TO authenticated USING (public.is_staff(%L)) WITH CHECK (public.is_staff(%L))', x.team, x.t, x.team, x.team);
      END IF;
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS "staff moderator kyc files" ON storage.objects;
CREATE POLICY "staff moderator kyc files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'kyc-documents' AND public.is_staff('moderator'));

-- ───────────────────────── four-eyes approvals ─────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  payload jsonb NOT NULL,
  amount numeric,
  reason text,
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  decided_by uuid REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'failed')),
  note text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS admin_approvals_status_idx ON public.admin_approvals (status, created_at DESC);
ALTER TABLE public.admin_approvals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff read approvals" ON public.admin_approvals;
CREATE POLICY "staff read approvals" ON public.admin_approvals FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_staff('finance') OR requested_by = (SELECT auth.uid()));

/** Blocks a sensitive admin action until a second admin (or finance member) approves it. */
CREATE OR REPLACE FUNCTION public._four_eyes(p_action text, p_payload jsonb, p_amount numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_approvers int;
BEGIN
  IF current_setting('miyashi.approved_action', true) = p_action THEN RETURN; END IF;
  IF p_amount IS NOT NULL AND p_amount < public._sec_num('security_four_eyes_threshold', 100000) THEN RETURN; END IF;
  SELECT count(DISTINCT user_id) INTO v_approvers FROM user_roles WHERE role::text IN ('admin', 'finance');
  IF v_approvers < 2 THEN
    -- a single administrator cannot ask anyone: the action goes through and stays in the journal
    PERFORM public._admin_log('four_eyes_single_admin', p_action, NULL, p_payload || jsonb_build_object('amount', p_amount));
    RETURN;
  END IF;
  RAISE EXCEPTION 'APPROVAL_REQUIRED|Un second administrateur doit valider cette action%',
    CASE WHEN p_amount IS NOT NULL THEN ' (' || to_char(p_amount, 'FM999G999G999') || ' F)' ELSE '' END;
END $$;
REVOKE ALL ON FUNCTION public._four_eyes(text, jsonb, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_request_approval(p_action text, p_payload jsonb, p_amount numeric DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('support') OR public.is_staff('moderator') OR public.is_staff('finance')) THEN
    RAISE EXCEPTION 'Réservé à l''équipe';
  END IF;
  IF p_action NOT IN ('resolve_dispute', 'admin_resolve_mobility', 'apply_sanction_lift', 'admin_lift_rider_suspension', 'withdrawal_pay') THEN
    RAISE EXCEPTION 'Action inconnue';
  END IF;
  SELECT id INTO v_id FROM admin_approvals WHERE action = p_action AND payload = p_payload AND status = 'pending';
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO admin_approvals (action, payload, amount, reason, requested_by)
  VALUES (p_action, p_payload, p_amount, left(p_reason, 500), auth.uid()) RETURNING id INTO v_id;
  PERFORM public._admin_log('approval_requested', 'admin_approvals', v_id::text, jsonb_build_object('action', p_action, 'amount', p_amount));
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT DISTINCT r.user_id, 'admin', 'Validation demandée', 'Une action sensible attend votre accord.', jsonb_build_object('link', '/admin?onglet=approbations')
  FROM user_roles r WHERE r.role::text IN ('admin', 'finance') AND r.user_id <> auth.uid();
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_decide_approval(p_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a admin_approvals; p jsonb;
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('finance')) THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la finance'; END IF;
  SELECT * INTO a FROM admin_approvals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.status <> 'pending' THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée'; END IF;
  IF a.requested_by = auth.uid() THEN RAISE EXCEPTION 'Une autre personne doit valider votre demande'; END IF;
  IF NOT p_approve THEN
    UPDATE admin_approvals SET status = 'rejected', decided_by = auth.uid(), decided_at = now(), note = left(p_note, 500) WHERE id = a.id;
    PERFORM public._admin_log('approval_rejected', 'admin_approvals', a.id::text, jsonb_build_object('action', a.action));
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  p := a.payload;
  PERFORM set_config('miyashi.approved_action', a.action, true);
  BEGIN
    CASE a.action
      WHEN 'resolve_dispute' THEN PERFORM public.resolve_dispute((p ->> 'dispute')::uuid, p ->> 'outcome', COALESCE((p ->> 'refund')::numeric, 0), p ->> 'resolution');
      WHEN 'admin_resolve_mobility' THEN PERFORM public.admin_resolve_mobility((p ->> 'trip')::uuid, COALESCE((p ->> 'refund')::numeric, 0), COALESCE((p ->> 'deposit')::numeric, 0), p ->> 'note');
      WHEN 'apply_sanction_lift' THEN PERFORM public.apply_sanction((p ->> 'user')::uuid, 'lifted', NULL, p ->> 'note', NULLIF(p ->> 'violation', '')::uuid);
      WHEN 'admin_lift_rider_suspension' THEN PERFORM public.admin_lift_rider_suspension((p ->> 'user')::uuid);
      WHEN 'withdrawal_pay' THEN PERFORM public.admin_withdrawal_decide((p ->> 'tx')::uuid, 'paid', p ->> 'note');
    END CASE;
  EXCEPTION WHEN others THEN
    PERFORM set_config('miyashi.approved_action', '', true);
    UPDATE admin_approvals SET status = 'failed', decided_by = auth.uid(), decided_at = now(), error = left(SQLERRM, 500) WHERE id = a.id;
    RETURN jsonb_build_object('status', 'failed', 'error', SQLERRM);
  END;
  PERFORM set_config('miyashi.approved_action', '', true);
  UPDATE admin_approvals SET status = 'approved', decided_by = auth.uid(), decided_at = now(), note = left(p_note, 500) WHERE id = a.id;
  PERFORM public._admin_log('approval_executed', 'admin_approvals', a.id::text, jsonb_build_object('action', a.action, 'requested_by', a.requested_by));
  RETURN jsonb_build_object('status', 'approved');
END $$;

CREATE OR REPLACE FUNCTION public.admin_approvals_list(p_status text DEFAULT 'pending')
RETURNS TABLE (id uuid, action text, payload jsonb, amount numeric, reason text, status text, note text, error text,
               requested_by uuid, requester text, decided_by uuid, decider text, created_at timestamptz, decided_at timestamptz, mine boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('support') OR public.is_staff('moderator') OR public.is_staff('finance')) THEN
    RAISE EXCEPTION 'Réservé à l''équipe';
  END IF;
  RETURN QUERY
  SELECT a.id, a.action, a.payload, a.amount, a.reason, a.status, a.note, a.error, a.requested_by, pr.full_name, a.decided_by, pd.full_name,
         a.created_at, a.decided_at, a.requested_by = auth.uid()
  FROM admin_approvals a
  LEFT JOIN profiles pr ON pr.user_id = a.requested_by LEFT JOIN profiles pd ON pd.user_id = a.decided_by
  WHERE (p_status = 'all' OR a.status = p_status)
  ORDER BY a.created_at DESC LIMIT 200;
END $$;

-- ───────────────────────── withdrawals desk (finance) ─────────────────────────

CREATE OR REPLACE FUNCTION public.admin_withdrawals(p_status text DEFAULT 'pending')
RETURNS TABLE (id uuid, user_id uuid, full_name text, amount numeric, method text, phone_masked text, status text, created_at timestamptz,
               verified boolean, account_age_days integer, flags text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  RETURN QUERY
  SELECT t.id, t.user_id, p.full_name, -t.amount, t.payment_method,
         COALESCE(t.metadata ->> 'phone_masked', public._mask_phone(regexp_replace(COALESCE(t.metadata ->> 'phone', ''), '\D', '', 'g'))),
         t.status, t.created_at,
         EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = t.user_id AND k.status IN ('approved', 'verified')) OR COALESCE(p.is_verified, false),
         (extract(day FROM now() - u.created_at))::int,
         array_remove(ARRAY[
           CASE WHEN u.created_at > now() - interval '30 days' THEN 'Compte récent' END,
           CASE WHEN EXISTS (SELECT 1 FROM security_events e WHERE e.user_id = t.user_id AND e.created_at > t.created_at - interval '7 days'
                             AND e.kind IN ('password_changed', 'phone_changed', 'email_changed', 'mfa_removed', 'new_device', 'not_me')) THEN 'Changement de sécurité récent' END,
           CASE WHEN -t.amount >= public._sec_num('security_four_eyes_threshold', 100000) THEN 'Double validation' END
         ], NULL)
  FROM wallet_transactions t
  JOIN auth.users u ON u.id = t.user_id
  LEFT JOIN profiles p ON p.user_id = t.user_id
  WHERE t.type = 'withdrawal' AND (p_status = 'all' OR t.status = p_status)
  ORDER BY t.created_at DESC LIMIT 300;
END $$;

/** Shows the full payout number once, and writes who looked at it in the journal. */
CREATE OR REPLACE FUNCTION public.admin_reveal_payout(p_tx uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t wallet_transactions; v text;
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  SELECT * INTO t FROM wallet_transactions WHERE id = p_tx AND type = 'withdrawal';
  IF NOT FOUND THEN RAISE EXCEPTION 'Retrait introuvable'; END IF;
  IF t.metadata ? 'payout_method_id' THEN
    SELECT public._dec(phone_enc) INTO v FROM payout_methods WHERE id = (t.metadata ->> 'payout_method_id')::uuid;
  ELSE
    v := t.metadata ->> 'phone';
  END IF;
  PERFORM public._admin_log('payout_number_viewed', 'wallet_transactions', p_tx::text, jsonb_build_object('user', t.user_id));
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.admin_withdrawal_decide(p_tx uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t wallet_transactions;
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  IF p_decision NOT IN ('paid', 'rejected') THEN RAISE EXCEPTION 'Décision inconnue'; END IF;
  SELECT * INTO t FROM wallet_transactions WHERE id = p_tx AND type = 'withdrawal' FOR UPDATE;
  IF NOT FOUND OR t.status <> 'pending' THEN RAISE EXCEPTION 'Retrait introuvable ou déjà traité'; END IF;
  IF p_decision = 'paid' THEN
    PERFORM public._four_eyes('withdrawal_pay', jsonb_build_object('tx', p_tx, 'note', p_note), -t.amount);
    UPDATE wallet_transactions SET status = 'completed', metadata = metadata || jsonb_build_object('paid_at', now(), 'paid_by', auth.uid(), 'note', left(p_note, 300)) WHERE id = p_tx;
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (t.user_id, 'wallet', 'Retrait envoyé', to_char(-t.amount, 'FM999G999G999') || ' F ont été envoyés sur votre numéro ' || COALESCE(t.metadata ->> 'phone_masked', '') || '.', jsonb_build_object('link', '/wallet'));
  ELSE
    -- refused: the money goes back to the wallet with its own line in the history
    UPDATE wallet_transactions SET status = 'failed', metadata = metadata || jsonb_build_object('rejected_by', auth.uid(), 'note', left(p_note, 300)) WHERE id = p_tx;
    UPDATE wallets SET balance = balance - t.amount, total_withdrawn = GREATEST(total_withdrawn + t.amount, 0), updated_at = now() WHERE user_id = t.user_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.user_id, 'withdrawal_reversal', -t.amount, 'Retrait refusé : ' || COALESCE(left(p_note, 120), 'montant rendu'), t.id, 'completed');
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (t.user_id, 'wallet', 'Retrait refusé', 'Le montant est revenu dans votre portefeuille. ' || COALESCE(left(p_note, 200), ''), jsonb_build_object('link', '/wallet'));
  END IF;
  PERFORM public._admin_log('withdrawal_' || p_decision, 'wallet_transactions', p_tx::text, jsonb_build_object('amount', -t.amount, 'user', t.user_id));
END $$;

-- a refused withdrawal gets its own reversal line: payout_pending gives the money back to the wallet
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
    WHEN 'withdrawal_reversal' THEN 'payout_pending'
    WHEN 'boost' THEN 'platform_revenue'
    WHEN 'subscription' THEN 'platform_revenue'
    WHEN 'bill' THEN 'payout:bills'
    WHEN 'bill_refund' THEN 'payout:bills'
    WHEN 'agent_bonus' THEN 'marketing'
    WHEN 'referral_bonus' THEN 'marketing'
    WHEN 'promo_credit' THEN 'marketing'
    WHEN 'loyalty_reward' THEN 'marketing'
    WHEN 'company_billing' THEN 'receivable:companies'
    WHEN 'company_invoice' THEN 'receivable:companies'
    WHEN 'qr_payment' THEN 'transfer:qr'
    ELSE 'adjustment' END
$$;

-- ───────────────────────── anti-scam chat guard ─────────────────────────
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS risk text;

/** Phrases used by scammers: paying outside the platform, asking for codes, fake prizes. */
CREATE OR REPLACE FUNCTION public.scam_signals(p_text text)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN p_text ~* '(pa[iy]e[rzs]?|r[eè]gle[rzs]?|envoie[rzs]?|transf[eéè]re[rzs]?|verse[rzs]?)\M.{0,40}\m(directement|en direct|hors (de )?(la )?(plateforme|appli|application|miyashi)|sur mon (num[eé]ro|compte|flooz|t-?money|momo))'
           OR p_text ~* '\m(flooz|t-?money|mobile money|momo|moov money|orange money|wave|mtn money)\M.{0,30}\m(directement|envoie|transf|d[''’]abord|avant)'
         THEN 'off_platform_payment' END,
    CASE WHEN p_text ~* '\m(donne|envoie|communique|transmets?|dis)[- ]?(moi|nous)?\M.{0,30}\m(le |ton |votre |ce )?(code|otp|mot de passe|pin|code secret)\M' THEN 'code_request' END,
    CASE WHEN p_text ~* '(gagn[ée]s?|f[eé]licitations).{0,40}\m(lot|prix|concours|tirage|loterie)\M|frais de (d[ée]blocage|d[ée]douanement|dossier) (d[''’]abord|avant)' THEN 'fake_prize' END,
    CASE WHEN p_text ~* 'https?://(?!(www\.)?(miyashiafrica-hub\.vercel\.app|miyashi\.africa)\M)[^\s]+' THEN 'external_link' END
  ], NULL)
$$;

CREATE OR REPLACE FUNCTION public.guard_message_contacts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v_sig text[];
BEGIN
  IF NEW.content IS NULL OR public.has_role(NEW.sender_id, 'admin') OR (NEW.receiver_id IS NOT NULL AND public.has_role(NEW.receiver_id, 'admin')) THEN RETURN NEW; END IF;
  SELECT * INTO r FROM public.mask_contacts(NEW.content);
  IF r.hits > 0 THEN
    NEW.content := r.masked;
    PERFORM public._record_contact_violation(NEW.sender_id, 'message', NEW.conversation_id, r.masked);
  END IF;
  v_sig := public.scam_signals(NEW.content);
  IF 'external_link' = ANY (v_sig) THEN
    NEW.content := regexp_replace(NEW.content, 'https?://(?!(www\.)?(miyashiafrica-hub\.vercel\.app|miyashi\.africa)\M)[^\s]+', '[lien externe masqué]', 'gi');
  END IF;
  IF array_length(v_sig, 1) > 0 THEN
    NEW.risk := array_to_string(v_sig, ',');
    IF v_sig && ARRAY['off_platform_payment', 'code_request', 'fake_prize'] THEN
      INSERT INTO moderation_flags (target_type, target_id, source, severity, reasons, status)
      VALUES ('message', NEW.id, 'rules', 'medium', to_jsonb(array_prepend('scam_guard', v_sig)), 'open');
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'message guard: %', SQLERRM;
  RETURN NEW;
END $$;

-- ───────────────────────── vulnerability reports, status incidents, backup watch ─────────────────────────
CREATE TABLE IF NOT EXISTS public.vulnerability_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contact text,
  title text NOT NULL,
  details text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'fixed', 'invalid')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.vulnerability_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read reports" ON public.vulnerability_reports;
CREATE POLICY "admins read reports" ON public.vulnerability_reports FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "admins update reports" ON public.vulnerability_reports;
CREATE POLICY "admins update reports" ON public.vulnerability_reports FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.report_vulnerability(p_title text, p_details text, p_contact text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF length(btrim(COALESCE(p_title, ''))) < 5 OR length(btrim(COALESCE(p_details, ''))) < 20 THEN
    RAISE EXCEPTION 'Décrivez le problème (titre et au moins 20 caractères de détails)';
  END IF;
  IF NOT public.hit_rate_limit('vuln:' || COALESCE(auth.uid()::text, current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', 'anon'), 5, 86400) THEN
    RAISE EXCEPTION 'Trop de signalements aujourd''hui';
  END IF;
  INSERT INTO vulnerability_reports (reporter, contact, title, details) VALUES (auth.uid(), left(p_contact, 200), left(p_title, 200), left(p_details, 8000))
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT user_id, 'admin', 'Faille signalée', left(p_title, 120), jsonb_build_object('link', '/admin?onglet=security') FROM user_roles WHERE role = 'admin';
  RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION public.report_vulnerability(text, text, text) TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.status_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text,
  severity text NOT NULL DEFAULT 'minor' CHECK (severity IN ('minor', 'major', 'maintenance')),
  started_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_by uuid REFERENCES auth.users(id)
);
ALTER TABLE public.status_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public reads incidents" ON public.status_incidents;
CREATE POLICY "public reads incidents" ON public.status_incidents FOR SELECT TO anon, authenticated USING (started_at > now() - interval '30 days');
DROP POLICY IF EXISTS "admins write incidents" ON public.status_incidents;
CREATE POLICY "admins write incidents" ON public.status_incidents FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

/** Daily: alert the admins when the last verified backup is missing or older than 36 h. */
CREATE OR REPLACE FUNCTION public.watch_backups()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_last timestamptz; v_msg text;
BEGIN
  SELECT max(finished_at) INTO v_last FROM backup_runs WHERE verified AND error IS NULL;
  IF v_last IS NULL OR v_last < now() - interval '36 hours' THEN
    v_msg := CASE WHEN v_last IS NULL THEN 'Aucune sauvegarde vérifiée trouvée.' ELSE 'Dernière sauvegarde vérifiée : ' || to_char(v_last AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || '.' END;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT user_id, 'admin', 'Sauvegarde en retard', v_msg, jsonb_build_object('link', '/admin?onglet=ops') FROM user_roles WHERE role = 'admin';
    RETURN 'late';
  END IF;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.watch_backups() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  PERFORM cron.unschedule('miyashi-backup-watch') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-backup-watch');
  PERFORM cron.schedule('miyashi-backup-watch', '43 7 * * *', 'SELECT public.watch_backups()');
END $$;

-- ───────────────────────── grants ─────────────────────────
REVOKE ALL ON FUNCTION public.generate_recovery_codes(), public.use_recovery_code(text), public.recovery_codes_left(),
  public.my_sessions(), public.revoke_my_session(uuid), public.not_me(), public.revoke_other_sessions(),
  public.my_security_events(integer), public.my_security_status(), public.my_payout_numbers(), public.add_payout_number(text, text),
  public.delete_payout_number(uuid), public.withdrawal_limits(), public.my_staff_teams(), public.admin_set_staff_role(uuid, text, boolean),
  public.admin_staff_list(), public.admin_request_approval(text, jsonb, numeric, text), public.admin_decide_approval(uuid, boolean, text),
  public.admin_approvals_list(text), public.admin_withdrawals(text), public.admin_reveal_payout(uuid), public.admin_withdrawal_decide(uuid, text, text),
  public.admin_verify_audit_chain() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_recovery_codes(), public.use_recovery_code(text), public.recovery_codes_left(),
  public.my_sessions(), public.revoke_my_session(uuid), public.not_me(), public.revoke_other_sessions(),
  public.my_security_events(integer), public.my_security_status(), public.my_payout_numbers(), public.add_payout_number(text, text),
  public.delete_payout_number(uuid), public.withdrawal_limits(), public.my_staff_teams(), public.admin_set_staff_role(uuid, text, boolean),
  public.admin_staff_list(), public.admin_request_approval(text, jsonb, numeric, text), public.admin_decide_approval(uuid, boolean, text),
  public.admin_approvals_list(text), public.admin_withdrawals(text), public.admin_reveal_payout(uuid), public.admin_withdrawal_decide(uuid, text, text),
  public.admin_verify_audit_chain() TO authenticated;
