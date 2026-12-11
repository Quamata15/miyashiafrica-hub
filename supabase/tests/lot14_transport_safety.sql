-- Transport safety (lot 14): SOS, trip sharing, driver papers with expiry, rental calendar and long prices, two-way ratings.
-- Runs inside one DO block that ends with RAISE EXCEPTION, so nothing is kept.
DO $t$
DECLARE R uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 0); P uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 1); X uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 2); A uuid := (SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1);
  out jsonb := '{}'; vr uuid; vz uuid; q jsonb; tid uuid; tok text; d uuid; e text; i int; j jsonb; zt uuid;
BEGIN
  -- the vehicle owner holds the Conducteur space (offering needs it); rolled back with the rest
  INSERT INTO user_roles (user_id, role) VALUES (P, 'chauffeur') ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  vr := save_mobility_vehicle('{"kind":"rental","make":"Toyota","model":"Corolla","plate":"TG-1234-AB","city":"Lomé","with_driver":false,"self_drive":true,"price_per_day":20000,"deposit":50000}'::jsonb);
  vz := save_mobility_vehicle('{"kind":"zem","make":"Haojue","plate":"TG-9999-ZZ","city":"Lomé"}'::jsonb);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  PERFORM admin_review_vehicle(vr, 'approved', NULL); PERFORM admin_review_vehicle(vz, 'approved', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  PERFORM set_rental_long_prices(vr, 120000, 400000);
  BEGIN PERFORM set_rental_long_prices(vr, 150000, NULL); out := out || '{"week_too_high":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('week_too_high', 'blocked'); END;
  q := quote_mobility(jsonb_build_object('kind','rental','vehicle_id',vr,'with_driver',false,'start_at',now()+interval '2 days','end_at',now()+interval '12 days'));
  out := out || jsonb_build_object('q10days', q->'price', 'rate10', q->'rate');
  q := quote_mobility(jsonb_build_object('kind','rental','vehicle_id',vr,'with_driver',false,'start_at',now()+interval '2 days','end_at',now()+interval '37 days'));
  out := out || jsonb_build_object('q35days', q->'price', 'rate35', q->'rate');
  q := quote_mobility(jsonb_build_object('kind','rental','vehicle_id',vr,'with_driver',false,'start_at',now()+interval '2 days','end_at',now()+interval '5 days'));
  out := out || jsonb_build_object('q3days', q->'price');
  d := block_mobility_dates(vr, current_date + 20, current_date + 22, 'Révision 0612345678');
  out := out || jsonb_build_object('block_reason', (SELECT reason FROM mobility_blocks WHERE id = d));
  BEGIN q := quote_mobility(jsonb_build_object('kind','rental','vehicle_id',vr,'with_driver',false,'start_at',now()+interval '19 days','end_at',now()+interval '21 days')); out := out || '{"blocked_quote":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('blocked_quote', SQLERRM); END;
  out := out || jsonb_build_object('search_blocked', jsonb_array_length(search_mobility('rental', NULL, NULL, now()+interval '19 days', now()+interval '21 days')) ,
     'search_free', (SELECT count(*) FROM jsonb_array_elements(search_mobility('rental', NULL, NULL, now()+interval '40 days', now()+interval '41 days')) ee WHERE ee->>'id' = vr::text));
  out := out || jsonb_build_object('calendar', mobility_calendar(vr, NULL, NULL));
  -- X cannot block on P's vehicle
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  BEGIN PERFORM block_mobility_dates(vr, current_date + 30, current_date + 31, NULL); out := out || '{"x_block":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('x_block','blocked'); END;
  BEGIN PERFORM unblock_mobility_dates(d); out := out || '{"x_unblock":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('x_unblock','blocked'); END;
  BEGIN PERFORM save_mobility_document(vr, 'insurance', X::text || '/a.pdf', current_date + 100); out := out || '{"x_doc":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('x_doc','blocked'); END;
  -- documents
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  BEGIN PERFORM save_mobility_document(vr, 'insurance', X::text || '/a.pdf', current_date + 100); out := out || '{"foreign_path":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('foreign_path','blocked'); END;
  BEGIN PERFORM save_mobility_document(vr, 'insurance', P::text || '/a.pdf', current_date - 1); out := out || '{"expired_doc":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('expired_doc','blocked'); END;
  d := save_mobility_document(vz, 'insurance', P::text || '/ins.pdf', current_date + 10);
  PERFORM save_mobility_document(vz, 'license', P::text || '/lic.pdf', current_date + 300);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  PERFORM admin_review_mobility_document(d, 'approved', NULL);
  PERFORM admin_review_mobility_document((SELECT id FROM mobility_documents WHERE vehicle_id = vz AND doc_type='license'), 'approved', NULL);
  out := out || jsonb_build_object('docs_state', mobility_docs_state(vz), 'safety_docs', jsonb_array_length(admin_mobility_safety()->'documents'));
  out := out || jsonb_build_object('check1', check_mobility_documents());
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  PERFORM set_mobility_presence(vz, true, 6.13, 1.22);
  UPDATE mobility_documents SET expires_at = current_date - 1 WHERE id = d;
  out := out || jsonb_build_object('check2', check_mobility_documents()); out := out || jsonb_build_object('zem_online_after_expiry', (SELECT is_available FROM mobility_vehicles WHERE id = vz));
  BEGIN PERFORM set_mobility_presence(vz, true, 6.13, 1.22); out := out || '{"online_expired":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('online_expired','blocked'); END;
  PERFORM save_mobility_document(vz, 'insurance', P::text || '/ins2.pdf', current_date + 365);
  out := out || jsonb_build_object('state_after_renew', mobility_docs_state(vz));
  PERFORM set_mobility_presence(vz, true, 6.13, 1.22);
  -- zem ride by R, share, SOS, rider rating
  -- rides are paid in the app (no cash): the rider needs a funded wallet
  INSERT INTO wallets (user_id) VALUES (R) ON CONFLICT DO NOTHING; UPDATE wallets SET balance = balance + 20000 WHERE user_id = R;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  j := request_mobility('{"kind":"zem","pickup_address":"Bè, Lomé","pickup_lat":6.13,"pickup_lng":1.23,"dropoff_address":"Tokoin, Lomé","dropoff_lat":6.15,"dropoff_lng":1.21}'::jsonb);
  zt := (j->>'trip_id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  out := out || jsonb_build_object('open_req_has_rating_key', (SELECT bool_or(ee ? 'rider_rating') FROM jsonb_array_elements(mobility_open_requests()) ee));
  PERFORM accept_mobility(zt, vz);
  PERFORM update_mobility_location(zt, 6.131, 1.231);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  tok := share_mobility_trip(zt)->>'token';
  out := out || jsonb_build_object('same_token', tok = share_mobility_trip(zt)->>'token');
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  j := track_shared_trip(tok);
  RESET ROLE;
  out := out || jsonb_build_object('track_status', j->'status', 'track_pos', j->'position' IS NOT NULL AND j->'position' <> 'null', 'track_plate', j->'vehicle'->'plate', 'track_keys', (SELECT jsonb_agg(k) FROM jsonb_object_keys(j) k));
  BEGIN SET LOCAL ROLE anon; j := track_shared_trip(repeat('a',40)); RESET ROLE; out := out || '{"bad_token":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN RESET ROLE; out := out || jsonb_build_object('bad_token','blocked'); END;
  -- X cannot share/sos/track others
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  BEGIN PERFORM share_mobility_trip(zt); out := out || '{"x_share":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('x_share','blocked'); END;
  BEGIN PERFORM mobility_sos(zt, NULL, NULL, NULL); out := out || '{"x_sos":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('x_sos','blocked'); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  i := (SELECT count(*) FROM notifications WHERE type='admin_alert' AND title LIKE '🚨 SOS%');
  j := mobility_sos(zt, 6.14, 1.22, 'Il roule trop vite, mon numéro 90 00 00 00');
  out := out || jsonb_build_object('sos_notifs', (SELECT count(*) FROM notifications WHERE type='admin_alert' AND title LIKE '🚨 SOS%') - i,
     'sos_note', (SELECT note FROM mobility_sos WHERE id = (j->>'id')::uuid), 'trip_sos_open', get_mobility_trip(zt)->'sos_open');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  out := out || jsonb_build_object('admin_sos', jsonb_array_length(admin_mobility_safety()->'sos'));
  PERFORM admin_handle_sos((j->>'id')::uuid, 'Appelé, tout va bien');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  BEGIN PERFORM rate_mobility_rider(zt, 1, NULL); out := out || '{"rate_before_end":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('rate_before_end','blocked'); END;
  PERFORM advance_mobility(zt, 'start'); PERFORM advance_mobility(zt, 'complete');
  out := out || jsonb_build_object('to_rate', jsonb_array_length(my_mobility_extras()->'to_rate'));
  PERFORM rate_mobility_rider(zt, 1, 'Impoli');
  BEGIN PERFORM rate_mobility_rider(zt, 1, NULL); out := out || '{"rate_twice":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('rate_twice','blocked'); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  BEGIN PERFORM rate_mobility_rider(zt, 5, NULL); out := out || '{"rider_self_rate":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('rider_self_rate','blocked'); END;
  out := out || jsonb_build_object('rider_sees_review', get_mobility_trip(zt) ? 'rider_review');
  -- simulate 4 more low ratings
  UPDATE mobility_riders SET rating = 1.5, ratings_count = 4 WHERE user_id = R;
  INSERT INTO mobility_trips (rider_id, kind, service, pickup_address, price, payment_mode, status, provider_id, vehicle_id, completed_at)
  VALUES (R, 'zem', 'point_to_point', 'Bè test', 300, 'wallet', 'completed', P, vz, now()) RETURNING id INTO tid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  PERFORM rate_mobility_rider(tid, 1, NULL);
  out := out || jsonb_build_object('rider_suspended', (SELECT suspended_until > now() FROM mobility_riders WHERE user_id = R));
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  BEGIN PERFORM request_mobility('{"kind":"zem","pickup_address":"Bè, Lomé","dropoff_address":"Tokoin, Lomé"}'::jsonb); out := out || '{"suspended_request":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('suspended_request', left(SQLERRM, 60)); END;
  -- vehicle rating guard
  UPDATE mobility_vehicles SET rating = 2, ratings_count = 10 WHERE id = vz;
  out := out || jsonb_build_object('vehicle_auto_suspended', (SELECT status FROM mobility_vehicles WHERE id = vz));
  -- grants
  SET LOCAL ROLE anon;
  BEGIN PERFORM mobility_sos(zt, NULL, NULL, NULL); out := out || '{"anon_sos":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('anon_sos','blocked'); END;
  BEGIN PERFORM check_mobility_documents(); out := out || '{"anon_check":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('anon_check','blocked'); END;
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM check_mobility_documents(); out := out || '{"auth_check":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('auth_check','blocked'); END;
  BEGIN INSERT INTO mobility_blocks (vehicle_id, owner_id, start_date, end_date) VALUES (vr, R, current_date, current_date); out := out || '{"direct_insert":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('direct_insert','blocked'); END;
  BEGIN PERFORM admin_mobility_safety(); out := out || '{"r_admin_safety":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('r_admin_safety','blocked'); END;
  RESET ROLE;
  RAISE EXCEPTION 'RESULT %', out;
END $t$;
