-- Lot 17: transport spaces. Rental company with drivers, agency driver rides split in the app, rental with driver,
-- check-in / check-out reports signed by the customer, maintenance, favourite places, the three dashboards. Rolled back.
DO $t$
DECLARE OW uuid := gen_random_uuid(); DR uuid := gen_random_uuid(); RI uuid := gen_random_uuid(); XX uuid := gen_random_uuid();
  A uuid := (SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1);
  out jsonb := '{}'; j jsonb; ag uuid; code text; vc uuid; vr uuid; tid uuid; rid uuid; b_ow numeric; b_dr numeric; price numeric; comm numeric; share numeric;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (OW, 'l17ow_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (DR, 'l17dr_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (RI, 'l17ri_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (XX, 'l17xx_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  UPDATE wallets SET balance = 200000 WHERE user_id = RI;
  -- the rental company and its driver hold the Conducteur space (offering needs it)
  INSERT INTO user_roles (user_id, role) VALUES (OW, 'chauffeur'), (DR, 'chauffeur') ON CONFLICT DO NOTHING;

  -- Agency created by the owner, checked by MIYASHI
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := save_mobility_agency('{"name":"Lomé Auto Location","city":"Lomé","description":"Appelez le 90 00 00 00 ou wa.me/22890000000","license_number":"AG-77","default_driver_share":40}'::jsonb);
  ag := (j->>'id')::uuid;
  out := out || jsonb_build_object('agency_pending', CASE WHEN j->>'status' = 'pending' THEN 'ok' ELSE 'NO' END,
    'contacts_masked', CASE WHEN (j->>'masked')::boolean AND (SELECT description FROM mobility_agencies WHERE id = ag) !~ '90 00 00 00' THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM agency_create_invite(); out := out || '{"invite_before_approval":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"invite_before_approval":"ok"}'; END;
  BEGIN PERFORM save_mobility_agency('{"name":"X","city":"Lomé","logo_url":"https://evil.example/x.png"}'::jsonb); out := out || '{"foreign_logo":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"foreign_logo":"ok"}'; END;
  vc := save_mobility_vehicle('{"kind":"car","make":"Toyota","model":"Yaris","plate":"TG-1717-AA","city":"Lomé"}'::jsonb);
  vr := save_mobility_vehicle('{"kind":"rental","make":"Toyota","model":"Prado","plate":"TG-1717-BB","city":"Lomé","with_driver":true,"self_drive":false,"price_per_day_driver":40000,"deposit":30000}'::jsonb);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM admin_review_agency(ag, 'approved', NULL); out := out || '{"stranger_approves":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_approves":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal1')::text, true);
  BEGIN PERFORM admin_review_agency(ag, 'approved', NULL); out := out || '{"admin_without_2fa":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"admin_without_2fa":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal2')::text, true);
  PERFORM admin_review_agency(ag, 'approved', 'ok');
  PERFORM admin_review_vehicle(vc, 'approved', NULL); PERFORM admin_review_vehicle(vr, 'approved', NULL);
  out := out || jsonb_build_object('admin_list', CASE WHEN admin_mobility_agencies() @> jsonb_build_array(jsonb_build_object('id', ag)) THEN 'ok' ELSE 'NO' END);

  -- Public page: no licence, no review note, booking only in the app
  PERFORM set_config('request.jwt.claims', '{}', true);
  j := mobility_agency_public((SELECT slug FROM mobility_agencies WHERE id = ag));
  out := out || jsonb_build_object('public_page', CASE WHEN (j->>'found')::boolean AND j->'license_number' IS NULL AND j->'review_note' IS NULL AND jsonb_array_length(j->'vehicles') = 2 THEN 'ok' ELSE 'NO(' || j::text || ')' END,
    'anon_no_fleet_space', CASE WHEN has_function_privilege('anon', 'public.mobility_fleet_space()', 'EXECUTE') THEN 'NO' ELSE 'ok' END,
    'internal_split_hidden', CASE WHEN has_function_privilege('authenticated', 'public._mobility_fleet_split(public.mobility_trips, numeric)', 'EXECUTE') THEN 'NO' ELSE 'ok' END);

  -- Invite, join, assign a vehicle
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  code := agency_create_invite()->>'code';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  BEGIN PERFORM join_agency('WRONGCODE'); out := out || '{"bad_code":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"bad_code":"ok"}'; END;
  j := join_agency(code);
  out := out || jsonb_build_object('joined', CASE WHEN (j->>'share_pct')::numeric = 40 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM join_agency(code); out := out || '{"code_reuse":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"code_reuse":"ok"}'; END;
  BEGIN PERFORM agency_update_driver(DR, vc, 90); out := out || '{"stranger_assigns":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_assigns":"ok"}'; END;
  BEGIN PERFORM set_mobility_presence(vc, true, 6.13, 1.22); out := out || '{"stranger_drives":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_drives":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  BEGIN PERFORM agency_update_driver(DR, vc, 140); out := out || '{"share_over_100":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"share_over_100":"ok"}'; END;
  PERFORM agency_update_driver(DR, vc, 40);
  BEGIN PERFORM set_mobility_presence(vc, true, 6.13, 1.22); out := out || '{"owner_cant_take_driver_car":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"owner_cant_take_driver_car":"ok"}'; END;

  -- The agency driver goes online with the agency car and takes a ride paid in the app
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  PERFORM set_mobility_presence(vc, true, 6.13, 1.22);
  out := out || jsonb_build_object('driver_sees_car', CASE WHEN (SELECT count(*) FROM jsonb_array_elements(my_mobility()->'vehicles') e WHERE e->>'assigned_from' = 'Lomé Auto Location') = 1 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', RI, 'role','authenticated')::text, true);
  j := request_mobility('{"kind":"car","pickup_address":"Bè, Lomé","pickup_lat":6.13,"pickup_lng":1.23,"dropoff_address":"Tokoin, Lomé","dropoff_lat":6.17,"dropoff_lng":1.21,"payment_mode":"wallet"}'::jsonb);
  tid := COALESCE((j->>'trip_id')::uuid, (j->>'id')::uuid);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  out := out || jsonb_build_object('driver_sees_request', CASE WHEN mobility_open_requests() @> jsonb_build_array(jsonb_build_object('id', tid)) THEN 'ok' ELSE 'NO' END);
  PERFORM accept_mobility(tid, NULL);
  PERFORM advance_mobility(tid, 'arrived'); PERFORM advance_mobility(tid, 'start'); PERFORM advance_mobility(tid, 'complete');
  SELECT m.price, m.commission, m.fleet_share INTO price, comm, share FROM mobility_trips m WHERE m.id = tid;
  out := out || jsonb_build_object('ride_split', CASE WHEN share = round((price - comm) * 0.60)
      AND (SELECT balance FROM wallets WHERE user_id = DR) = price - comm - share AND (SELECT balance FROM wallets WHERE user_id = OW) = share THEN 'ok'
      ELSE 'NO(' || price || '/' || comm || '/' || share || '/' || (SELECT balance FROM wallets WHERE user_id = DR) || '/' || (SELECT balance FROM wallets WHERE user_id = OW) || ')' END,
    'commission_on_owner_rate', CASE WHEN (SELECT commission_pct FROM mobility_trips WHERE id = tid) = mobility_commission_pct(OW, 'car') THEN 'ok' ELSE 'NO' END);
  j := mobility_driver_space();
  out := out || jsonb_build_object('driver_space', CASE WHEN (j->'earnings'->>'today')::numeric = price - comm - share AND j->'agency'->>'name' = 'Lomé Auto Location'
      AND (j->'stats'->>'trips_total')::int = 1 AND jsonb_array_length(j->'by_day') = 14 THEN 'ok' ELSE 'NO(' || (j->'earnings')::text || ')' END);
  PERFORM set_mobility_presence(vc, false, NULL, NULL);

  -- Rental with driver: owner accepts, assigns his driver, check-in / check-out signed by the customer
  PERFORM set_config('request.jwt.claims', json_build_object('sub', RI, 'role','authenticated')::text, true);
  j := request_mobility(jsonb_build_object('kind','rental','vehicle_id',vr,'with_driver',true,'start_at',now()+interval '1 hour','end_at',now()+interval '1 day 1 hour',
    'pickup_address','Bè, Lomé','payment_mode','wallet'));
  rid := COALESCE((j->>'trip_id')::uuid, (j->>'id')::uuid);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM accept_mobility(rid, NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM assign_rental_driver(rid, XX); out := out || '{"stranger_assigns_rental":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_assigns_rental":"ok"}'; END;
  BEGIN PERFORM mobility_trip_inspections(rid); out := out || '{"stranger_reads_report":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_reads_report":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  BEGIN PERFORM assign_rental_driver(rid, XX); out := out || '{"outsider_driver":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"outsider_driver":"ok"}'; END;
  PERFORM assign_rental_driver(rid, DR);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  out := out || jsonb_build_object('mission_listed', CASE WHEN jsonb_array_length(mobility_driver_space()->'missions') = 1 THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM save_mobility_inspection(rid, 'pickup', 1000, 80, ARRAY['https://evil.example/a.jpg'], NULL); out := out || '{"foreign_photo":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"foreign_photo":"ok"}'; END;
  PERFORM save_mobility_inspection(rid, 'pickup', 1000, 80, ARRAY['https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/product-media/' || DR || '/a.jpg'], 'Rayure porte arrière');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', RI, 'role','authenticated')::text, true);
  out := out || jsonb_build_object('rider_has_to_sign', CASE WHEN (SELECT (e->>'to_sign')::boolean FROM jsonb_array_elements(mobility_rider_space()->'upcoming') e WHERE e->>'id' = rid::text) THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM sign_mobility_inspection(rid, 'pickup', false, ''); out := out || '{"refusal_needs_reason":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"refusal_needs_reason":"ok"}'; END;
  PERFORM sign_mobility_inspection(rid, 'pickup', true, NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  BEGIN PERFORM save_mobility_inspection(rid, 'pickup', 900, 80, '{}', NULL); out := out || '{"signed_locked":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"signed_locked":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM advance_mobility(rid, 'start');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  BEGIN PERFORM save_mobility_inspection(rid, 'return', 500, 60, '{}', NULL); out := out || '{"km_goes_back":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"km_goes_back":"ok"}'; END;
  PERFORM save_mobility_inspection(rid, 'return', 1180, 60, '{}', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', RI, 'role','authenticated')::text, true);
  PERFORM sign_mobility_inspection(rid, 'return', true, NULL);
  out := out || jsonb_build_object('reports', CASE WHEN jsonb_array_length(mobility_trip_inspections(rid)) = 2 THEN 'ok' ELSE 'NO' END);
  b_ow := (SELECT balance FROM wallets WHERE user_id = OW); b_dr := (SELECT balance FROM wallets WHERE user_id = DR);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM advance_mobility(rid, 'complete');
  SELECT m.price, m.commission, m.fleet_share INTO price, comm, share FROM mobility_trips m WHERE m.id = rid;
  out := out || jsonb_build_object('rental_driver_paid', CASE WHEN share = round((price - comm) * 0.40) AND (SELECT balance FROM wallets WHERE user_id = DR) = b_dr + share
      AND (SELECT balance FROM wallets WHERE user_id = OW) = b_ow + price - comm - share THEN 'ok' ELSE 'NO(' || price || '/' || comm || '/' || share || ')' END,
    'deposit_back', CASE WHEN (SELECT deposit_held FROM mobility_trips WHERE id = rid) = 0 THEN 'ok' ELSE 'NO' END);

  -- Maintenance, reminders, fleet dashboard
  PERFORM save_mobility_maintenance(jsonb_build_object('vehicle_id', vc, 'kind', 'vidange', 'km', 12000, 'cost', 25000, 'next_due_on', current_date + 3));
  BEGIN PERFORM save_mobility_maintenance(jsonb_build_object('vehicle_id', gen_random_uuid(), 'kind', 'vidange')); out := out || '{"foreign_vehicle_maint":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"foreign_vehicle_maint":"ok"}'; END;
  PERFORM remind_mobility_maintenance();
  out := out || jsonb_build_object('maintenance_reminded', CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = OW AND title LIKE 'Entretien%') THEN 'ok' ELSE 'NO' END);
  j := mobility_fleet_space();
  out := out || jsonb_build_object('fleet_space', CASE WHEN jsonb_array_length(j->'vehicles') = 2 AND jsonb_array_length(j->'drivers') = 1 AND jsonb_array_length(j->'revenue_months') = 6
      AND jsonb_array_length(j->'due_soon') = 1 AND (j->'drivers'->0->>'trips_month')::int = 2 THEN 'ok' ELSE 'NO(' || (j->'drivers')::text || ')' END);

  -- Individual: favourite places and dashboard
  PERFORM set_config('request.jwt.claims', json_build_object('sub', RI, 'role','authenticated')::text, true);
  PERFORM save_mobility_place('Maison', 'Bè Kpota, Lomé', 6.13, 1.24);
  PERFORM save_mobility_place('Maison', 'Bè Plage, Lomé', 6.12, 1.25);
  j := mobility_rider_space();
  out := out || jsonb_build_object('rider_space', CASE WHEN jsonb_array_length(j->'places') = 1 AND j->'places'->0->>'address' = 'Bè Plage, Lomé' AND (j->'spent'->>'trips')::int = 2 THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO mobility_places (user_id, label, address) VALUES (RI, 'X', 'Direct'); out := out || '{"places_direct_write":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"places_direct_write":"ok"}'; END;
  BEGIN UPDATE mobility_agency_drivers SET share_pct = 100 WHERE driver_id = DR; EXCEPTION WHEN others THEN NULL; END;
  out := out || jsonb_build_object('rider_cant_read_agency', CASE WHEN (SELECT count(*) FROM mobility_agencies WHERE id = ag) = 0 THEN 'ok' ELSE 'NO' END);
  RESET ROLE;
  out := out || jsonb_build_object('share_direct_write', CASE WHEN (SELECT share_pct FROM mobility_agency_drivers WHERE driver_id = DR AND status = 'active') = 40 THEN 'ok' ELSE 'NO' END);

  -- Driver leaves; ledger stays balanced
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DR, 'role','authenticated')::text, true);
  PERFORM agency_remove_driver(NULL);
  out := out || jsonb_build_object('left_agency', CASE WHEN NOT EXISTS (SELECT 1 FROM mobility_agency_drivers WHERE driver_id = DR AND status = 'active') THEN 'ok' ELSE 'NO' END,
    'car_back_to_owner', CASE WHEN NOT public._may_drive(vc, DR) THEN 'ok' ELSE 'NO' END,
    'ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries le JOIN wallet_transactions w ON w.id = le.txn_id
      WHERE w.user_id IN (OW, DR, RI) GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) z),
    'fleet_rows', (SELECT count(*) FROM wallet_transactions WHERE user_id IN (OW, DR) AND type = 'fleet_share'));
  RAISE EXCEPTION 'RESULT %', out;
END $t$;
