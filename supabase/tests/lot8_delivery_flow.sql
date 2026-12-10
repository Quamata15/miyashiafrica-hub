-- Deliveries really start: course opened when the seller confirms, accepted, picked up, order follows.
DO $$
DECLARE sel uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); dv uuid := gen_random_uuid();
  pr uuid; o uuid; o2 uuid; d uuid; r jsonb; log text := '';
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (sel, 'l8s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu,  'l8b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (dv,  'l8d_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO user_roles (user_id, role) VALUES (sel, 'seller'), (dv, 'driver');
  INSERT INTO driver_profiles (user_id, zone, vehicle_type, license_number, is_available, photo_url) VALUES (dv, 'Lomé', 'moto', 'X1', true, 'https://t.supabase.co/storage/v1/object/public/avatars/t/p.jpg');
  INSERT INTO shops (owner_id, slug, name) VALUES (sel, 'l8-boutique', 'Boutique L8');
  INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'Sac L8', 10000, 10, true) RETURNING id INTO pr;
  UPDATE wallets SET balance = 100000 WHERE user_id = bu;

  -- Pay at reception (in the app): the seller confirms -> a course is opened for drivers, nothing to collect in cash
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  o := (place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'app_on_delivery', 'shipping_address', 'Bè, Lomé'))->>'order_id')::uuid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  UPDATE orders SET status = 'confirmed' WHERE id = o;
  SELECT id INTO d FROM delivery_requests WHERE order_id = o AND status = 'pending';
  log := log || ' opened_on_confirm=' || CASE WHEN d IS NOT NULL AND COALESCE((SELECT cash_to_collect FROM delivery_requests WHERE id = d), 0) = 0 THEN 'ok' ELSE 'NO' END;

  -- The driver sees it, accepts: order processing
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  log := log || ' driver_sees=' || CASE WHEN EXISTS (SELECT 1 FROM delivery_requests WHERE id = d) THEN 'ok' ELSE 'NO' END;
  RESET ROLE;
  r := accept_delivery(d);
  log := log || ' accepted=' || CASE WHEN (SELECT status FROM delivery_requests WHERE id = d) = 'accepted' AND (SELECT status FROM orders WHERE id = o) = 'processing' THEN 'ok' ELSE 'NO(' || (SELECT status FROM orders WHERE id = o) || ')' END;
  log := log || ' seller_told=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = sel AND title LIKE 'Livreur en route%') THEN 'ok' ELSE 'NO' END;
  -- Picks up: order shipped
  r := start_delivery(d);
  log := log || ' shipped=' || CASE WHEN (SELECT status FROM delivery_requests WHERE id = d) = 'picked_up' AND (SELECT status FROM orders WHERE id = o) = 'shipped' AND (SELECT delivery_status FROM orders WHERE id = o) = 'in_transit' THEN 'ok' ELSE 'NO' END;
  r := start_delivery(d);
  log := log || ' start_idempotent=' || CASE WHEN (r->>'already')::boolean THEN 'ok' ELSE 'NO' END;
  -- The buyer pays in the app at the door, then the hand-over code closes the delivery
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  PERFORM pay_order_in_app(o);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  r := confirm_handover(o, (SELECT code FROM order_codes WHERE order_id = o));
  log := log || ' handed_over=' || CASE WHEN (SELECT payment_status FROM orders WHERE id = o) = 'paid' AND (SELECT delivery_status FROM orders WHERE id = o) = 'delivered' AND (SELECT status FROM orders WHERE id = o) IN ('shipped', 'completed') THEN 'ok' ELSE 'NO(' || (SELECT status || '/' || payment_status || '/' || delivery_status FROM orders WHERE id = o) || ')' END;

  -- Prepaid order, course called by the seller: the delivery fee is due in the app, never in cash
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  o2 := (place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'wallet', 'shipping_address', 'Bè, Lomé'))->>'order_id')::uuid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  r := request_driver(o2, NULL, 'moto', NULL);
  log := log || ' seller_call_fee_in_app=' || CASE WHEN COALESCE((SELECT cash_to_collect FROM delivery_requests WHERE order_id = o2), 0) = 0 AND (r->>'app_to_collect')::numeric = (r->>'price')::numeric THEN 'ok' ELSE 'NO' END;
  UPDATE orders SET status = 'confirmed' WHERE id = o2;
  log := log || ' no_double_course=' || CASE WHEN (SELECT count(*) FROM delivery_requests WHERE order_id = o2) = 1 THEN 'ok' ELSE 'NO' END;
  -- Someone else cannot start the course
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  BEGIN PERFORM start_delivery((SELECT id FROM delivery_requests WHERE order_id = o2)); log := log || ' stranger_start=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_start=ok'; END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
