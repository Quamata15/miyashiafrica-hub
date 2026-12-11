-- New spaces (Conducteur, Restaurateur, Immobilier): opened like the others, required to create a restaurant,
-- a property listing or a vehicle, conflicts refused, closing blocked while work is in progress, page studio.
-- One transaction, always rolled back by the final RAISE. Any "=NO" in the result is a failure.
DO $$
DECLARE a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); r jsonb; log text := ''; msg text; pl uuid; it uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (a, 'sp4a@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (b, 'sp4b@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());

  -- Without the space, nothing can be created (through the RPCs or directly)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role','authenticated')::text, true);
  BEGIN PERFORM food_save_place(jsonb_build_object('name', 'Chez Test', 'kind', 'maquis', 'city', 'Lomé', 'address', 'Bè Kpota')); log := log || ' food_without=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' food_without=' || CASE WHEN msg LIKE '%Restaurateur%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO mobility_vehicles (owner_id, kind, city) VALUES (a, 'moto', 'Lomé'); log := log || ' vehicle_without=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' vehicle_without=ok'; END;
  BEGIN INSERT INTO re_agencies (owner_id, name, slug, city) VALUES (a, 'Agence Test', 'agence-test-sp4', 'Lomé'); log := log || ' agency_without=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' agency_without=ok'; END;
  RESET ROLE;

  -- Options list the 8 professional spaces and the limit of 4
  r := get_space_options();
  log := log || ' options=' || CASE WHEN jsonb_array_length(r -> 'roles') = 8 AND (r ->> 'limit')::int = 4 THEN 'ok' ELSE 'NO' END;

  -- Restaurateur + Vendeur + Immobilier + Conducteur combine; Freelance and Livreur are refused next to Restaurateur
  PERFORM assign_own_role('restaurateur'); PERFORM assign_own_role('seller'); PERFORM assign_own_role('immobilier'); PERFORM assign_own_role('chauffeur');
  log := log || ' four=' || CASE WHEN (SELECT count(*) FROM user_roles WHERE user_id = a AND role <> 'buyer') = 4 THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role','authenticated')::text, true);
  PERFORM assign_own_role('restaurateur');
  BEGIN PERFORM assign_own_role('freelance'); log := log || ' resto_freelance=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' resto_freelance=' || CASE WHEN msg LIKE '%compatible%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;
  BEGIN PERFORM register_driver('Lomé', 'moto'); log := log || ' resto_driver=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' resto_driver=ok'; END;
  r := get_space_options();
  log := log || ' reason_shown=' || CASE WHEN (SELECT x ->> 'reason' FROM jsonb_array_elements(r -> 'roles') x WHERE x ->> 'role' = 'freelance') LIKE 'Incompatible%' THEN 'ok' ELSE 'NO' END;

  -- With the space: the restaurant is created, its page is customised, prices move in one go
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role','authenticated')::text, true);
  r := food_save_place(jsonb_build_object('name', 'Chez Test', 'kind', 'maquis', 'city', 'Lomé', 'address', 'Bè Kpota'));
  pl := (r ->> 'id')::uuid; log := log || ' food_with=' || CASE WHEN pl IS NOT NULL THEN 'ok' ELSE 'NO' END;
  r := food_save_page(pl, jsonb_build_object('theme', 'kente', 'tagline', 'Le braisé du quartier', 'announcement', 'Ouvert le dimanche', 'layout', 'photos', 'story', 'Depuis 1998.'));
  log := log || ' page_saved=' || CASE WHEN (SELECT page ->> 'theme' FROM food_places WHERE id = pl) = 'kente' THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM food_save_page(pl, jsonb_build_object('theme', 'kente', 'tagline', 'Appelez le 90 00 00 00')); log := log || ' page_contact=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' page_contact=ok'; END;
  BEGIN PERFORM food_save_page(pl, jsonb_build_object('theme', '<script>')); log := log || ' page_theme_check=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' page_theme_check=ok'; END;
  INSERT INTO food_items (place_id, name, price) VALUES (pl, 'Poisson braisé', 3400) RETURNING id INTO it;
  r := food_bulk_price(pl, 10, 50, NULL);
  log := log || ' bulk=' || CASE WHEN (SELECT price FROM food_items WHERE id = it) = 3750 AND (r ->> 'changed')::int = 1 THEN 'ok' ELSE 'NO(' || (SELECT price FROM food_items WHERE id = it) || ')' END;
  log := log || ' public_page=' || CASE WHEN (SELECT food_place_public(pl::text) -> 'page' ->> 'tagline') = 'Le braisé du quartier' OR (SELECT status FROM food_places WHERE id = pl) <> 'published' THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role','authenticated')::text, true);
  BEGIN PERFORM food_save_page(pl, jsonb_build_object('theme', 'indigo')); log := log || ' page_foreign=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' page_foreign=ok'; END;
  BEGIN PERFORM food_bulk_price(pl, 50, 50, NULL); log := log || ' bulk_foreign=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' bulk_foreign=ok'; END;

  -- Real-estate agency page
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role','authenticated')::text, true);
  r := re_save_agency(jsonb_build_object('name', 'Agence Soleil', 'city', 'Lomé', 'country', 'TG', 'description', 'Location et vente à Lomé depuis dix ans.'));
  r := re_save_page(jsonb_build_object('theme', 'indigo', 'tagline', 'Votre clé à Lomé', 'announcement', 'Nouveaux studios à Agoè', 'layout', 'grille'));
  log := log || ' re_page=' || CASE WHEN (SELECT page ->> 'tagline' FROM re_agencies WHERE owner_id = a) = 'Votre clé à Lomé' THEN 'ok' ELSE 'NO' END;

  -- Closing: the restaurant goes on pause, cannot close with an order in the kitchen
  INSERT INTO food_orders (ref, place_id, customer_id, mode, status, payment_status, items, subtotal, pickup_code) VALUES ('R-TST1', pl, b, 'emporter', 'preparing', 'held', '[]', 3750, '1234');
  BEGIN PERFORM deactivate_own_role('restaurateur'); log := log || ' close_busy=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' close_busy=ok'; END;
  UPDATE food_orders SET status = 'completed' WHERE place_id = pl;
  PERFORM deactivate_own_role('restaurateur');
  log := log || ' paused=' || CASE WHEN (SELECT paused FROM food_places WHERE id = pl) THEN 'ok' ELSE 'NO' END;

  RAISE EXCEPTION 'RESULT:%', log;
END $$;
