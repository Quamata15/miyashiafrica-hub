-- Admin console lockdown. On top of the password and the 2FA code, team rights (admin, support, moderator, finance)
-- only work from a device approved by the primary admin:
--   * every browser of the console carries a random device token (header x-miyashi-device); only its SHA-256 is stored;
--   * a new device waits for the primary admin's approval (the primary admin's very first device is approved on its own);
--   * 5 failures within an hour (wrong 2FA code in the console, blocked network, revoked device, too many new devices)
--     lock the console for that account for an hour and alert the primary admin;
--   * optional network rules: a list of allowed IP addresses / ranges and of allowed countries;
--   * a security journal of every event.
-- The rule is enforced in the database, inside has_role(), is_admin() and is_staff(), so it covers every admin function,
-- every RLS policy and the admin edge functions alike. Calls that do not come through the API (SQL editor, scheduled
-- jobs, tests) carry no request headers and are not concerned: they already need the database password.
-- Recovery if the primary admin loses every device: run  select public.console_recover_primary();  in the SQL editor.

CREATE TABLE IF NOT EXISTS public.console_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  primary_admin uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ip_allowlist_on boolean NOT NULL DEFAULT false,
  countries text[],
  max_attempts int NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 3 AND 10),
  lock_minutes int NOT NULL DEFAULT 60 CHECK (lock_minutes BETWEEN 5 AND 1440),
  net_window_minutes int NOT NULL DEFAULT 15 CHECK (net_window_minutes BETWEEN 5 AND 120),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.console_settings (id, primary_admin)
VALUES (1, (SELECT ur.user_id FROM public.user_roles ur JOIN auth.users u ON u.id = ur.user_id WHERE ur.role = 'admin' ORDER BY u.created_at LIMIT 1))
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.console_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT 'Appareil',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','revoked')),
  created_ip inet, created_country text,
  last_ip inet, last_country text, last_seen_at timestamptz,
  net_ok_until timestamptz,
  approved_by uuid, approved_at timestamptz, revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS console_devices_user_idx ON public.console_devices (user_id, status);

CREATE TABLE IF NOT EXISTS public.console_ip_allowlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cidr cidr NOT NULL UNIQUE,
  label text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.console_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  failures int NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  locks int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.console_events (
  id bigserial PRIMARY KEY,
  user_id uuid,
  kind text NOT NULL,
  ip inet, country text,
  detail text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS console_events_at_idx ON public.console_events (at DESC);

-- Nothing here is readable or writable from the API: only the functions below touch these tables.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['console_settings','console_devices','console_ip_allowlist','console_attempts','console_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.console_events_id_seq FROM PUBLIC, anon, authenticated;

-- ---------- request helpers ----------
CREATE OR REPLACE FUNCTION public._req_headers()
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN
  RETURN NULLIF(current_setting('request.headers', true), '')::jsonb;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- client address as seen by Cloudflare in front of the API (not settable by the client)
CREATE OR REPLACE FUNCTION public._req_ip()
RETURNS inet LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE h jsonb := public._req_headers();
BEGIN
  IF h IS NULL THEN RETURN NULL; END IF;
  RETURN COALESCE(NULLIF(btrim(h->>'cf-connecting-ip'), ''), NULLIF(btrim(split_part(h->>'x-forwarded-for', ',', 1)), ''))::inet;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public._req_country()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT NULLIF(upper(left(public._req_headers()->>'cf-ipcountry', 2)), '')
$$;

CREATE OR REPLACE FUNCTION public._console_token_hash()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN t ~ '^[0-9a-f]{64}$' THEN encode(sha256(convert_to(t, 'UTF8')), 'hex') END
  FROM (SELECT public._req_headers()->>'x-miyashi-device' AS t) x
$$;

CREATE OR REPLACE FUNCTION public._console_roles(p_user uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(role::text ORDER BY role::text), '{}') FROM user_roles
  WHERE user_id = p_user AND role::text IN ('admin','support','moderator','finance')
$$;

-- is the current network allowed by the optional rules (IP list, countries)?
CREATE OR REPLACE FUNCTION public._console_net_allowed()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s console_settings; v_ip inet := public._req_ip(); v_cc text := public._req_country();
BEGIN
  SELECT * INTO s FROM console_settings WHERE id = 1;
  IF s.ip_allowlist_on AND (v_ip IS NULL OR NOT EXISTS (SELECT 1 FROM console_ip_allowlist a WHERE v_ip <<= a.cidr)) THEN RETURN false; END IF;
  IF s.countries IS NOT NULL AND cardinality(s.countries) > 0 AND (v_cc IS NULL OR NOT v_cc = ANY (s.countries)) THEN RETURN false; END IF;
  RETURN true;
END $$;

-- ---------- the gate ----------
CREATE OR REPLACE FUNCTION public._console_device_ok()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_hash text; d console_devices; s console_settings;
BEGIN
  IF uid IS NULL OR public._req_headers() IS NULL THEN RETURN true; END IF;  -- not an API call
  IF EXISTS (SELECT 1 FROM console_attempts a WHERE a.user_id = uid AND a.locked_until > now()) THEN RETURN false; END IF;
  v_hash := public._console_token_hash();
  IF v_hash IS NULL THEN RETURN false; END IF;
  SELECT * INTO d FROM console_devices WHERE token_hash = v_hash AND user_id = uid AND status = 'approved';
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO s FROM console_settings WHERE id = 1;
  -- with network rules on, the device must have checked in recently from an allowed network (console_status)
  IF (s.ip_allowlist_on OR COALESCE(cardinality(s.countries), 0) > 0) AND (d.net_ok_until IS NULL OR d.net_ok_until < now()) THEN RETURN false; END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    AND NOT (
      _role = 'admin'
      AND auth.uid() IS NOT NULL
      AND _user_id = auth.uid()
      AND COALESCE(auth.jwt()->>'aal', 'aal1') <> 'aal2'
    )
    AND NOT (
      _role::text IN ('admin','support','moderator','finance')
      AND auth.uid() IS NOT NULL
      AND _user_id = auth.uid()
      AND NOT public._console_device_ok()
    )
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
    AND COALESCE(auth.jwt()->>'aal', 'aal1') = 'aal2'
    AND EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'admin')
    AND public._console_device_ok()
$$;

CREATE OR REPLACE FUNCTION public.is_staff(p_team text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2' AND (
    EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'admin')
    OR EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role::text = p_team))
    AND public._console_device_ok()
$$;

CREATE OR REPLACE FUNCTION public.my_staff_teams()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public._console_device_ok() THEN public._console_roles(auth.uid()) ELSE '{}'::text[] END
$$;

-- ---------- failures and lock ----------
CREATE OR REPLACE FUNCTION public._console_event(p_user uuid, p_kind text, p_detail text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO console_events (user_id, kind, ip, country, detail) VALUES (p_user, p_kind, public._req_ip(), public._req_country(), left(p_detail, 300))
$$;

CREATE OR REPLACE FUNCTION public._console_fail(p_user uuid, p_kind text, p_detail text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s console_settings; a console_attempts; v_primary uuid;
BEGIN
  SELECT * INTO s FROM console_settings WHERE id = 1;
  PERFORM public._console_event(p_user, 'fail:' || p_kind, p_detail);
  INSERT INTO console_attempts AS x (user_id, failures, window_start) VALUES (p_user, 1, now())
  ON CONFLICT (user_id) DO UPDATE SET
    failures = CASE WHEN x.window_start < now() - interval '1 hour' THEN 1 ELSE x.failures + 1 END,
    window_start = CASE WHEN x.window_start < now() - interval '1 hour' THEN now() ELSE x.window_start END
  RETURNING * INTO a;
  IF a.failures >= s.max_attempts THEN
    UPDATE console_attempts SET locked_until = now() + make_interval(mins => s.lock_minutes), failures = 0, locks = locks + 1 WHERE user_id = p_user;
    PERFORM public._console_event(p_user, 'locked', s.max_attempts || ' échecs : console bloquée ' || s.lock_minutes || ' min');
    v_primary := s.primary_admin;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT DISTINCT u, 'system', 'Console d''administration bloquée',
      CASE WHEN u = p_user THEN 'Trop d''échecs : votre accès à la console est bloqué pendant ' || s.lock_minutes || ' minutes. Ce n''était pas vous ? Changez votre mot de passe.'
        ELSE 'Un compte de l''équipe a été bloqué après ' || s.max_attempts || ' échecs (' || p_kind || '). Vérifiez le journal de sécurité.' END,
      jsonb_build_object('link', '/admin?onglet=console')
    FROM unnest(ARRAY[p_user, v_primary]) u WHERE u IS NOT NULL;
    RETURN true;
  END IF;
  RETURN false;
END $$;

-- ---------- what the console page calls ----------
-- Status of this browser for the console; also the regular check-in that keeps the network window open.
CREATE OR REPLACE FUNCTION public.console_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_roles text[]; v_hash text; d console_devices; s console_settings; v_lock timestamptz;
  v_net boolean; v_rules boolean;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('console', false); END IF;
  v_roles := public._console_roles(uid);
  IF cardinality(v_roles) = 0 THEN RETURN jsonb_build_object('console', false); END IF;
  IF NOT public.hit_rate_limit('console_status:' || uid, 120, 600) THEN RAISE EXCEPTION 'Trop de requêtes, réessayez dans quelques minutes'; END IF;
  SELECT * INTO s FROM console_settings WHERE id = 1;
  SELECT locked_until INTO v_lock FROM console_attempts WHERE user_id = uid AND locked_until > now();
  v_hash := public._console_token_hash();
  IF v_hash IS NOT NULL THEN SELECT * INTO d FROM console_devices WHERE token_hash = v_hash AND user_id = uid; END IF;
  v_rules := s.ip_allowlist_on OR COALESCE(cardinality(s.countries), 0) > 0;
  v_net := public._console_net_allowed();
  IF v_lock IS NULL AND d.id IS NOT NULL THEN
    IF d.status = 'revoked' THEN
      PERFORM public._console_fail(uid, 'revoked_device', d.label);
    ELSIF d.status = 'approved' THEN
      IF v_net THEN
        UPDATE console_devices SET last_seen_at = now(), last_ip = public._req_ip(), last_country = public._req_country(),
          net_ok_until = CASE WHEN v_rules THEN now() + make_interval(mins => s.net_window_minutes) END WHERE id = d.id;
      ELSE
        UPDATE console_devices SET net_ok_until = NULL WHERE id = d.id;
        PERFORM public._console_fail(uid, 'network', host(public._req_ip()) || ' ' || COALESCE(public._req_country(), '?'));
      END IF;
    END IF;
    SELECT locked_until INTO v_lock FROM console_attempts WHERE user_id = uid AND locked_until > now();
  END IF;
  RETURN jsonb_build_object('console', true, 'teams', v_roles,
    'aal', COALESCE(auth.jwt()->>'aal', 'aal1'),
    'device', COALESCE(d.status, 'none'), 'device_label', d.label,
    'code', CASE WHEN v_hash IS NOT NULL THEN upper(left(v_hash, 6)) END,
    'locked_until', v_lock, 'network_ok', v_net, 'network_rules', v_rules,
    'is_primary', uid = s.primary_admin, 'has_primary', s.primary_admin IS NOT NULL);
END $$;

CREATE OR REPLACE FUNCTION public.console_register_device(p_label text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_hash text := public._console_token_hash(); s console_settings; v_status text := 'pending'; v_id uuid;
  v_label text := left(COALESCE(NULLIF(btrim(p_label), ''), 'Appareil'), 60);
BEGIN
  IF uid IS NULL OR cardinality(public._console_roles(uid)) = 0 THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF COALESCE(auth.jwt()->>'aal', 'aal1') <> 'aal2' THEN RAISE EXCEPTION 'Entrez d''abord votre code de double authentification'; END IF;
  IF EXISTS (SELECT 1 FROM console_attempts WHERE user_id = uid AND locked_until > now()) THEN RAISE EXCEPTION 'Console bloquée après trop d''échecs : réessayez plus tard'; END IF;
  IF v_hash IS NULL THEN RAISE EXCEPTION 'Appareil non reconnu : rechargez la page'; END IF;
  IF EXISTS (SELECT 1 FROM console_devices WHERE token_hash = v_hash) THEN RAISE EXCEPTION 'Cet appareil est déjà enregistré'; END IF;
  IF NOT public._console_net_allowed() THEN
    -- returned, not raised: an error would roll back the recorded failure
    PERFORM public._console_fail(uid, 'network', 'enregistrement depuis ' || host(public._req_ip()));
    RETURN jsonb_build_object('success', false, 'error', 'Réseau non autorisé pour la console');
  END IF;
  IF (SELECT count(*) FROM console_devices WHERE user_id = uid AND status = 'pending') >= 3 THEN
    PERFORM public._console_fail(uid, 'too_many_devices', v_label);
    RETURN jsonb_build_object('success', false, 'error', 'Trop d''appareils en attente : demandez à l''administrateur principal de les traiter');
  END IF;
  SELECT * INTO s FROM console_settings WHERE id = 1;
  -- the primary admin's very first device opens the system; every other device waits for the primary admin
  IF uid = s.primary_admin AND NOT EXISTS (SELECT 1 FROM console_devices WHERE user_id = uid AND status = 'approved') THEN v_status := 'approved'; END IF;
  INSERT INTO console_devices (user_id, token_hash, label, status, created_ip, created_country, last_ip, last_country, last_seen_at, approved_by, approved_at)
  VALUES (uid, v_hash, v_label, v_status, public._req_ip(), public._req_country(), public._req_ip(), public._req_country(), now(),
    CASE WHEN v_status = 'approved' THEN uid END, CASE WHEN v_status = 'approved' THEN now() END)
  RETURNING id INTO v_id;
  PERFORM public._console_event(uid, CASE WHEN v_status = 'approved' THEN 'device_bootstrap' ELSE 'device_pending' END, v_label);
  IF v_status = 'pending' AND s.primary_admin IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.primary_admin, 'system', 'Nouvel appareil pour la console',
      public.first_name_of(uid) || ' demande l''accès depuis « ' || v_label || ' » (code ' || upper(left(v_hash, 6)) || '). Validez-le seulement si vous le reconnaissez.',
      jsonb_build_object('link', '/admin?onglet=console'));
  END IF;
  RETURN jsonb_build_object('success', true, 'status', v_status, 'code', upper(left(v_hash, 6)));
END $$;

-- the console page reports a wrong 2FA code typed on the console
CREATE OR REPLACE FUNCTION public.console_fail(p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_locked boolean;
BEGIN
  IF uid IS NULL OR cardinality(public._console_roles(uid)) = 0 THEN RETURN jsonb_build_object('success', false); END IF;
  IF NOT public.hit_rate_limit('console_fail:' || uid, 30, 3600) THEN RETURN jsonb_build_object('success', false); END IF;
  v_locked := public._console_fail(uid, CASE WHEN p_kind IN ('mfa') THEN p_kind ELSE 'other' END);
  RETURN jsonb_build_object('success', true, 'locked', v_locked,
    'left', (SELECT s.max_attempts - COALESCE((SELECT a.failures FROM console_attempts a WHERE a.user_id = uid), 0) FROM console_settings s WHERE s.id = 1));
END $$;

-- ---------- primary admin tools ----------
CREATE OR REPLACE FUNCTION public._console_primary_guard()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() OR auth.uid() IS DISTINCT FROM (SELECT primary_admin FROM console_settings WHERE id = 1) THEN
    RAISE EXCEPTION 'Réservé à l''administrateur principal';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.console_admin_overview()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s console_settings; v_hash text := public._console_token_hash();
BEGIN
  PERFORM public._console_primary_guard();
  SELECT * INTO s FROM console_settings WHERE id = 1;
  RETURN jsonb_build_object(
    'settings', jsonb_build_object('ip_allowlist_on', s.ip_allowlist_on, 'countries', COALESCE(to_jsonb(s.countries), '[]'::jsonb),
      'max_attempts', s.max_attempts, 'lock_minutes', s.lock_minutes),
    'my_ip', host(public._req_ip()), 'my_country', public._req_country(),
    'devices', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'user', public.first_name_of(d.user_id), 'teams', public._console_roles(d.user_id),
        'label', d.label, 'status', d.status, 'code', upper(left(d.token_hash, 6)), 'created_at', d.created_at, 'created_ip', host(d.created_ip),
        'created_country', d.created_country, 'last_seen_at', d.last_seen_at, 'last_ip', host(d.last_ip), 'last_country', d.last_country,
        'current', d.token_hash = v_hash) ORDER BY (d.status = 'pending') DESC, d.created_at DESC), '[]') FROM console_devices d),
    'allowlist', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'cidr', a.cidr::text, 'label', a.label, 'created_at', a.created_at) ORDER BY a.created_at), '[]') FROM console_ip_allowlist a),
    'locks', (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'user', public.first_name_of(a.user_id), 'locked_until', a.locked_until)), '[]')
      FROM console_attempts a WHERE a.locked_until > now()),
    'events', (SELECT COALESCE(jsonb_agg(jsonb_build_object('at', e.at, 'user', public.first_name_of(e.user_id), 'kind', e.kind, 'ip', host(e.ip), 'country', e.country, 'detail', e.detail) ORDER BY e.at DESC), '[]')
      FROM (SELECT * FROM console_events ORDER BY at DESC LIMIT 100) e));
END $$;

CREATE OR REPLACE FUNCTION public.console_decide_device(p_device uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d console_devices;
BEGIN
  PERFORM public._console_primary_guard();
  SELECT * INTO d FROM console_devices WHERE id = p_device FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appareil introuvable'; END IF;
  IF p_action = 'approve' THEN
    IF d.status <> 'pending' THEN RAISE EXCEPTION 'Cet appareil n''est pas en attente'; END IF;
    UPDATE console_devices SET status = 'approved', approved_by = auth.uid(), approved_at = now() WHERE id = d.id;
    PERFORM public._console_event(d.user_id, 'device_approved', d.label);
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.user_id, 'system', 'Appareil validé',
      '« ' || d.label || ' » peut maintenant ouvrir la console d''administration.', jsonb_build_object('link', '/admin'));
  ELSIF p_action IN ('revoke', 'reject') THEN
    IF d.token_hash = public._console_token_hash() THEN RAISE EXCEPTION 'Vous ne pouvez pas retirer l''appareil que vous utilisez'; END IF;
    UPDATE console_devices SET status = 'revoked', revoked_at = now(), net_ok_until = NULL WHERE id = d.id;
    PERFORM public._console_event(d.user_id, CASE WHEN d.status = 'pending' THEN 'device_rejected' ELSE 'device_revoked' END, d.label);
  ELSE
    RAISE EXCEPTION 'Action inconnue';
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.console_set_network(p_ip_allowlist_on boolean, p_countries text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ip inet := public._req_ip(); v_cc text := public._req_country(); v_list text[];
BEGIN
  PERFORM public._console_primary_guard();
  SELECT array_agg(DISTINCT upper(btrim(c))) INTO v_list FROM unnest(COALESCE(p_countries, '{}')) c WHERE btrim(c) ~* '^[a-z]{2}$';
  -- never lock yourself out: the current network must pass the new rules
  IF p_ip_allowlist_on AND (v_ip IS NULL OR NOT EXISTS (SELECT 1 FROM console_ip_allowlist a WHERE v_ip <<= a.cidr)) THEN
    RAISE EXCEPTION 'Ajoutez d''abord votre adresse actuelle (%) à la liste', COALESCE(host(v_ip), '?');
  END IF;
  IF COALESCE(cardinality(v_list), 0) > 0 AND (v_cc IS NULL OR NOT v_cc = ANY (v_list)) THEN
    RAISE EXCEPTION 'Votre pays actuel (%) doit faire partie de la liste', COALESCE(v_cc, '?');
  END IF;
  UPDATE console_settings SET ip_allowlist_on = p_ip_allowlist_on, countries = NULLIF(v_list, '{}'), updated_at = now() WHERE id = 1;
  -- open the window for the device in use right away
  UPDATE console_devices SET net_ok_until = now() + make_interval(mins => (SELECT net_window_minutes FROM console_settings WHERE id = 1))
  WHERE token_hash = public._console_token_hash() AND status = 'approved';
  PERFORM public._console_event(auth.uid(), 'network_rules', 'IP : ' || CASE WHEN p_ip_allowlist_on THEN 'liste' ELSE 'toutes' END || ' · pays : ' || COALESCE(array_to_string(NULLIF(v_list, '{}'), ','), 'tous'));
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.console_allow_ip(p_cidr text, p_label text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v cidr;
BEGIN
  PERFORM public._console_primary_guard();
  BEGIN v := btrim(COALESCE(p_cidr, ''))::cidr; EXCEPTION WHEN others THEN RAISE EXCEPTION 'Adresse invalide (ex. 41.207.10.5 ou 41.207.10.0/24)'; END;
  IF (family(v) = 4 AND masklen(v) < 16) OR (family(v) = 6 AND masklen(v) < 32) THEN RAISE EXCEPTION 'Plage trop large'; END IF;
  INSERT INTO console_ip_allowlist (cidr, label, created_by) VALUES (v, left(NULLIF(btrim(p_label), ''), 60), auth.uid()) ON CONFLICT (cidr) DO UPDATE SET label = EXCLUDED.label;
  PERFORM public._console_event(auth.uid(), 'ip_allowed', v::text);
  RETURN jsonb_build_object('success', true, 'cidr', v::text);
END $$;

CREATE OR REPLACE FUNCTION public.console_remove_ip(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a console_ip_allowlist; v_ip inet := public._req_ip();
BEGIN
  PERFORM public._console_primary_guard();
  SELECT * INTO a FROM console_ip_allowlist WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Adresse introuvable'; END IF;
  IF (SELECT ip_allowlist_on FROM console_settings WHERE id = 1) AND v_ip <<= a.cidr
     AND NOT EXISTS (SELECT 1 FROM console_ip_allowlist b WHERE b.id <> a.id AND v_ip <<= b.cidr) THEN
    RAISE EXCEPTION 'C''est votre adresse actuelle : la retirer vous bloquerait';
  END IF;
  DELETE FROM console_ip_allowlist WHERE id = p_id;
  PERFORM public._console_event(auth.uid(), 'ip_removed', a.cidr::text);
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.console_unlock(p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._console_primary_guard();
  UPDATE console_attempts SET locked_until = NULL, failures = 0 WHERE user_id = p_user;
  PERFORM public._console_event(p_user, 'unlocked', 'par l''administrateur principal');
  RETURN jsonb_build_object('success', true);
END $$;

-- Recovery, from the Supabase SQL editor only (never through the API): the primary admin lost every device.
-- Their devices are withdrawn, locks and network rules are lifted; the next device they register is approved.
CREATE OR REPLACE FUNCTION public.console_recover_primary()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p uuid := (SELECT primary_admin FROM console_settings WHERE id = 1);
BEGIN
  IF public._req_headers() IS NOT NULL THEN RAISE EXCEPTION 'À lancer depuis l''éditeur SQL de Supabase uniquement'; END IF;
  UPDATE console_devices SET status = 'revoked', revoked_at = now(), net_ok_until = NULL WHERE user_id = p AND status <> 'revoked';
  UPDATE console_attempts SET locked_until = NULL, failures = 0 WHERE user_id = p;
  UPDATE console_settings SET ip_allowlist_on = false, countries = NULL, updated_at = now() WHERE id = 1;
  INSERT INTO console_events (user_id, kind, detail) VALUES (p, 'recovery', 'Récupération depuis l''éditeur SQL');
  RETURN 'OK : ouvrez la console depuis votre nouvel appareil, il sera validé automatiquement.';
END $$;

-- ---------- rights ----------
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public._req_headers()','public._req_ip()','public._req_country()','public._console_token_hash()',
    'public._console_roles(uuid)','public._console_net_allowed()','public._console_event(uuid, text, text)','public._console_fail(uuid, text, text)',
    'public._console_primary_guard()','public.console_recover_primary()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  -- the gate is called from RLS policies and from has_role/is_admin/is_staff, which run for signed-in users
  REVOKE ALL ON FUNCTION public._console_device_ok() FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public._console_device_ok() TO authenticated;
  FOREACH f IN ARRAY ARRAY['public.console_status()','public.console_register_device(text)','public.console_fail(text)',
    'public.console_admin_overview()','public.console_decide_device(uuid, text)','public.console_set_network(boolean, text[])',
    'public.console_allow_ip(text, text)','public.console_remove_ip(uuid)','public.console_unlock(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;
