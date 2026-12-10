-- Onboarding checklists, global search, saved searches, GPS purge after 90 days (lot 14). Rolled back.
DO $t$
DECLARE R uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 0); P uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 1); out jsonb := '{}'; j jsonb; tid uuid; t0 timestamptz;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  out := out || jsonb_build_object('progress_transport', get_space_progress('transport'), 'progress_ent', get_space_progress('entreprise') - 'email_verified' - 'name' - 'photo' - 'phone' - 'kyc' - 'kyc_sent' - 'mfa');
  SET LOCAL ROLE anon;
  t0 := clock_timestamp();
  j := global_search('sac', 5);
  out := out || jsonb_build_object('gs_ms', round(extract(epoch FROM clock_timestamp() - t0) * 1000), 'gs_counts', (SELECT jsonb_object_agg(k, CASE WHEN jsonb_typeof(v) = 'array' THEN jsonb_array_length(v)::text::jsonb ELSE v END) FROM jsonb_each(j) e(k, v)));
  j := global_search('zem', 5); out := out || jsonb_build_object('gs_transport', j->'transport');
  j := global_search('100%_', 5); out := out || jsonb_build_object('gs_wild_ok', true);
  BEGIN PERFORM save_search('sac', 'all', true); out := out || '{"anon_save":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"anon_save":"blocked"}'; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  PERFORM save_search('sac', 'all', true); PERFORM save_search('sac', 'all', false);
  out := out || jsonb_build_object('saved', (SELECT count(*) FROM saved_searches WHERE user_id = R AND query = 'sac'));
  UPDATE saved_searches SET last_checked_at = now() - interval '400 days', alert = true WHERE user_id = R;
  out := out || jsonb_build_object('notify', notify_saved_searches());
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO saved_searches (user_id, query) VALUES (P, 'xx'); out := out || '{"direct_insert":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"direct_insert":"blocked"}'; END;
  RESET ROLE;
  -- purge
  INSERT INTO mobility_trips (rider_id, kind, service, pickup_address, price, payment_mode, status, completed_at, provider_lat, provider_lng, pickup_lat, pickup_lng)
  VALUES (R, 'zem', 'point_to_point', 'Bè test', 300, 'cash', 'completed', now() - interval '100 days', 6.1, 1.2, 6.1, 1.2) RETURNING id INTO tid;
  INSERT INTO mobility_trips (rider_id, kind, service, pickup_address, price, payment_mode, status, completed_at, provider_lat, provider_lng)
  VALUES (R, 'zem', 'point_to_point', 'Bè test', 300, 'cash', 'disputed', now() - interval '100 days', 6.1, 1.2);
  out := out || jsonb_build_object('purge', purge_expired_personal_data(), 'purged_trip', (SELECT provider_lat IS NULL AND pickup_lat IS NULL FROM mobility_trips WHERE id = tid),
    'disputed_kept', (SELECT count(*) FROM mobility_trips WHERE rider_id = R AND status = 'disputed' AND provider_lat IS NOT NULL));
  RAISE EXCEPTION 'RESULT %', out;
END $t$;
