-- Without the Restaurateur, Immobilier or Conducteur space an account can only browse: it cannot offer anything.
-- Rows are seeded as the database owner, then each action is tried as the user. One transaction, rolled back.
-- Any "=NO" in the result is a failure.
DO $$
DECLARE o uuid := gen_random_uuid(); u uuid := gen_random_uuid(); r uuid := gen_random_uuid();
  pl uuid; it uuid; li uuid; ag uuid; ve uuid; ma uuid; tr uuid; log text := ''; msg text;
  claims_o text; claims_u text;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (o, 'sg-o@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (u, 'sg-u@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (r, 'sg-r@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());
  claims_o := jsonb_build_object('sub', o, 'role', 'authenticated')::text;
  claims_u := jsonb_build_object('sub', u, 'role', 'authenticated')::text;

  -- Seed: o holds the three spaces and has a restaurant, a listing, an agency, a vehicle and a rental agency.
  INSERT INTO user_roles (user_id, role) VALUES (o, 'restaurateur'), (o, 'immobilier'), (o, 'chauffeur');
  INSERT INTO food_places (owner_id, slug, name, city, address) VALUES (o, 'sg-test-resto', 'Resto test', 'Lomé', 'Rue du marché') RETURNING id INTO pl;
  INSERT INTO food_items (place_id, name, price) VALUES (pl, 'Riz au gras', 1500) RETURNING id INTO it;
  INSERT INTO re_listings (owner_id, transaction, property_type, title, description, city, district, price, status)
  VALUES (o, 'rent', 'apartment', 'Appartement test 3 pièces', 'Appartement de test pour les règles des espaces, proche du marché.', 'Lomé', 'Bè', 100000, 'published') RETURNING id INTO li;
  INSERT INTO re_agencies (owner_id, name, slug, city) VALUES (o, 'Agence test', 'sg-test-agence', 'Lomé') RETURNING id INTO ag;
  INSERT INTO mobility_vehicles (owner_id, kind, make, plate, city) VALUES (o, 'zem', 'Haojue', 'TG-SG-01', 'Lomé') RETURNING id INTO ve;
  INSERT INTO mobility_agencies (owner_id, name, slug, city) VALUES (o, 'Location test', 'sg-test-location', 'Lomé') RETURNING id INTO ma;

  -- u has no space: everything that offers is refused
  PERFORM set_config('request.jwt.claims', claims_u, true);
  BEGIN INSERT INTO food_places (owner_id, slug, name, city, address) VALUES (u, 'sg-u-resto', 'Resto u', 'Lomé', 'Rue'); log := log || ' u_resto=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' u_resto=ok'; END;
  BEGIN INSERT INTO re_listings (owner_id, transaction, property_type, title, description, city, district, price)
    VALUES (u, 'rent', 'studio', 'Studio test meublé', 'Studio de test pour les règles des espaces, proche du marché.', 'Lomé', 'Bè', 50000); log := log || ' u_listing=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' u_listing=ok'; END;
  BEGIN INSERT INTO mobility_vehicles (owner_id, kind, make, plate, city) VALUES (u, 'zem', 'Haojue', 'TG-SG-02', 'Lomé'); log := log || ' u_vehicle=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' u_vehicle=ok'; END;
  BEGIN INSERT INTO re_agency_members (agency_id, user_id) VALUES (ag, u); log := log || ' u_agent=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' u_agent=' || CASE WHEN msg LIKE '%espace Immobilier%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  BEGIN INSERT INTO mobility_agency_drivers (agency_id, driver_id) VALUES (ma, u); log := log || ' u_fleet_driver=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' u_fleet_driver=' || CASE WHEN msg LIKE '%espace Conducteur%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  INSERT INTO mobility_trips (rider_id, kind, service, pickup_address, price, payment_mode, status) VALUES (r, 'zem', 'point_to_point', 'Bè test', 300, 'wallet', 'open') RETURNING id INTO tr;
  BEGIN UPDATE mobility_trips SET provider_id = u, status = 'accepted' WHERE id = tr; log := log || ' u_take_trip=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' u_take_trip=' || CASE WHEN msg LIKE '%espace Conducteur%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  -- browsing stays open to everyone
  log := log || ' u_browse=' || CASE WHEN EXISTS (SELECT 1 FROM food_items WHERE id = it) AND EXISTS (SELECT 1 FROM re_listings WHERE id = li) THEN 'ok' ELSE 'NO' END;

  -- o, with the spaces, can do all of it
  PERFORM set_config('request.jwt.claims', claims_o, true);
  BEGIN INSERT INTO food_specials (place_id, day, name, price) VALUES (pl, current_date, 'Poisson braisé', 2500); log := log || ' o_special=ok';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' o_special=NO(' || msg || ')'; END;
  BEGIN UPDATE mobility_vehicles SET is_available = true WHERE id = ve; log := log || ' o_online=ok';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' o_online=NO(' || msg || ')'; END;
  BEGIN UPDATE mobility_trips SET provider_id = o, vehicle_id = ve, status = 'accepted' WHERE id = tr; log := log || ' o_take_trip=ok';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' o_take_trip=NO(' || msg || ')'; END;
  UPDATE mobility_trips SET status = 'completed', completed_at = now() WHERE id = tr;

  -- o closes the three spaces: offers pause, and coming back requires the space again
  DELETE FROM user_roles WHERE user_id = o AND role IN ('restaurateur', 'immobilier', 'chauffeur');
  log := log || ' paused=' || CASE WHEN (SELECT paused FROM food_places WHERE id = pl) AND (SELECT status FROM re_listings WHERE id = li) = 'paused'
    AND NOT (SELECT is_available FROM mobility_vehicles WHERE id = ve) THEN 'ok' ELSE 'NO' END;
  BEGIN INSERT INTO food_items (place_id, name, price) VALUES (pl, 'Attiéké', 1000); log := log || ' closed_new_dish=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' closed_new_dish=' || CASE WHEN msg LIKE '%espace Restaurateur%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  BEGIN INSERT INTO food_specials (place_id, day, name, price) VALUES (pl, current_date + 1, 'Foufou', 2000); log := log || ' closed_special=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' closed_special=ok'; END;
  UPDATE food_items SET available = false WHERE id = it;  -- taking a dish off the menu stays allowed
  BEGIN UPDATE food_items SET available = true WHERE id = it; log := log || ' closed_dish_back=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' closed_dish_back=ok'; END;
  BEGIN UPDATE food_places SET paused = false WHERE id = pl; log := log || ' closed_reopen=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' closed_reopen=ok'; END;
  BEGIN UPDATE re_listings SET status = 'published' WHERE id = li; log := log || ' closed_republish=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' closed_republish=ok'; END;
  UPDATE re_listings SET status = 'archived' WHERE id = li;  -- winding down stays allowed
  log := log || ' wind_down=' || CASE WHEN (SELECT status FROM re_listings WHERE id = li) = 'archived' THEN 'ok' ELSE 'NO' END;
  BEGIN UPDATE mobility_vehicles SET is_available = true WHERE id = ve; log := log || ' closed_online=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' closed_online=ok'; END;

  -- With the space back, everything opens again
  INSERT INTO user_roles (user_id, role) VALUES (o, 'restaurateur');
  BEGIN UPDATE food_places SET paused = false WHERE id = pl; log := log || ' reopened=ok';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' reopened=NO(' || msg || ')'; END;

  RAISE EXCEPTION 'RESULT:%', log;
END $$;
