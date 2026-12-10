-- Simple parcels, hand-over by agent code, countdown, km after pickup, tracking, mandatory driver photo.
DO $$
DECLARE se uuid := gen_random_uuid(); dv uuid := gen_random_uuid(); dv2 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
  bu uuid := gen_random_uuid(); sel uuid := gen_random_uuid();
  r jsonb; pid uuid; did uuid; code text; v numeric; log text := ''; pr uuid; o uuid; od uuid; bal numeric; tok text;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (se,  'l9e_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (dv,  'l9d_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (dv2, 'l9f_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (st,  'l9x_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu,  'l9b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (sel, 'l9s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  UPDATE profiles SET full_name = 'Kodjo Mensah' WHERE user_id = dv;
  INSERT INTO user_roles (user_id, role) VALUES (dv, 'driver'), (dv2, 'driver'), (sel, 'seller');
  INSERT INTO driver_profiles (user_id, zone, vehicle_type, license_number, is_available) VALUES (dv, 'Lomé', 'moto', 'L9', true), (dv2, 'Lomé', 'moto', 'L9B', true);
  log := log || ' agent_code=' || CASE WHEN (SELECT agent_code FROM driver_profiles WHERE user_id = dv) ~ '^[A-Z2-9]{6}$' THEN 'ok' ELSE 'NO' END;
  UPDATE wallets SET balance = 50000 WHERE user_id = se;

  -- Sender creates a parcel paid from the wallet
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', se, 'role','authenticated')::text, true);
  r := quote_parcel('Bè, Lomé', 'Agoè, Lomé', 'moto', 6.13, 1.24, 6.20, 1.20);
  log := log || ' quote=' || CASE WHEN (r->>'price')::numeric > 0 AND (r->>'exact')::boolean THEN 'ok' ELSE 'NO' END;
  r := create_parcel(jsonb_build_object('description', 'Documents', 'pickup_address', 'Bè, Lomé', 'pickup_lat', 6.13, 'pickup_lng', 1.24,
        'dropoff_address', 'Agoè, Lomé', 'dropoff_lat', 6.20, 'dropoff_lng', 1.20, 'recipient_name', 'Afi', 'recipient_phone', '+228 90 00 00 00',
        'payer', 'wallet', 'vehicle_type', 'moto'));
  pid := (r->>'parcel_id')::uuid; did := (r->>'delivery_id')::uuid; code := r->>'handover_code';
  SELECT balance INTO bal FROM wallets WHERE user_id = se;
  log := log || ' created=' || CASE WHEN pid IS NOT NULL AND bal = 50000 - (r->>'price')::numeric AND (SELECT fee_held FROM delivery_requests WHERE id = did) THEN 'ok' ELSE 'NO' END;
  SET LOCAL ROLE authenticated;
  log := log || ' sender_sees=' || CASE WHEN EXISTS (SELECT 1 FROM parcels WHERE id = pid) THEN 'ok' ELSE 'NO' END;
  BEGIN UPDATE parcels SET price = 1 WHERE id = pid; log := log || ' sender_cant_edit=' || CASE WHEN (SELECT price FROM parcels WHERE id = pid) > 1 THEN 'ok' ELSE 'NO' END;
  EXCEPTION WHEN OTHERS THEN log := log || ' sender_cant_edit=ok'; END;
  BEGIN UPDATE delivery_requests SET status = 'picked_up' WHERE id = did; log := log || ' direct_update_blocked=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' direct_update_blocked=ok'; END;
  RESET ROLE;

  -- Driver without photo cannot accept
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  BEGIN PERFORM accept_delivery(did); log := log || ' photo_required=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' photo_required=' || CASE WHEN SQLERRM LIKE '%photo%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END; END;
  BEGIN PERFORM set_driver_photo('https://evil.example/x.jpg'); log := log || ' bad_photo=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' bad_photo=ok'; END;
  r := set_driver_photo('https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/avatars/' || dv || '/driver.jpg');
  -- Driver cannot change his own code or balance
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE driver_profiles SET agent_code = 'AAAAAA' WHERE user_id = dv; log := log || ' code_locked=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' code_locked=ok'; END;
  BEGIN UPDATE driver_profiles SET commission_balance = -5 WHERE user_id = dv; log := log || ' balance_locked=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' balance_locked=ok'; END;
  RESET ROLE;
  r := accept_delivery(did);
  log := log || ' accepted=' || CASE WHEN (SELECT status FROM parcels WHERE id = pid) = 'accepted' THEN 'ok' ELSE 'NO' END;
  log := log || ' sender_told_once=' || CASE WHEN (SELECT count(*) FROM notifications WHERE user_id = se AND title LIKE 'Livreur trouvé%') = 1 THEN 'ok' ELSE 'NO' END;
  -- GPS before pickup: no km counted
  PERFORM update_driver_location(did, 6.10, 1.22);
  PERFORM update_driver_location(did, 6.13, 1.24);
  log := log || ' no_km_before_pickup=' || CASE WHEN (SELECT km_travelled FROM delivery_requests WHERE id = did) = 0 THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM submit_delivery_proof(did, did || '/p.jpg', NULL, code); log := log || ' proof_before_pickup=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' proof_before_pickup=ok'; END;

  -- Tracking from acceptance, for the sender
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', se, 'role','authenticated')::text, true);
  r := get_delivery_live(did);
  log := log || ' live_from_accept=' || CASE WHEN r->>'phase' = 'to_pickup' AND r->'driver' IS NOT NULL AND r->'driver_info'->>'first_name' = 'Kodjo' AND r->'driver_info'->>'agent_code' IS NULL THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', st, 'role','authenticated')::text, true);
  BEGIN PERFORM get_delivery_live(did); log := log || ' stranger_live=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_live=ok'; END;
  -- Stranger cannot hand over
  BEGIN PERFORM handover_to_driver(did, (SELECT agent_code FROM driver_profiles WHERE user_id = dv)); log := log || ' stranger_handover=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' stranger_handover=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', se, 'role','authenticated')::text, true);
  -- verify_agent lists the parcel to hand over to this driver
  r := verify_agent('MYS-DRV-' || (SELECT agent_code FROM driver_profiles WHERE user_id = dv));
  log := log || ' verify_agent=' || CASE WHEN (r->>'found')::boolean AND jsonb_array_length(r->'handovers') = 1 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  -- Wrong code: refused
  r := handover_to_driver(did, (SELECT agent_code FROM driver_profiles WHERE user_id = dv2));
  log := log || ' wrong_code=' || CASE WHEN NOT (r->>'success')::boolean AND (SELECT status FROM delivery_requests WHERE id = did) = 'accepted' THEN 'ok' ELSE 'NO' END;
  -- Right code (typed in lower case with the badge prefix)
  r := handover_to_driver(did, 'mys-drv-' || lower((SELECT agent_code FROM driver_profiles WHERE user_id = dv)));
  log := log || ' handover=' || CASE WHEN (r->>'success')::boolean AND (SELECT status FROM delivery_requests WHERE id = did) = 'picked_up'
    AND (SELECT status FROM parcels WHERE id = pid) = 'picked_up' THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' countdown=' || CASE WHEN (SELECT due_at FROM delivery_requests WHERE id = did) > now() + interval '19 minutes' THEN 'ok' ELSE 'NO' END;
  log := log || ' driver_gets_qr=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = dv AND data->>'link' = '/colis/' || (SELECT qr_token FROM parcels WHERE id = pid)) THEN 'ok' ELSE 'NO' END;
  -- Km counted after pickup only
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  PERFORM update_driver_location(did, 6.15, 1.23);
  PERFORM update_driver_location(did, 6.17, 1.22);
  SELECT km_travelled INTO v FROM delivery_requests WHERE id = did;
  log := log || ' km_after_pickup=' || CASE WHEN v BETWEEN 4 AND 6 THEN 'ok' ELSE 'NO(' || v || ')' END;
  PERFORM update_driver_location(did, 7.50, 1.22);  -- GPS jump ignored
  log := log || ' jump_ignored=' || CASE WHEN (SELECT km_travelled FROM delivery_requests WHERE id = did) = v THEN 'ok' ELSE 'NO' END;
  PERFORM update_driver_location(did, 6.17, 1.22);
  -- Driver page: recipient contact only now
  tok := (SELECT qr_token FROM parcels WHERE id = pid);
  r := scan_parcel(tok);
  log := log || ' driver_scan=' || CASE WHEN r->>'role' = 'driver' AND r->>'recipient_phone' IS NOT NULL AND r->>'kind' = 'parcel' THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  -- Public tracking link: no personal data
  r := track_parcel((SELECT track_token FROM parcels WHERE id = pid));
  log := log || ' public_track=' || CASE WHEN r->>'status' = 'picked_up' AND r->'driver' IS NOT NULL AND r::text NOT LIKE '%90 00%' AND r::text NOT LIKE '%Afi%' THEN 'ok' ELSE 'NO' END;
  -- Guest scan: status only
  PERFORM set_config('request.jwt.claims', '{}', true);
  r := scan_parcel(tok);
  log := log || ' guest_scan=' || CASE WHEN r->>'role' = 'guest' AND r::text NOT LIKE '%Agoè%' THEN 'ok' ELSE 'NO' END;
  -- Delivery with the recipient's code: driver paid
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  r := submit_delivery_proof(did, did || '/p.jpg', NULL, '000000');
  log := log || ' bad_recipient_code=' || CASE WHEN NOT (r->>'success')::boolean THEN 'ok' ELSE 'NO' END;
  r := submit_delivery_proof(did, did || '/p.jpg', NULL, code);
  log := log || ' delivered=' || CASE WHEN (r->>'success')::boolean AND (SELECT status FROM parcels WHERE id = pid) = 'delivered' THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' driver_paid=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = dv) = (SELECT total_delivery_price - commission FROM delivery_requests WHERE id = did) THEN 'ok' ELSE 'NO' END;

  -- No cash: a parcel paid in cash by the recipient is refused; a wallet parcel cancelled before acceptance is refunded
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', se, 'role','authenticated')::text, true);
  BEGIN PERFORM create_parcel(jsonb_build_object('description', 'Clés', 'pickup_address', 'Bè, Lomé', 'dropoff_address', 'Tokoin, Lomé',
        'recipient_name', 'Yao', 'recipient_phone', '90000001', 'payer', 'cash_recipient')); log := log || ' cash_parcel_refused=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' cash_parcel_refused=ok'; END;
  SELECT balance INTO bal FROM wallets WHERE user_id = se;
  r := create_parcel(jsonb_build_object('description', 'Clés', 'pickup_address', 'Bè, Lomé', 'dropoff_address', 'Tokoin, Lomé',
        'recipient_name', 'Yao', 'recipient_phone', '90000001', 'payer', 'wallet'));
  r := cancel_parcel((r->>'parcel_id')::uuid);
  log := log || ' cancel_refunded=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = se) = bal THEN 'ok' ELSE 'NO(' || (SELECT balance FROM wallets WHERE user_id = se) || '/' || bal || ')' END;
  BEGIN PERFORM create_parcel(jsonb_build_object('description', 'X', 'pickup_address', 'Bè', 'dropoff_address', 'Agoè', 'recipient_name', 'Yao', 'recipient_phone', '12'));
    log := log || ' validation=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' validation=ok'; END;

  -- Orders: course gets the shop as pickup point, seller hands over with the agent code
  INSERT INTO shops (owner_id, slug, name, city, lat, lng) VALUES (sel, 'l9-boutique', 'Boutique L9', 'Lomé', 6.14, 1.21);
  INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'Pagne L9', 8000, 5, true) RETURNING id INTO pr;
  UPDATE wallets SET balance = 100000 WHERE user_id = bu;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  o := (place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'app_on_delivery', 'shipping_address', 'Bè, Lomé'))->>'order_id')::uuid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  UPDATE orders SET status = 'confirmed' WHERE id = o;
  SELECT id INTO od FROM delivery_requests WHERE order_id = o;
  log := log || ' order_pickup_point=' || CASE WHEN (SELECT pickup_location->>'lat' FROM delivery_requests WHERE id = od) = '6.14' THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  r := accept_delivery(od);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := get_delivery_tracking(o);
  log := log || ' buyer_tracks_from_accept=' || CASE WHEN r->>'phase' = 'to_pickup' THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  r := handover_to_driver(od, (SELECT agent_code FROM driver_profiles WHERE user_id = dv));
  log := log || ' order_handover=' || CASE WHEN (r->>'success')::boolean AND (SELECT status FROM orders WHERE id = o) = 'shipped'
    AND EXISTS (SELECT 1 FROM shipping_labels WHERE order_id = o) AND r->>'qr_token' IS NOT NULL THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
