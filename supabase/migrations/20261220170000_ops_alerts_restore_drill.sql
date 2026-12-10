-- Lot 17 · items 4-5
--  4. Real restore exercise: the backup-export function (mode "restore_drill") downloads the latest
--     encrypted export, decrypts and decompresses it, then reloads every table into a temporary copy
--     of the real table (same columns, defaults, NOT NULL and CHECK constraints) through
--     _restore_drill_table(). Rows are compared with live data. Production tables are never written.
--  5. Staff alerts: watch_ops() every 15 min raises (once) and clears alerts for failed / stuck
--     background jobs, ledger imbalance, poor real-user Web Vitals and a stale restore drill.

-- ---------- alerts ----------
CREATE TABLE IF NOT EXISTS public.ops_alerts (
  id bigserial PRIMARY KEY,
  key text NOT NULL,
  team text NOT NULL DEFAULT 'admin' CHECK (team IN ('admin', 'finance', 'support', 'moderator', 'transport')),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  title text NOT NULL,
  message text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  opened_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  seen_count int NOT NULL DEFAULT 1,
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS ops_alerts_open_key ON public.ops_alerts (key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS ops_alerts_opened ON public.ops_alerts (opened_at DESC);
ALTER TABLE public.ops_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ops alerts for staff" ON public.ops_alerts;
CREATE POLICY "ops alerts for staff" ON public.ops_alerts FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_staff(team));
REVOKE ALL ON public.ops_alerts FROM anon;
GRANT SELECT ON public.ops_alerts TO authenticated;

-- Opens an alert once (notifies admins + the team), or refreshes the open one silently.
CREATE OR REPLACE FUNCTION public._ops_raise(p_key text, p_team text, p_severity text, p_title text, p_message text, p_detail jsonb DEFAULT '{}'::jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- already open: refresh it silently, severity can only go up
  UPDATE ops_alerts SET last_seen_at = now(), seen_count = seen_count + 1, detail = p_detail, message = p_message,
         severity = CASE WHEN p_severity = 'high' OR severity = 'high' THEN 'high'
                         WHEN p_severity = 'medium' OR severity = 'medium' THEN 'medium' ELSE 'low' END
   WHERE key = p_key AND resolved_at IS NULL;
  IF FOUND THEN RETURN false; END IF;
  INSERT INTO ops_alerts (key, team, severity, title, message, detail) VALUES (p_key, p_team, p_severity, p_title, p_message, p_detail);
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT DISTINCT r.user_id, 'admin', '⚠ ' || p_title, p_message, jsonb_build_object('link', '/admin?onglet=' || CASE WHEN p_team = 'finance' THEN 'retraits' ELSE 'ops' END, 'alert', p_key)
    FROM user_roles r WHERE r.role::text = 'admin' OR r.role::text = p_team;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public._ops_clear(p_key text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH u AS (UPDATE ops_alerts SET resolved_at = now() WHERE key = p_key AND resolved_at IS NULL RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM u)
$$;

CREATE OR REPLACE FUNCTION public.watch_ops()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  out jsonb := '{}'::jsonb; n int; v_ids jsonb; v_p75 numeric; v_cnt int; m record; v_last timestamptz;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;

  -- 1. background jobs that gave up (all retries spent) in the last 24 h
  SELECT count(*), COALESCE(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'error', last_error) ORDER BY id DESC) FILTER (WHERE rn <= 10), '[]')
    INTO n, v_ids
    FROM (SELECT *, row_number() OVER (ORDER BY id DESC) rn FROM job_queue WHERE status = 'failed' AND finished_at > now() - interval '24 hours') j;
  IF n > 0 THEN
    PERFORM _ops_raise('jobs_failed', 'admin', CASE WHEN n >= 10 THEN 'high' ELSE 'medium' END,
      'Tâches de fond en échec', n || ' tâche(s) abandonnée(s) après toutes les tentatives (24 h). Relancez-les depuis Admin → Technique.', jsonb_build_object('count', n, 'jobs', v_ids));
  ELSE PERFORM _ops_clear('jobs_failed'); END IF;
  out := out || jsonb_build_object('jobs_failed', n);

  -- 2. queue not moving: jobs due for more than 15 min (the every-minute runner is stuck)
  SELECT count(*), min(run_at) INTO n, v_last FROM job_queue WHERE status IN ('queued', 'running') AND run_at < now() - interval '15 minutes';
  IF n > 0 THEN
    PERFORM _ops_raise('jobs_stuck', 'admin', 'high', 'File de tâches bloquée',
      n || ' tâche(s) en attente depuis ' || to_char(v_last AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || '.', jsonb_build_object('count', n, 'oldest', v_last));
  ELSE PERFORM _ops_clear('jobs_stuck'); END IF;
  out := out || jsonb_build_object('jobs_stuck', n);

  -- 3. double-entry ledger: global balance, then any single transaction out of balance (last 3 days)
  SELECT COALESCE(sum(debit), 0) - COALESCE(sum(credit), 0) INTO v_p75 FROM ledger_entries;
  SELECT count(*), COALESCE(jsonb_agg(txn_id) FILTER (WHERE rn <= 10), '[]') INTO n, v_ids FROM (
    SELECT txn_id, row_number() OVER () rn FROM ledger_entries WHERE created_at > now() - interval '3 days'
     GROUP BY txn_id HAVING sum(debit) <> sum(credit)) t;
  IF v_p75 <> 0 OR n > 0 THEN
    PERFORM _ops_raise('ledger_unbalanced', 'finance', 'high', 'Grand livre déséquilibré',
      CASE WHEN v_p75 <> 0 THEN 'Écart global débit/crédit : ' || v_p75 || ' F. ' ELSE '' END || n || ' opération(s) récente(s) non équilibrée(s).',
      jsonb_build_object('gap', v_p75, 'transactions', v_ids, 'count', n));
  ELSE PERFORM _ops_clear('ledger_unbalanced'); END IF;
  out := out || jsonb_build_object('ledger_gap', v_p75, 'ledger_bad_txn', n);

  -- 4. real-user Web Vitals, last 24 h, 75th percentile above Google's "poor" threshold (≥ 20 measures)
  FOR m IN SELECT * FROM (VALUES ('LCP', 4000::numeric), ('INP', 500), ('CLS', 0.25), ('FCP', 3000), ('TTFB', 1800)) t(name, poor) LOOP
    SELECT count(*), percentile_cont(0.75) WITHIN GROUP (ORDER BY value) INTO v_cnt, v_p75
      FROM web_vitals WHERE name = m.name AND created_at > now() - interval '24 hours';
    IF v_cnt >= 20 AND v_p75 > m.poor THEN
      PERFORM _ops_raise('vitals_' || lower(m.name), 'admin', 'medium', 'Site lent pour les visiteurs (' || m.name || ')',
        m.name || ' au 75ᵉ centile : ' || CASE WHEN m.name = 'CLS' THEN round(v_p75, 3)::text ELSE round(v_p75) || ' ms' END
          || ' (seuil ' || m.poor || ') sur ' || v_cnt || ' mesures en 24 h.',
        jsonb_build_object('metric', m.name, 'p75', round(v_p75, 3), 'samples', v_cnt, 'threshold', m.poor,
          'worst_pages', (SELECT COALESCE(jsonb_agg(p), '[]') FROM (SELECT path, round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric) p75
             FROM web_vitals WHERE name = m.name AND created_at > now() - interval '24 hours' GROUP BY path HAVING count(*) >= 3
             ORDER BY 2 DESC LIMIT 5) p)));
    ELSIF v_cnt >= 20 OR v_cnt = 0 THEN PERFORM _ops_clear('vitals_' || lower(m.name));
    END IF;
    out := out || jsonb_build_object('vitals_' || lower(m.name), jsonb_build_object('n', v_cnt, 'p75', round(COALESCE(v_p75, 0), 3)));
  END LOOP;

  -- 5. the real restore exercise must have succeeded in the last 10 days
  SELECT max(run_at) INTO v_last FROM backup_drills WHERE ok AND detail ->> 'kind' = 'restore';
  IF v_last IS NULL OR v_last < now() - interval '10 days' THEN
    PERFORM _ops_raise('restore_drill_stale', 'admin', 'medium', 'Exercice de restauration en retard',
      CASE WHEN v_last IS NULL THEN 'Aucune restauration réelle réussie enregistrée.' ELSE 'Dernière restauration réussie : ' || to_char(v_last AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || '.' END,
      jsonb_build_object('last_ok', v_last));
  ELSE PERFORM _ops_clear('restore_drill_stale'); END IF;
  out := out || jsonb_build_object('restore_last_ok', v_last);

  RETURN out;
END $$;

-- ---------- real restore ----------
-- Reloads one chunk of backup rows into a temporary copy of public.<table> (dropped at the end of
-- the call) and compares them with the live rows. Called only by the backup function (service role).
CREATE OR REPLACE FUNCTION public._restore_drill_table(p_table text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cols text[]; v_backup_cols text[]; v_missing text[]; v_list text; v_tmp text := 'rd_' || md5(random()::text);
  v_restored int := 0; v_live int := NULL; v_same int := NULL; v_has_id boolean;
BEGIN
  IF p_table IS NULL OR NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = p_table) THEN
    RETURN jsonb_build_object('table', p_table, 'ok', false, 'error', 'table absente');
  END IF;
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RETURN jsonb_build_object('table', p_table, 'ok', true, 'expected', 0, 'restored', 0);
  END IF;
  SELECT array_agg(k) INTO v_backup_cols FROM jsonb_object_keys(p_rows -> 0) k;
  SELECT array_agg(a.attname ORDER BY a.attnum) INTO v_cols FROM pg_attribute a
   WHERE a.attrelid = ('public.' || quote_ident(p_table))::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attname = ANY (v_backup_cols);
  SELECT array_agg(c) INTO v_missing FROM unnest(v_backup_cols) c WHERE c <> ALL (v_cols);
  v_list := (SELECT string_agg(quote_ident(c), ', ') FROM unnest(v_cols) c);
  v_has_id := 'id' = ANY (v_cols);

  BEGIN
    EXECUTE format('CREATE TEMP TABLE %I (LIKE public.%I INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP', v_tmp, p_table);
    EXECUTE format('INSERT INTO %I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $1)', v_tmp, v_list, v_list, p_table) USING p_rows;
    GET DIAGNOSTICS v_restored = ROW_COUNT;
    IF v_has_id THEN
      EXECUTE format('SELECT count(l.id), count(*) FILTER (WHERE ROW(%s) IS NOT DISTINCT FROM ROW(%s)) FROM %I r LEFT JOIN public.%I l ON l.id = r.id WHERE l.id IS NOT NULL',
        (SELECT string_agg('r.' || quote_ident(c) || '::text', ', ') FROM unnest(v_cols) c),
        (SELECT string_agg('l.' || quote_ident(c) || '::text', ', ') FROM unnest(v_cols) c), v_tmp, p_table)
        INTO v_live, v_same;
    END IF;
    EXECUTE format('DROP TABLE IF EXISTS %I', v_tmp);
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('table', p_table, 'ok', false, 'expected', jsonb_array_length(p_rows), 'error', left(SQLERRM, 200));
  END;
  RETURN jsonb_build_object('table', p_table, 'ok', v_restored = jsonb_array_length(p_rows), 'expected', jsonb_array_length(p_rows),
    'restored', v_restored, 'still_live', v_live, 'unchanged', v_same, 'dropped_columns', COALESCE(to_jsonb(v_missing), '[]'));
END $$;

-- Records the outcome of a real restore and raises / clears the staff alert.
CREATE OR REPLACE FUNCTION public.record_restore_drill(p_backup uuid, p_ok boolean, p_detail jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  INSERT INTO backup_drills (backup_id, ok, detail) VALUES (p_backup, p_ok, COALESCE(p_detail, '{}'::jsonb) || jsonb_build_object('kind', 'restore')) RETURNING id INTO v_id;
  IF p_ok THEN
    PERFORM _ops_clear('restore_drill_failed'); PERFORM _ops_clear('restore_drill_stale');
  ELSE
    PERFORM _ops_raise('restore_drill_failed', 'admin', 'high', 'Restauration de sauvegarde en échec',
      'La dernière sauvegarde n''a pas pu être rechargée entièrement. Voir Admin → Exploitation.', COALESCE(p_detail, '{}'::jsonb));
  END IF;
  RETURN v_id;
END $$;

-- ---------- admin views ----------
CREATE OR REPLACE FUNCTION public.admin_ops_alerts(p_days int DEFAULT 14)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('finance') OR public.is_staff('support') OR public.is_staff('moderator') OR public.is_staff('transport')) THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;
  RETURN jsonb_build_object(
    'alerts', (SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY (a.resolved_at IS NULL) DESC, a.opened_at DESC), '[]') FROM (
       SELECT id, key, team, severity, title, message, detail, opened_at, last_seen_at, seen_count, acknowledged_at, resolved_at
         FROM ops_alerts WHERE (public.is_admin() OR public.is_staff(team))
          AND (resolved_at IS NULL OR opened_at > now() - make_interval(days => p_days))
        ORDER BY opened_at DESC LIMIT 100) a),
    'restores', CASE WHEN public.is_admin() THEN (SELECT COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.run_at DESC), '[]') FROM (
       SELECT run_at, ok, detail - 'tables' AS detail,
              (SELECT count(*) FROM jsonb_array_elements(detail -> 'tables') t WHERE (t ->> 'ok')::boolean) AS tables_ok,
              jsonb_array_length(COALESCE(detail -> 'tables', '[]')) AS tables_total
         FROM backup_drills WHERE detail ->> 'kind' = 'restore' ORDER BY run_at DESC LIMIT 5) d) ELSE '[]'::jsonb END);
END $$;

CREATE OR REPLACE FUNCTION public.admin_ack_ops_alert(p_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE ops_alerts SET acknowledged_by = auth.uid(), acknowledged_at = now()
   WHERE id = p_id AND resolved_at IS NULL AND (public.is_admin() OR public.is_staff(team));
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable ou accès refusé'; END IF;
END $$;

-- ---------- privileges ----------
REVOKE ALL ON FUNCTION public._ops_raise(text, text, text, text, text, jsonb), public._ops_clear(text),
  public._restore_drill_table(text, jsonb), public.record_restore_drill(uuid, boolean, jsonb), public.watch_ops()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._restore_drill_table(text, jsonb), public.record_restore_drill(uuid, boolean, jsonb), public.watch_ops() TO service_role;
REVOKE ALL ON FUNCTION public.admin_ops_alerts(int), public.admin_ack_ops_alert(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ops_alerts(int), public.admin_ack_ops_alert(bigint) TO authenticated;

-- ---------- schedules ----------
SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname IN ('miyashi-ops-watch', 'miyashi-restore-real');
SELECT cron.schedule('miyashi-ops-watch', '7,22,37,52 * * * *', 'SELECT public.watch_ops()');
-- weekly real restore, Sunday 04:13 UTC (the nightly backup runs at 01:13)
SELECT cron.schedule('miyashi-restore-real', '13 4 * * 0', $c$SELECT public.call_internal_function('backup-export', '{"mode":"restore_drill"}'::jsonb)$c$);

-- badge: open alerts counted in the admin overview queue (the "Exploitation" tab)
DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'admin_overview' LIMIT 1;
  IF d IS NOT NULL AND position('''ops_alerts''' IN d) = 0 THEN
    d := replace(d, '''deliveries_waiting'', (SELECT count(*) FROM delivery_requests WHERE status = ''pending'' AND created_at < now() - interval ''30 minutes''))',
                    '''deliveries_waiting'', (SELECT count(*) FROM delivery_requests WHERE status = ''pending'' AND created_at < now() - interval ''30 minutes''),'
                    || E'\n      ''ops_alerts'', (SELECT count(*) FROM ops_alerts WHERE resolved_at IS NULL AND acknowledged_at IS NULL))');
    IF position('''ops_alerts''' IN d) = 0 THEN RAISE EXCEPTION 'admin_overview: motif introuvable'; END IF;
    EXECUTE d;
  END IF;
END $$;
