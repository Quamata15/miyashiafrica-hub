-- Lot 16 · technique (41, 44, 45, 46). One transaction, rolled back by the final RAISE (nothing is kept).
DO $$
DECLARE s uuid; b uuid; pr uuid; other uuid; r jsonb := '{}'; v real[]; n int; j1 bigint; j2 bigint; lid uuid;
  now_s text := extract(epoch from now())::bigint::text;
BEGIN
  SELECT pf.user_id INTO s FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at OFFSET 1 LIMIT 1;
  SELECT pf.user_id INTO b FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE pf.user_id <> s AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at LIMIT 1;
  INSERT INTO user_roles (user_id, role) VALUES (s, 'seller') ON CONFLICT DO NOTHING;
  INSERT INTO products (seller_id, title, price, stock, is_active, location, images) VALUES (s, 'Test visuel', 1000, 5, true, 'Lomé', ARRAY['https://x/y.jpg']) RETURNING id INTO pr;
  SELECT id INTO other FROM products WHERE seller_id <> s AND deleted_at IS NULL LIMIT 1;
  SELECT array_agg(((i % 7) / 7.0)::real) INTO v FROM generate_series(1, 64) i;
  INSERT INTO follows (follower_id, followed_id) VALUES (b, s) ON CONFLICT DO NOTHING;

  -- 41 · visual search
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  PERFORM public.set_product_visual(pr, v);
  BEGIN PERFORM public.set_product_visual(other, v); r := r || '{"visual_foreign":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"visual_foreign":"denied"}'; END;
  BEGIN PERFORM public.set_product_visual(pr, ARRAY[2]::real[]); r := r || '{"visual_bad":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"visual_bad":"denied"}'; END;
  BEGIN PERFORM public.admin_products_without_visual(5); r := r || '{"backfill_list_user":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"backfill_list_user":"denied"}'; END;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role','anon', true);
  r := r || jsonb_build_object('image_top_is_match', (SELECT id FROM public.search_by_image(v, 3) LIMIT 1) = pr,
                               'image_top_distance', (SELECT distance FROM public.search_by_image(v, 3) LIMIT 1));

  -- 44 · web vitals: anonymous visitors can send, nobody can read the raw rows, admins get the summary
  PERFORM public.log_web_vitals('[{"name":"LCP","value":2100,"rating":"good"},{"name":"HACK","value":1},{"name":"CLS","value":0.02,"rating":"good"}]',
    '/product/0b5d7a52-2c1f-4c0e-9f35-4f2b0b8e7a11', '4g', 'mobile', 'test');
  BEGIN r := r || jsonb_build_object('anon_reads_vitals', (SELECT count(*) FROM web_vitals)); EXCEPTION WHEN others THEN r := r || '{"anon_reads_vitals":"denied"}'; END;
  BEGIN PERFORM public.admin_web_vitals(7); r := r || '{"vitals_summary_anon":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"vitals_summary_anon":"denied"}'; END;

  -- 45 · A/B: unknown variant ignored, one exposure per session
  PERFORM public.log_experiment('product_cta', 'acheter', 'exposure', 'sess-test-123456');
  PERFORM public.log_experiment('product_cta', 'acheter', 'exposure', 'sess-test-123456');
  PERFORM public.log_experiment('product_cta', 'hacker', 'exposure', 'sess-test-999999');
  PERFORM public.log_experiment('product_cta', 'acheter', 'add_to_cart', 'sess-test-123456');
  BEGIN r := r || jsonb_build_object('anon_reads_events', (SELECT count(*) FROM experiment_events)); EXCEPTION WHEN others THEN r := r || '{"anon_reads_events":"denied"}'; END;
  BEGIN PERFORM public.run_job_queue(); r := r || '{"anon_runs_queue":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"anon_runs_queue":"denied"}'; END;
  BEGIN PERFORM public.enqueue_job('notify', '{}'); r := r || '{"anon_enqueues":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || '{"anon_enqueues":"denied"}'; END;

  -- 46 · queue: live announcement goes through the queue; a broken job is retried later, then marked failed
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  lid := public.schedule_live('Direct test file', now() + interval '2 hours', 60, NULL, ARRAY[pr]);
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('live_job_queued', EXISTS (SELECT 1 FROM job_queue WHERE kind = 'notify_followers' AND payload -> 'data' ->> 'live' = lid::text AND status = 'queued'),
    'vitals_rows', (SELECT count(*) FROM web_vitals WHERE release = 'test'),
    'vitals_path_masked', (SELECT bool_and(path = '/product/:id') FROM web_vitals WHERE release = 'test'),
    'exposures', (SELECT count(*) FROM experiment_events WHERE session = 'sess-test-123456' AND event = 'exposure'),
    'bad_variant_rows', (SELECT count(*) FROM experiment_events WHERE session = 'sess-test-999999'));
  j1 := public.enqueue_job('notify', jsonb_build_object('user_id', 'pas-un-uuid', 'type', 'system', 'title', 'x', 'message', 'x'));
  UPDATE job_queue SET max_attempts = 1 WHERE id = j1;
  j2 := public.enqueue_job('notify', jsonb_build_object('user_id', b, 'type', 'system', 'title', 'Test file', 'message', 'ok'), '1 hour');
  n := public.run_job_queue(500);
  r := r || jsonb_build_object('jobs_run', n > 0,
    'follower_notified', EXISTS (SELECT 1 FROM notifications WHERE user_id = b AND type = 'live' AND data ->> 'live' = lid::text),
    'broken_job', (SELECT status || ':' || COALESCE(left(last_error, 30), '') FROM job_queue WHERE id = j1),
    'future_job_waits', (SELECT status FROM job_queue WHERE id = j2));
  UPDATE job_queue SET max_attempts = 5, status = 'queued', attempts = 0, run_at = now() - interval '1 second' WHERE id = j1;
  PERFORM public.run_job_queue(500);
  r := r || jsonb_build_object('retry_delayed', (SELECT status = 'queued' AND run_at > now() FROM job_queue WHERE id = j1));
  RAISE EXCEPTION 'RESULT %', r;
END $$;
