-- Whoever sells does not deliver; a shop builds its own team of MIYASHI couriers and hands them deliveries.
-- One transaction, always rolled back by the final RAISE. Any "=NO" in the result is a failure.
DO $$
DECLARE s uuid := gen_random_uuid(); c uuid := gen_random_uuid(); x uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  r jsonb; log text := ''; msg text; v_code text; d uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (s, 'hc-s@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (c, 'hc-c@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (x, 'hc-x@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (b, 'hc-b@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());

  -- The seller cannot become a courier
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role','authenticated')::text, true);
  PERFORM assign_own_role('seller');
  BEGIN PERFORM register_driver('Lomé', 'moto'); log := log || ' seller_driver=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' seller_driver=ok'; END;
  BEGIN PERFORM assign_own_role('driver'); log := log || ' seller_driver_role=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' seller_driver_role=ok'; END;
  v_code := courier_team_code() ->> 'code';
  log := log || ' code=' || CASE WHEN v_code LIKE 'L-%' THEN 'ok' ELSE 'NO' END;

  -- A courier joins with the code, and then cannot open a shop (same rule for them)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role','authenticated')::text, true);
  BEGIN PERFORM courier_join(v_code); log := log || ' join_without_space=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' join_without_space=ok'; END;
  INSERT INTO user_roles (user_id, role) VALUES (c, 'driver');
  INSERT INTO driver_profiles (user_id, zone, vehicle_type, is_available, photo_url) VALUES (c, 'Lomé', 'moto', false, 'https://x.test/p.jpg');
  r := courier_join(v_code);
  log := log || ' join=' || CASE WHEN r ->> 'success' = 'true' THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM assign_own_role('seller'); log := log || ' courier_seller=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' courier_seller=ok'; END;
  BEGIN PERFORM assign_own_role('restaurateur'); log := log || ' courier_resto=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' courier_resto=ok'; END;
  log := log || ' teams=' || CASE WHEN jsonb_array_length(courier_team() -> 'teams') = 1 THEN 'ok' ELSE 'NO' END;

  -- The seller sees the courier and hands them a pending delivery
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role','authenticated')::text, true);
  r := courier_team();
  log := log || ' couriers=' || CASE WHEN jsonb_array_length(r -> 'couriers') = 1 THEN 'ok' ELSE 'NO' END;
  INSERT INTO parcels (sender_id, description, pickup_address, dropoff_address) VALUES (b, 'Colis test', 'Boutique du marché, Lomé', 'Quartier Bè Kpota, Lomé') RETURNING id INTO d;
  INSERT INTO delivery_requests (parcel_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission, total_delivery_price, delivery_address)
  VALUES (d, b, s, 'pending', 'moto', 3, 1500, 150, 1650, 'Bè') RETURNING id INTO d;
  BEGIN UPDATE delivery_requests SET driver_id = s WHERE id = d; log := log || ' self_deliver=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' self_deliver=ok'; END;
  BEGIN PERFORM assign_house_courier(d, x); log := log || ' assign_stranger=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' assign_stranger=ok'; END;
  PERFORM assign_house_courier(d, c);
  log := log || ' assigned=' || CASE WHEN (SELECT driver_id FROM delivery_requests WHERE id = d) = c THEN 'ok' ELSE 'NO' END;
  log := log || ' notified=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = c AND data ->> 'link' LIKE '/dashboard?espace=livreur&course=%') THEN 'ok' ELSE 'NO' END;

  -- A stranger cannot hand out the seller's deliveries
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', x, 'role','authenticated')::text, true);
  BEGIN PERFORM assign_house_courier(d, c); log := log || ' assign_foreign=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' assign_foreign=ok'; END;
  BEGIN PERFORM courier_team_remove(s, c); log := log || ' remove_foreign=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' remove_foreign=ok'; END;

  -- Removing the courier gives the pending delivery back
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role','authenticated')::text, true);
  PERFORM courier_team_remove(s, c);
  log := log || ' removed=' || CASE WHEN (SELECT driver_id FROM delivery_requests WHERE id = d) IS NULL AND NOT is_house_courier(s, c) THEN 'ok' ELSE 'NO' END;

  -- Row security: a stranger reads nothing of the team
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', x, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  log := log || ' rls=' || CASE WHEN (SELECT count(*) FROM house_couriers) = 0 THEN 'ok' ELSE 'NO' END;
  BEGIN INSERT INTO house_couriers (owner_id, courier_id) VALUES (s, x); log := log || ' direct_insert=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' direct_insert=ok'; END;
  RESET ROLE;

  RAISE EXCEPTION 'RESULT %', to_jsonb(btrim(log));
END $$;
