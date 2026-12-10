-- Delivery tariff (since lot 15): 550 F/km by moto (150 F MIYASHI), a ceiling that night/out-of-town surcharges never exceed,
-- other vehicles in proportion; vehicle suggested from the items. Values are read from delivery_tariffs so admin changes keep it valid.
DO $$
DECLARE se uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); r jsonb; t record; log text := '';
  p_small uuid; p_big uuid; a_town uuid; a_far uuid; o uuid; cat uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (se, 'l11s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu, 'l11b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO user_roles (user_id, role) VALUES (se, 'seller');
  INSERT INTO shops (owner_id, name, slug, city, lat, lng) VALUES (se, 'Boutique L11', 'boutique-l11-' || left(se::text, 6), 'Lomé', 6.1319, 1.2228);
  INSERT INTO products (seller_id, title, price, stock, is_active, ship_size, weight_kg) VALUES (se, 'Bijou L11', 5000, 50, true, 'enveloppe', 0.1) RETURNING id INTO p_small;
  INSERT INTO products (seller_id, title, price, stock, is_active, ship_size, weight_kg) VALUES (se, 'Armoire L11', 90000, 5, true, 'encombrant', 80) RETURNING id INTO p_big;
  INSERT INTO addresses (user_id, label, country, city, district, lat, lng) VALUES (bu, 'Maison', 'TG', 'Lomé', 'Agoè', 6.2186, 1.2128) RETURNING id INTO a_town;
  INSERT INTO addresses (user_id, label, country, city, lat, lng) VALUES (bu, 'Kpalimé', 'TG', 'Kpalimé', 6.9, 0.6333) RETURNING id INTO a_far;

  -- Tariff
  SELECT * INTO t FROM delivery_tariff(10, 'moto', false, false);
  log := log || ' moto_town=' || CASE WHEN t.total = 10 * (SELECT per_km FROM delivery_tariffs WHERE vehicle = 'moto')
    AND t.commission = 10 * (SELECT platform_per_km FROM delivery_tariffs WHERE vehicle = 'moto') THEN 'ok' ELSE 'NO(' || t.total || '/' || t.commission || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'moto', true, true);
  log := log || ' moto_out_night_capped=' || CASE WHEN t.total <= 10 * (SELECT COALESCE(max_per_km, per_km * 4) FROM delivery_tariffs WHERE vehicle = 'moto')
    AND t.total >= 10 * (SELECT per_km FROM delivery_tariffs WHERE vehicle = 'moto') THEN 'ok' ELSE 'NO(' || t.total || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'camionnette', false, false);
  log := log || ' by_vehicle=' || CASE WHEN t.total > 10 * (SELECT per_km FROM delivery_tariffs WHERE vehicle = 'moto') THEN 'ok' ELSE 'NO' END;

  -- In town / out of town
  log := log || ' be_agoe_same_city=' || CASE WHEN NOT delivery_out_of_city('Bè, Lomé', NULL, NULL, 'Agoè', NULL, NULL) THEN 'ok' ELSE 'NO' END;
  log := log || ' lome_kpalime_out=' || CASE WHEN delivery_out_of_city('Lomé', NULL, NULL, 'Kpalimé', NULL, NULL) THEN 'ok' ELSE 'NO' END;
  log := log || ' gps_only_out=' || CASE WHEN delivery_out_of_city(NULL, 6.13, 1.22, NULL, 6.90, 0.63) THEN 'ok' ELSE 'NO' END;

  -- Vehicle suggestion
  r := suggest_delivery_vehicle(jsonb_build_array(jsonb_build_object('product_id', p_small, 'quantity', 3)));
  log := log || ' suggest_moto=' || CASE WHEN r->>'vehicle' = 'moto' THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := suggest_delivery_vehicle(jsonb_build_array(jsonb_build_object('product_id', p_big, 'quantity', 1)));
  log := log || ' suggest_big=' || CASE WHEN r->>'vehicle' IN ('tricycle','camionnette') THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := suggest_delivery_vehicle(jsonb_build_array(jsonb_build_object('product_id', p_small, 'quantity', 400)));
  log := log || ' suggest_quantity=' || CASE WHEN r->>'vehicle' <> 'moto' THEN 'ok' ELSE 'NO(' || r::text || ')' END;

  -- Buyer quotes
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := quote_delivery(se, a_town, NULL, jsonb_build_array(jsonb_build_object('product_id', p_small, 'quantity', 1)));
  log := log || ' quote_town=' || CASE WHEN r->>'vehicle' = 'moto' AND NOT (r->>'out_of_city')::boolean AND (r->>'per_km')::numeric >= (SELECT per_km FROM delivery_tariffs WHERE vehicle = 'moto')
    AND abs((r->>'price')::numeric - (r->>'distance_km')::numeric * (r->>'per_km')::numeric) <= 1 AND jsonb_array_length(r->'options') = 4 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := quote_delivery(se, a_far, 'moto', NULL);
  log := log || ' quote_far=' || CASE WHEN (r->>'out_of_city')::boolean AND (r->>'per_km')::numeric <= (SELECT COALESCE(max_per_km, per_km * 4) FROM delivery_tariffs WHERE vehicle = 'moto') THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := quote_parcel('Bè, Lomé', 'Kpalimé', 'moto');
  log := log || ' parcel_far=' || CASE WHEN (r->>'out_of_city')::boolean AND abs((r->>'price')::numeric - (r->>'distance_km')::numeric * (r->>'per_km')::numeric) <= 1 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := quote_parcel('Bè, Lomé', 'Tokoin, Lomé', 'moto');
  log := log || ' parcel_town=' || CASE WHEN NOT (r->>'out_of_city')::boolean AND abs((r->>'commission')::numeric - (r->>'distance_km')::numeric * (SELECT platform_per_km FROM delivery_tariffs WHERE vehicle = 'moto')) <= 1 THEN 'ok' ELSE 'NO(' || r::text || ')' END;

  -- Driver requested for an order of the wardrobe: vehicle suggested, tariff out of town, MIYASHI share recorded
  RESET ROLE;
  INSERT INTO orders (buyer_id, seller_id, product_id, quantity, unit_price, total_price, status, payment_status, address_id, shipping_address, fulfillment_method)
  VALUES (bu, se, p_big, 1, 90000, 90000, 'confirmed', 'paid', a_far, 'Kpalimé', 'delivery') RETURNING id INTO o;
  UPDATE wallets SET balance = 500000 WHERE user_id = bu;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := request_driver(o);
  RESET ROLE;
  log := log || ' request_driver=' || CASE WHEN r->>'vehicle' <> 'moto' AND (r->>'out_of_city')::boolean
    AND abs((SELECT commission FROM delivery_requests WHERE id = (r->>'delivery_id')::uuid) - (r->>'distance_km')::numeric * (SELECT platform_per_km FROM delivery_tariffs WHERE vehicle = r->>'vehicle')) <= 1 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
