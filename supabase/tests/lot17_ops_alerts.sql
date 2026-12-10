-- Lot 17 · alertes d'exploitation et restauration réelle (tout est annulé à la fin)
DO $$
DECLARE r jsonb := '{}'::jsonb; v jsonb; v_admin uuid; v_fin uuid; n int; n2 int; v_rows jsonb; v_err text;
BEGIN
  SELECT user_id INTO v_admin FROM user_roles WHERE role = 'admin' LIMIT 1;

  -- clean slate for the keys we test
  DELETE FROM ops_alerts WHERE key IN ('jobs_failed', 'vitals_lcp');

  -- 1. failed job -> one alert + one notification per admin; second run does not notify again
  INSERT INTO job_queue (kind, payload, status, attempts, max_attempts, last_error, finished_at)
  VALUES ('notify', '{}', 'failed', 5, 5, 'test failure', now());
  SELECT count(*) INTO n FROM notifications WHERE user_id = v_admin AND data ->> 'alert' = 'jobs_failed';
  v := public.watch_ops();
  SELECT count(*) INTO n2 FROM notifications WHERE user_id = v_admin AND data ->> 'alert' = 'jobs_failed';
  r := r || jsonb_build_object('jobs_alert_open', EXISTS (SELECT 1 FROM ops_alerts WHERE key = 'jobs_failed' AND resolved_at IS NULL), 'notified_once', n2 = n + 1);
  PERFORM public.watch_ops();
  SELECT count(*) INTO n FROM notifications WHERE user_id = v_admin AND data ->> 'alert' = 'jobs_failed';
  r := r || jsonb_build_object('no_spam', n = n2, 'seen_twice', (SELECT seen_count FROM ops_alerts WHERE key = 'jobs_failed' AND resolved_at IS NULL) = 2);
  -- fixed -> alert closes by itself
  UPDATE job_queue SET status = 'done' WHERE status = 'failed';
  PERFORM public.watch_ops();
  r := r || jsonb_build_object('jobs_alert_cleared', NOT EXISTS (SELECT 1 FROM ops_alerts WHERE key = 'jobs_failed' AND resolved_at IS NULL));

  -- 2. slow pages: 25 LCP measures at 6 s -> alert ; under 20 measures -> nothing
  INSERT INTO web_vitals (name, value, rating, path, device) SELECT 'LCP', 6000, 'poor', '/lent', 'mobile' FROM generate_series(1, 25);
  PERFORM public.watch_ops();
  r := r || jsonb_build_object('vitals_alert', EXISTS (SELECT 1 FROM ops_alerts WHERE key = 'vitals_lcp' AND resolved_at IS NULL),
    'vitals_worst_page', (SELECT detail -> 'worst_pages' -> 0 ->> 'path' FROM ops_alerts WHERE key = 'vitals_lcp' AND resolved_at IS NULL));

  -- 3. ledger is balanced right now -> no ledger alert
  r := r || jsonb_build_object('ledger_ok', NOT EXISTS (SELECT 1 FROM ops_alerts WHERE key = 'ledger_unbalanced' AND resolved_at IS NULL),
    'ledger_gap', (v ->> 'ledger_gap'));

  -- 4. visibility: admin (aal2) sees all, finance staff sees only finance alerts, aal1 admin refused
  PERFORM public._ops_raise('test_fin', 'finance', 'low', 'Test finance', 'x', '{}');
  SELECT user_id INTO v_fin FROM user_roles WHERE role::text = 'finance' AND user_id <> v_admin LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.admin_ops_alerts(14);
  r := r || jsonb_build_object('admin_sees', (SELECT count(*) FROM jsonb_array_elements(v -> 'alerts') a WHERE a ->> 'key' IN ('vitals_lcp', 'test_fin')));
  SET LOCAL ROLE authenticated;
  r := r || jsonb_build_object('admin_rls_rows', (SELECT count(*) FROM ops_alerts WHERE key IN ('vitals_lcp', 'test_fin')));
  RESET ROLE;
  IF v_fin IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    r := r || jsonb_build_object('finance_rls_keys', (SELECT jsonb_agg(key) FROM ops_alerts WHERE key IN ('vitals_lcp', 'test_fin')));
    RESET ROLE;
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  BEGIN PERFORM public.admin_ops_alerts(14); r := r || '{"aal1_refused":false}'; EXCEPTION WHEN others THEN r := r || '{"aal1_refused":true}'; END;
  BEGIN PERFORM public.watch_ops(); r := r || '{"user_cant_run_watch":false}'; EXCEPTION WHEN others THEN r := r || '{"user_cant_run_watch":true}'; END;
  BEGIN PERFORM public.record_restore_drill(NULL, true, '{}'); r := r || '{"user_cant_record":false}'; EXCEPTION WHEN others THEN r := r || '{"user_cant_record":true}'; END;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 5. real reload of live rows (as a backup would hold them) into a temp copy of the table
  SELECT jsonb_agg(to_jsonb(c)) INTO v_rows FROM (SELECT * FROM categories LIMIT 50) c;
  v := public._restore_drill_table('categories', v_rows);
  r := r || jsonb_build_object('restore_categories', v);
  SELECT jsonb_agg(to_jsonb(w)) INTO v_rows FROM (SELECT * FROM wallet_transactions ORDER BY created_at DESC LIMIT 200) w;
  v := public._restore_drill_table('wallet_transactions', v_rows);
  r := r || jsonb_build_object('restore_wallet_tx_ok', v -> 'ok', 'wallet_tx_unchanged', (v ->> 'unchanged')::int = (v ->> 'restored')::int);
  -- a corrupted row is detected (NOT NULL / type) instead of silently loaded
  v := public._restore_drill_table('categories', jsonb_build_array((v_rows -> 0) || '{"id": "pas-un-uuid"}'));
  r := r || jsonb_build_object('corrupt_detected', NOT (v ->> 'ok')::boolean);
  v := public._restore_drill_table('pas_une_table', '[{}]');
  r := r || jsonb_build_object('unknown_table_refused', NOT (v ->> 'ok')::boolean);
  r := r || jsonb_build_object('no_temp_left', NOT EXISTS (SELECT 1 FROM pg_class WHERE relname LIKE 'rd\_%' AND relpersistence = 't'));

  -- 6. outcome recording raises / clears the alert
  PERFORM public.record_restore_drill(NULL, false, '{"tables":[]}');
  r := r || jsonb_build_object('restore_fail_alert', EXISTS (SELECT 1 FROM ops_alerts WHERE key = 'restore_drill_failed' AND resolved_at IS NULL));
  PERFORM public.record_restore_drill(NULL, true, '{"tables":[]}');
  r := r || jsonb_build_object('restore_ok_clears', NOT EXISTS (SELECT 1 FROM ops_alerts WHERE key IN ('restore_drill_failed', 'restore_drill_stale') AND resolved_at IS NULL));

  -- 7. privileges
  r := r || jsonb_build_object('anon_no_exec', NOT has_function_privilege('anon', 'public._restore_drill_table(text,jsonb)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public._restore_drill_table(text,jsonb)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.watch_ops()', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.record_restore_drill(uuid,boolean,jsonb)', 'EXECUTE'));

  RAISE EXCEPTION 'RESULT %', r;
END $$;
