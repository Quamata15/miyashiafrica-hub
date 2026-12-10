-- ============================================================================
-- Lot 16 · sécurité (1-15)
-- ============================================================================

INSERT INTO platform_settings (key, value, description) VALUES
  ('security_new_device_hours', '24', 'Durée pendant laquelle un appareil est considéré comme nouveau (h)'),
  ('security_new_device_cap', '25000', 'Sorties d''argent max. sur 24 h depuis un nouvel appareil (F)'),
  ('security_large_withdraw', '300000', 'Retrait à partir duquel un délai de 24 h annulable s''applique (F)'),
  ('security_large_withdraw_delay_hours', '24', 'Délai avant paiement d''un gros retrait (h)'),
  ('anomaly_min_amount', '100000', 'Sorties en 1 h à partir desquelles on cherche une anomalie (F)'),
  ('anomaly_factor', '10', 'Gel si les sorties d''1 h dépassent N fois la moyenne quotidienne'),
  ('anomaly_max_payees', '10', 'Gel si l''argent part vers N destinataires différents en 1 h'),
  ('sms_quota_number_day', '10', 'Codes SMS max. par numéro et par 24 h'),
  ('sms_quota_prefix_hour', '120', 'Codes SMS max. par indicatif pays et par heure')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 1 & 12 · appareils et sessions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._device_hash(p_ua text, p_ip inet)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT md5(public._ua_label(p_ua) || '|' || COALESCE(CASE WHEN family(p_ip) = 4
    THEN split_part(host(p_ip), '.', 1) || '.' || split_part(host(p_ip), '.', 2) ELSE left(host(p_ip), 9) END, ''))
$$;

-- true when the current session runs on a device first seen less than N hours ago,
-- while the account already had an older device (a brand-new account is covered by other rules)
CREATE OR REPLACE FUNCTION public._current_device_is_new(p_user uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; v_hash text; v_first timestamptz; v_limit timestamptz;
BEGIN
  IF COALESCE(auth.jwt() ->> 'session_id', '') !~ '^[0-9a-f-]{36}$' THEN RETURN false; END IF;
  SELECT user_agent, ip INTO s FROM auth.sessions WHERE id = (auth.jwt() ->> 'session_id')::uuid AND user_id = p_user;
  IF NOT FOUND THEN RETURN false; END IF;
  v_limit := now() - make_interval(hours => public._sec_num('security_new_device_hours', 24)::int);
  v_hash := public._device_hash(s.user_agent, s.ip);
  SELECT first_seen INTO v_first FROM known_devices WHERE user_id = p_user AND device_hash = v_hash;
  IF v_first IS NOT NULL AND v_first < v_limit THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM known_devices WHERE user_id = p_user AND device_hash <> v_hash AND first_seen < v_limit);
END $$;

ALTER TABLE public.session_scan ADD COLUMN IF NOT EXISTS user_id uuid, ADD COLUMN IF NOT EXISTS ua_label text, ADD COLUMN IF NOT EXISTS ip_head text;

-- 12 · a session whose browser suddenly changes is signed out (stolen token);
-- a session that jumps to a far network is reported to its owner.
CREATE OR REPLACE FUNCTION public.scan_session_changes()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; v_label text; v_head text; n int := 0;
BEGIN
  FOR s IN
    SELECT se.id, se.user_id, se.user_agent, se.ip, sc.ua_label, sc.ip_head
    FROM auth.sessions se JOIN session_scan sc ON sc.session_id = se.id
    WHERE COALESCE(se.refreshed_at, se.updated_at, se.created_at) > now() - interval '30 minutes'
  LOOP
    v_label := public._ua_label(s.user_agent);
    v_head := CASE WHEN family(s.ip) = 4 THEN split_part(host(s.ip), '.', 1) ELSE left(host(s.ip), 4) END;
    IF s.ua_label IS NULL THEN
      UPDATE session_scan SET user_id = s.user_id, ua_label = v_label, ip_head = v_head WHERE session_id = s.id;
    ELSIF s.ua_label <> v_label THEN
      DELETE FROM auth.sessions WHERE id = s.id;
      INSERT INTO security_events (user_id, kind, detail) VALUES (s.user_id, 'session_hijack_blocked',
        jsonb_build_object('session', s.id, 'before', s.ua_label, 'after', v_label));
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.user_id, 'security', 'Connexion suspecte bloquée',
        'Une de vos sessions a changé d''appareil (' || v_label || ') : nous l''avons fermée. Changez votre mot de passe si ce n''était pas vous.',
        jsonb_build_object('link', '/securite', 'kind', 'session_hijack'));
      n := n + 1;
    ELSIF s.ip_head IS DISTINCT FROM v_head THEN
      UPDATE session_scan SET ip_head = v_head WHERE session_id = s.id;
      INSERT INTO security_events (user_id, kind, detail) VALUES (s.user_id, 'session_network_changed',
        jsonb_build_object('session', s.id, 'device', v_label));
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.user_id, 'security', 'Votre session a changé de réseau',
        v_label || ' utilise maintenant un réseau très différent. Si ce n''est pas vous, ouvrez « Sécurité du compte » et cliquez « Ce n''est pas moi ».',
        jsonb_build_object('link', '/securite', 'kind', 'session_network'));
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

-- 2 · empreinte d'appareil côté navigateur (hachée deux fois : aucune donnée brute stockée)
CREATE TABLE IF NOT EXISTS public.device_fingerprints (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fp_hash text NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fp_hash)
);
CREATE INDEX IF NOT EXISTS device_fingerprints_fp_idx ON public.device_fingerprints (fp_hash);
ALTER TABLE public.device_fingerprints ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.register_device_fp(p_fp text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR p_fp IS NULL OR p_fp !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  IF NOT public.hit_rate_limit('fp:' || uid, 20, 3600) THEN RETURN; END IF;
  INSERT INTO device_fingerprints (user_id, fp_hash) VALUES (uid, md5('miyashi-fp|' || p_fp))
  ON CONFLICT (user_id, fp_hash) DO UPDATE SET last_seen = now();
END $$;

CREATE OR REPLACE FUNCTION public.admin_linked_accounts(p_days int DEFAULT 90)
RETURNS TABLE(fp_hash text, accounts int, users jsonb, last_seen timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff('support') AND NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT f.fp_hash, count(DISTINCT f.user_id)::int,
    jsonb_agg(DISTINCT jsonb_build_object('user_id', f.user_id, 'name', p.full_name)),
    max(f.last_seen)
  FROM device_fingerprints f
  JOIN auth.users u ON u.id = f.user_id AND NOT COALESCE(u.is_anonymous, false)
  LEFT JOIN profiles p ON p.user_id = f.user_id
  WHERE f.last_seen > now() - make_interval(days => GREATEST(1, LEAST(p_days, 365)))
  GROUP BY f.fp_hash HAVING count(DISTINCT f.user_id) > 1
  ORDER BY 2 DESC, 4 DESC LIMIT 200;
END $$;

-- ---------------------------------------------------------------------------
-- 8 · gel préventif du portefeuille · 13 · mode coffre
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallet_freezes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  frozen_at timestamptz NOT NULL DEFAULT now(),
  frozen_by uuid,
  lifted_at timestamptz,
  lifted_by uuid,
  note text
);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_freezes_active_key ON public.wallet_freezes (user_id) WHERE lifted_at IS NULL;
ALTER TABLE public.wallet_freezes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own freezes" ON public.wallet_freezes;
CREATE POLICY "own freezes" ON public.wallet_freezes FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.wallet_vault (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wallet_vault ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own vault" ON public.wallet_vault;
CREATE POLICY "own vault" ON public.wallet_vault FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public._notify_staff(p_title text, p_message text, p_link text DEFAULT '/admin')
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT DISTINCT r.user_id, 'security', p_title, p_message, jsonb_build_object('link', p_link)
  FROM user_roles r WHERE r.role = 'admin'
$$;

-- Every money exit (withdrawal, QR payment, wallet purchase) goes through this guard.
CREATE OR REPLACE FUNCTION public._money_out_guard(p_user uuid, p_amount numeric, p_kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_used numeric; v_cap numeric;
BEGIN
  IF EXISTS (SELECT 1 FROM wallet_freezes WHERE user_id = p_user AND lifted_at IS NULL) THEN
    RAISE EXCEPTION 'SEC_FROZEN|Portefeuille gelé par précaution après une activité inhabituelle. Écrivez au support depuis l''app pour le débloquer';
  END IF;
  IF p_kind IN ('withdrawal', 'qr') AND EXISTS (SELECT 1 FROM wallet_vault WHERE user_id = p_user AND enabled) THEN
    RAISE EXCEPTION 'SEC_VAULT|Mode coffre activé : retraits et paiements QR bloqués. Désactivez-le avec votre double authentification';
  END IF;
  IF public._current_device_is_new(p_user) THEN
    v_cap := public._sec_num('security_new_device_cap', 25000);
    SELECT COALESCE(sum(-amount), 0) INTO v_used FROM wallet_transactions
    WHERE user_id = p_user AND amount < 0 AND status <> 'failed' AND type IN ('withdrawal', 'qr_payment', 'purchase')
      AND created_at > now() - interval '24 hours';
    IF v_used + p_amount > v_cap THEN
      RAISE EXCEPTION 'SEC_NEW_DEVICE|Nouvel appareil : % F de sorties maximum pendant les % premières heures', v_cap, public._sec_num('security_new_device_hours', 24)::int;
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.scan_wallet_anomalies()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v_avg numeric; n int := 0; v_reason text;
BEGIN
  FOR r IN
    SELECT t.user_id, sum(-t.amount) AS out_1h,
           count(DISTINCT COALESCE(t.metadata ->> 'merchant', t.metadata ->> 'payout_method_id', t.reference_id::text)) AS payees
    FROM wallet_transactions t
    WHERE t.amount < 0 AND t.status <> 'failed' AND t.type IN ('withdrawal', 'qr_payment')
      AND t.created_at > now() - interval '1 hour'
    GROUP BY t.user_id
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM wallet_freezes f WHERE f.user_id = r.user_id
                          AND (f.lifted_at IS NULL OR f.lifted_at > now() - interval '24 hours'));
    SELECT COALESCE(sum(-amount), 0) / 30 INTO v_avg FROM wallet_transactions
    WHERE user_id = r.user_id AND amount < 0 AND status <> 'failed' AND type IN ('withdrawal', 'qr_payment')
      AND created_at BETWEEN now() - interval '31 days' AND now() - interval '1 hour';
    v_reason := CASE
      WHEN r.payees >= public._sec_num('anomaly_max_payees', 10) THEN 'Argent envoyé à ' || r.payees || ' destinataires en 1 h'
      WHEN r.out_1h >= public._sec_num('anomaly_min_amount', 100000) AND r.out_1h > GREATEST(v_avg, 1) * public._sec_num('anomaly_factor', 10)
        THEN to_char(r.out_1h, 'FM999G999G999') || ' F sortis en 1 h (habituellement ' || to_char(round(v_avg), 'FM999G999G999') || ' F par jour)'
    END;
    CONTINUE WHEN v_reason IS NULL;
    INSERT INTO wallet_freezes (user_id, reason, detail) VALUES (r.user_id, v_reason,
      jsonb_build_object('out_1h', r.out_1h, 'payees', r.payees, 'daily_avg', round(v_avg)))
    ON CONFLICT DO NOTHING;
    INSERT INTO security_events (user_id, kind, detail) VALUES (r.user_id, 'wallet_frozen', jsonb_build_object('reason', v_reason));
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.user_id, 'security', 'Portefeuille gelé par précaution',
      v_reason || '. Si c''est bien vous, écrivez au support : nous débloquons après vérification. Sinon, changez votre mot de passe.',
      jsonb_build_object('link', '/securite', 'kind', 'wallet_frozen'));
    PERFORM public._notify_staff('Portefeuille gelé automatiquement', v_reason, '/admin');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.admin_wallet_freezes(p_active boolean DEFAULT true)
RETURNS TABLE(id uuid, user_id uuid, full_name text, reason text, detail jsonb, frozen_at timestamptz, lifted_at timestamptz, note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  RETURN QUERY SELECT f.id, f.user_id, p.full_name, f.reason, f.detail, f.frozen_at, f.lifted_at, f.note
  FROM wallet_freezes f LEFT JOIN profiles p ON p.user_id = f.user_id
  WHERE NOT p_active OR f.lifted_at IS NULL ORDER BY f.frozen_at DESC LIMIT 300;
END $$;

CREATE OR REPLACE FUNCTION public.admin_wallet_freeze(p_user uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  IF COALESCE(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez la raison'; END IF;
  INSERT INTO wallet_freezes (user_id, reason, frozen_by) VALUES (p_user, left(p_reason, 300), auth.uid()) ON CONFLICT DO NOTHING;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_user, 'security', 'Portefeuille gelé',
    'Votre portefeuille est gelé le temps d''une vérification. Écrivez au support depuis l''app.', jsonb_build_object('link', '/securite'));
  PERFORM public._admin_log('wallet_freeze', 'wallet_freezes', p_user::text, jsonb_build_object('reason', left(p_reason, 300)));
END $$;

CREATE OR REPLACE FUNCTION public.admin_wallet_unfreeze(p_user uuid, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  UPDATE wallet_freezes SET lifted_at = now(), lifted_by = auth.uid(), note = left(p_note, 300) WHERE user_id = p_user AND lifted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun gel en cours'; END IF;
  INSERT INTO security_events (user_id, kind, detail) VALUES (p_user, 'wallet_unfrozen', jsonb_build_object('note', left(p_note, 300)));
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_user, 'security', 'Portefeuille débloqué',
    'Vérification terminée : vous pouvez de nouveau utiliser votre portefeuille.', jsonb_build_object('link', '/wallet'));
  PERFORM public._admin_log('wallet_unfreeze', 'wallet_freezes', p_user::text, jsonb_build_object('note', left(p_note, 300)));
END $$;

CREATE OR REPLACE FUNCTION public.set_wallet_vault(p_on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = uid AND status = 'verified') THEN
    RAISE EXCEPTION 'SEC_MFA_REQUIRED|Activez d''abord la double authentification : elle sert à désactiver le mode coffre';
  END IF;
  IF NOT p_on AND COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN
    RAISE EXCEPTION 'SEC_REAUTH|Entrez votre code de double authentification pour désactiver le mode coffre';
  END IF;
  INSERT INTO wallet_vault (user_id, enabled, changed_at) VALUES (uid, p_on, now())
  ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, changed_at = now();
  INSERT INTO security_events (user_id, kind, detail) VALUES (uid, CASE WHEN p_on THEN 'vault_on' ELSE 'vault_off' END, '{}'::jsonb);
  RETURN jsonb_build_object('vault', p_on);
END $$;

-- ---------------------------------------------------------------------------
-- 9 · gros retraits : délai de 24 h, annulable par le titulaire
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_my_withdrawal(p_tx uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); t wallet_transactions;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO t FROM wallet_transactions WHERE id = p_tx AND user_id = uid AND type = 'withdrawal' FOR UPDATE;
  IF NOT FOUND OR t.status <> 'pending' THEN RAISE EXCEPTION 'Retrait introuvable ou déjà envoyé'; END IF;
  UPDATE wallet_transactions SET status = 'failed', metadata = metadata || jsonb_build_object('cancelled_by_owner', now()) WHERE id = p_tx;
  UPDATE wallets SET balance = balance - t.amount, total_withdrawn = GREATEST(total_withdrawn + t.amount, 0), updated_at = now() WHERE user_id = uid;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (uid, 'withdrawal_reversal', -t.amount, 'Retrait annulé par vous', t.id, 'completed');
  INSERT INTO security_events (user_id, kind, detail) VALUES (uid, 'withdrawal_cancelled', jsonb_build_object('tx', p_tx, 'amount', -t.amount));
END $$;

CREATE OR REPLACE FUNCTION public.my_pending_withdrawals()
RETURNS TABLE(id uuid, amount numeric, phone_masked text, created_at timestamptz, release_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, -t.amount, t.metadata ->> 'phone_masked', t.created_at, (t.metadata ->> 'release_at')::timestamptz
  FROM wallet_transactions t WHERE t.user_id = auth.uid() AND t.type = 'withdrawal' AND t.status = 'pending'
  ORDER BY t.created_at DESC LIMIT 20
$$;

-- ---------------------------------------------------------------------------
-- 4 · anti-rejeu des webhooks de paiement
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.webhook_receipts (
  provider text NOT NULL,
  sig_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, sig_hash)
);
ALTER TABLE public.webhook_receipts ENABLE ROW LEVEL SECURITY;

-- true the first time a signed delivery is seen; false for a replay
CREATE OR REPLACE FUNCTION public.webhook_first_seen(p_provider text, p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM webhook_receipts WHERE received_at < now() - interval '7 days';
  INSERT INTO webhook_receipts (provider, sig_hash) VALUES (left(p_provider, 30), left(p_hash, 128));
  RETURN true;
EXCEPTION WHEN unique_violation THEN
  RETURN false;
END $$;

-- ---------------------------------------------------------------------------
-- 5 · rotation des secrets (noms seulement, jamais les valeurs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.secret_rotation (
  name text PRIMARY KEY,
  location text NOT NULL,
  last_rotated date NOT NULL DEFAULT current_date,
  max_age_days int NOT NULL DEFAULT 90 CHECK (max_age_days BETWEEN 7 AND 730),
  notes text
);
ALTER TABLE public.secret_rotation ENABLE ROW LEVEL SECURITY;
INSERT INTO secret_rotation (name, location, notes) VALUES
  ('SUPABASE_SERVICE_ROLE_KEY', 'Supabase › Project Settings › API', 'Régénérer la clé, puis la mettre à jour dans les fonctions'),
  ('JWT signing key', 'Supabase › Project Settings › JWT Keys', 'Rotation des clés de signature'),
  ('CRON_SECRET', 'Supabase › Vault', 'Secret des tâches planifiées'),
  ('SEND_SMS_HOOK secret', 'Supabase › Auth › Hooks', 'Secret du hook SMS'),
  ('FEDAPAY_SECRET_KEY', 'Supabase › Edge Functions › Secrets', 'Clé FedaPay (quand elle sera configurée)'),
  ('FEDAPAY_WEBHOOK_SECRET', 'Supabase › Edge Functions › Secrets', 'Secret de signature des webhooks FedaPay'),
  ('VERCEL token', 'Vercel › Account Settings › Tokens', 'Jeton de déploiement'),
  ('Mot de passe base de données', 'Supabase › Project Settings › Database', 'Mot de passe Postgres')
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_secret_rotation()
RETURNS TABLE(name text, location text, last_rotated date, max_age_days int, age_days int, overdue boolean, notes text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY SELECT s.name, s.location, s.last_rotated, s.max_age_days, (current_date - s.last_rotated)::int,
    (current_date - s.last_rotated) > s.max_age_days, s.notes FROM secret_rotation s ORDER BY 6 DESC, 5 DESC;
END $$;

CREATE OR REPLACE FUNCTION public.admin_mark_secret_rotated(p_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  UPDATE secret_rotation SET last_rotated = current_date WHERE name = p_name;
  IF NOT FOUND THEN RAISE EXCEPTION 'Secret inconnu'; END IF;
  PERFORM public._admin_log('secret_rotated', 'secret_rotation', p_name, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.watch_secret_rotation()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_list text; n int;
BEGIN
  SELECT string_agg(name, ', ' ORDER BY name), count(*) INTO v_list, n FROM secret_rotation WHERE current_date - last_rotated > max_age_days;
  IF n > 0 THEN PERFORM public._notify_staff('Secrets à renouveler', n || ' secret(s) ont plus de 90 jours : ' || v_list, '/admin'); END IF;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- 6 · test mensuel de restauration (contrôle de la dernière sauvegarde)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.backup_drills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at timestamptz NOT NULL DEFAULT now(),
  backup_id uuid,
  ok boolean NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.backup_drills ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.backup_restore_drill()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b backup_runs; v_issues jsonb := '[]'::jsonb; t text; v_now bigint; v_then bigint; v_ok boolean;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO b FROM backup_runs WHERE finished_at IS NOT NULL AND error IS NULL ORDER BY started_at DESC LIMIT 1;
  IF NOT FOUND THEN
    v_issues := v_issues || jsonb_build_array('Aucune sauvegarde réussie');
  ELSE
    IF b.started_at < now() - interval '3 days' THEN v_issues := v_issues || jsonb_build_array('Dernière sauvegarde trop ancienne'); END IF;
    IF NOT COALESCE(b.verified, false) THEN v_issues := v_issues || jsonb_build_array('Relecture de la sauvegarde non vérifiée'); END IF;
    IF NOT COALESCE((b.row_counts ->> '_encrypted')::boolean, false) THEN v_issues := v_issues || jsonb_build_array('Sauvegarde non chiffrée'); END IF;
    -- a restore must give back at least the rows that existed at backup time, minus normal deletions
    FOREACH t IN ARRAY ARRAY['profiles', 'orders', 'wallets', 'wallet_transactions', 'products'] LOOP
      v_then := COALESCE((b.row_counts ->> t)::bigint, 0);
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO v_now;
      IF v_then = 0 AND v_now > 0 THEN v_issues := v_issues || jsonb_build_array(t || ' : absente de la sauvegarde');
      ELSIF v_now < v_then * 0.9 THEN v_issues := v_issues || jsonb_build_array(t || ' : ' || v_now || ' lignes aujourd''hui contre ' || v_then || ' sauvegardées');
      END IF;
    END LOOP;
  END IF;
  v_ok := jsonb_array_length(v_issues) = 0;
  INSERT INTO backup_drills (backup_id, ok, detail) VALUES (b.id, v_ok, jsonb_build_object('issues', v_issues, 'path', b.path));
  IF NOT v_ok THEN PERFORM public._notify_staff('Test de restauration à revoir', (SELECT string_agg(x, ' · ') FROM jsonb_array_elements_text(v_issues) x), '/admin'); END IF;
  RETURN jsonb_build_object('ok', v_ok, 'issues', v_issues, 'backup', b.path);
END $$;

-- key used by the backup function to encrypt exports (AES-GCM); generated here, kept in Vault
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'backup_encryption_key') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'backup_encryption_key', 'Clé AES-256 des sauvegardes MIYASHI');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public._backup_key()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'backup_encryption_key' LIMIT 1
$$;

-- ---------------------------------------------------------------------------
-- 7 · journal d'activité visible par chaque utilisateur
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_activity_log(p_limit int DEFAULT 100)
RETURNS TABLE(at timestamptz, category text, label text, detail jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM (
    SELECT e.created_at, 'security'::text, e.kind, e.detail - 'session' FROM security_events e WHERE e.user_id = auth.uid()
    UNION ALL
    SELECT s.created_at, 'login', public._ua_label(s.user_agent), jsonb_build_object('active', true) FROM auth.sessions s WHERE s.user_id = auth.uid()
    UNION ALL
    SELECT t.created_at, 'money', t.type, jsonb_build_object('amount', t.amount, 'status', t.status, 'description', t.description)
      FROM wallet_transactions t WHERE t.user_id = auth.uid() AND t.created_at > now() - interval '90 days'
    UNION ALL
    SELECT a.created_at, 'staff', a.action, jsonb_build_object('table', a.target_table)
      FROM admin_audit_log a WHERE a.target_id = auth.uid()::text
         OR (a.after ->> 'user')::text = auth.uid()::text
  ) x ORDER BY 1 DESC LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 300))
$$;

-- 14 · programme de divulgation : déjà en place (vulnerability_reports, report_vulnerability, /securite/signaler)

-- ---------------------------------------------------------------------------
-- 15 · registre des traitements de données personnelles (public, lecture seule)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.processing_register (
  id text PRIMARY KEY,
  sort int NOT NULL DEFAULT 0,
  activity text NOT NULL,
  purpose text NOT NULL,
  legal_basis text NOT NULL,
  data_categories text NOT NULL,
  data_subjects text NOT NULL,
  recipients text NOT NULL,
  retention text NOT NULL,
  transfers text NOT NULL DEFAULT 'Hébergement Supabase (UE) et Vercel ; aucune revente',
  security text NOT NULL DEFAULT 'Chiffrement en transit, règles d''accès par ligne, journal d''audit',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.processing_register ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read register" ON public.processing_register;
CREATE POLICY "public read register" ON public.processing_register FOR SELECT TO anon, authenticated USING (true);
INSERT INTO processing_register (id, sort, activity, purpose, legal_basis, data_categories, data_subjects, recipients, retention) VALUES
 ('accounts', 1, 'Comptes et connexion', 'Créer et sécuriser votre compte', 'Contrat', 'Nom, téléphone, e-mail, mot de passe haché, appareils', 'Utilisateurs', 'Équipe MIYASHI (support)', 'Durée du compte + 1 an'),
 ('orders', 2, 'Commandes et livraisons', 'Vendre, livrer, gérer retours et litiges', 'Contrat', 'Adresse, téléphone masqué, contenu de la commande, position du livreur', 'Acheteurs, vendeurs, livreurs', 'Vendeur et livreur concernés', '5 ans (obligations comptables) ; positions GPS 30 jours'),
 ('payments', 3, 'Paiements et portefeuille', 'Encaisser, payer, rembourser, prévenir la fraude', 'Contrat et obligation légale', 'Montants, numéros de retrait chiffrés, historique', 'Utilisateurs', 'Prestataires de paiement agréés', '10 ans (lutte anti-blanchiment)'),
 ('kyc', 4, 'Vérification d''identité', 'Lutter contre la fraude et relever les plafonds', 'Obligation légale', 'Pièce d''identité, selfie', 'Vendeurs, livreurs, prestataires', 'Équipe conformité', 'Durée du compte + 5 ans'),
 ('security', 5, 'Sécurité et anti-fraude', 'Détecter les connexions et paiements suspects', 'Intérêt légitime', 'Appareils, empreinte hachée, adresses réseau tronquées, événements de sécurité', 'Utilisateurs', 'Équipe MIYASHI', '12 mois'),
 ('messages', 6, 'Messagerie', 'Échanger dans le cadre d''une commande', 'Contrat', 'Messages (coordonnées masquées)', 'Utilisateurs', 'Interlocuteur, modération', 'Durée du compte'),
 ('transport', 7, 'Courses et colis', 'Mettre en relation, suivre, partager le trajet', 'Contrat', 'Départ, arrivée, positions, notes', 'Clients, conducteurs', 'Conducteur concerné, contacts de partage', 'Positions 30 jours ; courses 5 ans'),
 ('marketing', 8, 'Newsletter et mesure d''audience', 'Informer et améliorer le service', 'Consentement', 'E-mail, préférences, cookies de mesure', 'Abonnés, visiteurs', 'Outils de mesure (si accepté)', 'Jusqu''au retrait du consentement'),
 ('recruitment', 9, 'Emplois et missions', 'Publier, postuler, trier les candidatures', 'Contrat et consentement', 'CV, réponses, évaluations', 'Candidats, recruteurs', 'Recruteur concerné', '2 ans après la dernière activité')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- grants and schedules
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._device_hash(text, inet), public._current_device_is_new(uuid), public.scan_session_changes(),
  public._notify_staff(text, text, text), public._money_out_guard(uuid, numeric, text), public.scan_wallet_anomalies(),
  public.webhook_first_seen(text, text), public.watch_secret_rotation(), public._backup_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.webhook_first_seen(text, text), public._backup_key() TO service_role;
REVOKE ALL ON FUNCTION public.register_device_fp(text), public.admin_linked_accounts(int), public.admin_wallet_freezes(boolean),
  public.admin_wallet_freeze(uuid, text), public.admin_wallet_unfreeze(uuid, text), public.set_wallet_vault(boolean),
  public.cancel_my_withdrawal(uuid), public.my_pending_withdrawals(), public.admin_secret_rotation(), public.admin_mark_secret_rotated(text),
  public.backup_restore_drill(), public.my_activity_log(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_fp(text), public.admin_linked_accounts(int), public.admin_wallet_freezes(boolean),
  public.admin_wallet_freeze(uuid, text), public.admin_wallet_unfreeze(uuid, text), public.set_wallet_vault(boolean),
  public.cancel_my_withdrawal(uuid), public.my_pending_withdrawals(), public.admin_secret_rotation(), public.admin_mark_secret_rotated(text),
  public.backup_restore_drill(), public.my_activity_log(int) TO authenticated;

SELECT cron.schedule('miyashi-session-watch', '*/5 * * * *', 'SELECT public.scan_session_changes()');
SELECT cron.schedule('miyashi-wallet-anomalies', '*/15 * * * *', 'SELECT public.scan_wallet_anomalies()');
SELECT cron.schedule('miyashi-secret-rotation', '31 6 * * 1', 'SELECT public.watch_secret_rotation()');
SELECT cron.schedule('miyashi-restore-drill', '27 4 2 * *', 'SELECT public.backup_restore_drill()');


CREATE OR REPLACE FUNCTION public.debit_wallet(p_amount numeric, p_payment_method text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_delay jsonb := '{}'::jsonb; uid uuid := auth.uid(); v_bal numeric; v_hold timestamptz; lim jsonb; v_digits text; v_hash text; pm payout_methods;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.is_guest() THEN RAISE EXCEPTION 'SEC_GUEST|Créez un compte complet pour retirer de l''argent'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  IF NOT public.hit_rate_limit('withdraw:' || uid, 10, 3600) THEN RAISE EXCEPTION 'Trop de demandes de retrait, réessayez plus tard'; END IF;

  v_hold := public._withdraw_hold_until(uid);
  IF v_hold > now() THEN
    RAISE EXCEPTION 'SEC_HOLD|Retraits bloqués jusqu''au % (changement de sécurité récent sur le compte)', to_char(v_hold AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI');
  END IF;
  PERFORM public._money_out_guard(uid, p_amount, 'withdrawal');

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

  IF p_amount >= public._sec_num('security_large_withdraw', 300000) THEN
    v_delay := jsonb_build_object('release_at', now() + make_interval(hours => public._sec_num('security_large_withdraw_delay_hours', 24)::int));
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (uid, 'security', 'Gros retrait programmé',
      to_char(p_amount, 'FM999G999G999') || ' F partiront dans ' || public._sec_num('security_large_withdraw_delay_hours', 24)::int || ' h. Si ce n''est pas vous, annulez-le tout de suite depuis votre portefeuille.',
      jsonb_build_object('link', '/wallet', 'kind', 'large_withdrawal'));
  END IF;

  -- the number itself stays encrypted; the transaction only shows its last digits
  INSERT INTO wallet_transactions (user_id, type, amount, description, payment_method, status, metadata)
  VALUES (uid, 'withdrawal', -p_amount, 'Retrait via ' || COALESCE(p_payment_method, 'unknown'), p_payment_method, 'pending',
    CASE WHEN pm.id IS NOT NULL THEN jsonb_build_object('payout_method_id', pm.id, 'phone_masked', pm.phone_masked) ELSE '{}'::jsonb END || v_delay);
END $function$
;

CREATE OR REPLACE FUNCTION public.wallet_pay_merchant(p_merchant uuid, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  PERFORM public._money_out_guard(uid, p_amount, 'qr');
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
END $function$
;

CREATE OR REPLACE FUNCTION public.pay_order_in_app(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  PERFORM public._money_out_guard(uid, v_total, 'purchase');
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
END $function$
;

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
    PERFORM public._money_out_guard(p_buyer, v_paid, 'purchase');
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
END $function$
;

CREATE OR REPLACE FUNCTION public.scan_new_sessions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  DELETE FROM session_scan sc WHERE sc.seen_at < now() - interval '3 days' AND NOT EXISTS (SELECT 1 FROM auth.sessions x WHERE x.id = sc.session_id);
  RETURN n;
END $function$
;

CREATE OR REPLACE FUNCTION public.send_sms_hook(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_phone text := regexp_replace(coalesce(event->'user'->>'phone', ''), '\D', '', 'g');
  v_otp text := event->'sms'->>'otp';
BEGIN
  -- Countries we serve (West and Central Africa, plus France, Belgium and Switzerland for the diaspora).
  IF v_phone !~ '^(228|229|225|221|223|226|227|237|241|233|234|224|235|236|242|243|33|32|41)\d{6,12}$' THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Ce numéro n''est pas pris en charge.'));
  END IF;
  IF NOT public.hit_rate_limit('authsms:' || v_phone, 4, 3600) OR NOT public.hit_rate_limit('authsms:all', 300, 3600)
     OR NOT public.hit_rate_limit('authsmsd:' || v_phone, public._sec_num('sms_quota_number_day', 10)::int, 86400)
     OR NOT public.hit_rate_limit('authsmsp:' || left(v_phone, 3), public._sec_num('sms_quota_prefix_hour', 120)::int, 3600) THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 429, 'message', 'Trop de codes demandés pour ce numéro. Réessayez dans une heure.'));
  END IF;
  PERFORM public.call_internal_function('auth-message', jsonb_build_object('phone', v_phone, 'otp', v_otp));
  RETURN '{}'::jsonb;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_withdrawal_decide(p_tx uuid, p_decision text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t wallet_transactions;
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Réservé à l''équipe finance'; END IF;
  IF p_decision NOT IN ('paid', 'rejected') THEN RAISE EXCEPTION 'Décision inconnue'; END IF;
  SELECT * INTO t FROM wallet_transactions WHERE id = p_tx AND type = 'withdrawal' FOR UPDATE;
  IF NOT FOUND OR t.status <> 'pending' THEN RAISE EXCEPTION 'Retrait introuvable ou déjà traité'; END IF;
  IF p_decision = 'paid' AND (t.metadata ->> 'release_at')::timestamptz > now() THEN
    RAISE EXCEPTION 'Gros retrait : paiement possible à partir du % (délai de sécurité annulable par le client)', to_char((t.metadata ->> 'release_at')::timestamptz AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI');
  END IF;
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
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_withdrawals(p_status text DEFAULT 'pending'::text)
 RETURNS TABLE(id uuid, user_id uuid, full_name text, amount numeric, method text, phone_masked text, status text, created_at timestamp with time zone, verified boolean, account_age_days integer, flags text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
           CASE WHEN -t.amount >= public._sec_num('security_four_eyes_threshold', 100000) THEN 'Double validation' END,
           CASE WHEN (t.metadata ->> 'release_at')::timestamptz > now() THEN 'Délai 24 h en cours' END,
           CASE WHEN EXISTS (SELECT 1 FROM wallet_freezes f WHERE f.user_id = t.user_id AND f.lifted_at IS NULL) THEN 'Portefeuille gelé' END
         ], NULL)
  FROM wallet_transactions t
  JOIN auth.users u ON u.id = t.user_id
  LEFT JOIN profiles p ON p.user_id = t.user_id
  WHERE t.type = 'withdrawal' AND (p_status = 'all' OR t.status = p_status)
  ORDER BY t.created_at DESC LIMIT 300;
END $function$
;

CREATE OR REPLACE FUNCTION public.my_security_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'withdraw_hold_until', (SELECT CASE WHEN h > now() THEN h END FROM (SELECT public._withdraw_hold_until(auth.uid()) h) x),
    'has_mfa', EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = auth.uid() AND status = 'verified'),
    'recovery_codes_left', (SELECT count(*) FROM mfa_recovery_codes WHERE user_id = auth.uid() AND used_at IS NULL),
    'sessions', (SELECT count(*) FROM auth.sessions WHERE user_id = auth.uid()),
    'mfa_required_balance', public._sec_num('security_mfa_required_balance', 200000),
    'is_guest', public.is_guest(),
    'vault', COALESCE((SELECT enabled FROM wallet_vault WHERE user_id = auth.uid()), false),
    'frozen', (SELECT reason FROM wallet_freezes WHERE user_id = auth.uid() AND lifted_at IS NULL LIMIT 1),
    'new_device', public._current_device_is_new(auth.uid()),
    'new_device_cap', public._sec_num('security_new_device_cap', 25000))
$function$
;
