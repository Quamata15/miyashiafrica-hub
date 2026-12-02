-- Buyer scans the parcel QR of a cash-on-delivery order: the validation button is there, the order is
-- settled once (seller credited, driver owes the cash), and the driver's code path still works.
DO $$
DECLARE se uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); dv uuid := gen_random_uuid(); pr uuid;
  o1 uuid; o2 uuid; t1 text; t2 text; r jsonb; log text := ''; w0 numeric; w1 numeric; cb0 numeric; cb1 numeric; code text; d1 uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (se, 'l12s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu, 'l12b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (dv, 'l12d_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO user_roles (user_id, role) VALUES (se, 'seller'), (dv, 'driver');
  INSERT INTO driver_profiles (user_id, zone, vehicle_type, license_number, is_available) VALUES (dv, 'Lomé', 'moto', 'L12', true);
  INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (se, 'Sac L12', 10000, 10, true) RETURNING id INTO pr;
  INSERT INTO orders (buyer_id, seller_id, product_id, quantity, unit_price, total_price, status, payment_status, payment_mode, shipping_address, fulfillment_method)
    VALUES (bu, se, pr, 1, 10000, 10000, 'shipped', 'cod_pending', 'cod', 'Agoè, Lomé', 'delivery') RETURNING id INTO o1;
  INSERT INTO orders (buyer_id, seller_id, product_id, quantity, unit_price, total_price, status, payment_status, payment_mode, shipping_address, fulfillment_method)
    VALUES (bu, se, pr, 1, 10000, 10000, 'shipped', 'cod_pending', 'cod', 'Agoè, Lomé', 'delivery') RETURNING id INTO o2;
  INSERT INTO order_codes (order_id, buyer_id, code) VALUES (o1, bu, '111111'), (o2, bu, '222222') ON CONFLICT (order_id) DO UPDATE SET code = EXCLUDED.code, used_at = NULL;
  INSERT INTO shipping_labels (order_id, seller_id, buyer_id) VALUES (o1, se, bu) RETURNING qr_token INTO t1;
  INSERT INTO shipping_labels (order_id, seller_id, buyer_id) VALUES (o2, se, bu) RETURNING qr_token INTO t2;
  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, total_delivery_price, commission, cash_to_collect)
    VALUES (o1, dv, bu, se, 'picked_up', 'moto', 4, 1000, 200, 11000) RETURNING id INTO d1;
  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, total_delivery_price, commission, cash_to_collect)
    VALUES (o2, dv, bu, se, 'picked_up', 'moto', 4, 1000, 200, 11000);
  INSERT INTO wallets (user_id) VALUES (se) ON CONFLICT (user_id) DO NOTHING;
  SELECT balance INTO w0 FROM wallets WHERE user_id = se;
  SELECT COALESCE(commission_balance, 0) INTO cb0 FROM driver_profiles WHERE user_id = dv;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := scan_parcel(t1);
  log := log || ' button_for_cod=' || CASE WHEN r->>'role' = 'buyer' AND (r->>'can_confirm')::boolean AND (r->>'cash_to_collect')::numeric = 11000 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  r := confirm_parcel(t1);
  r := confirm_parcel(t1);   -- second tap: nothing more
  RESET ROLE;
  SELECT balance INTO w1 FROM wallets WHERE user_id = se;
  SELECT COALESCE(commission_balance, 0) INTO cb1 FROM driver_profiles WHERE user_id = dv;
  log := log || ' order_completed=' || CASE WHEN (SELECT status = 'completed' AND payment_status = 'paid' FROM orders WHERE id = o1) THEN 'ok' ELSE 'NO' END;
  log := log || ' seller_credited_once=' || CASE WHEN w1 - w0 = 10000 - public.platform_fee(se, 'product', 10000) THEN 'ok' ELSE 'NO(' || (w1 - w0) || ')' END;
  log := log || ' driver_owes_once=' || CASE WHEN cb1 - cb0 = 10200 THEN 'ok' ELSE 'NO(' || (cb1 - cb0) || ')' END;
  log := log || ' delivery_closed=' || CASE WHEN (SELECT status FROM delivery_requests WHERE id = d1) = 'delivered' AND (SELECT used_at IS NOT NULL FROM order_codes WHERE order_id = o1) THEN 'ok' ELSE 'NO' END;
  log := log || ' notified=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = dv AND data->>'order_id' = o1::text) AND EXISTS (SELECT 1 FROM notifications WHERE user_id = se AND data->>'order_id' = o1::text) THEN 'ok' ELSE 'NO' END;

  -- Driver path unchanged: code 222222 on the other order settles it once
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  r := confirm_handover(o2, '222222');
  RESET ROLE;
  log := log || ' driver_code_path=' || CASE WHEN (r->>'success')::boolean AND (SELECT status FROM orders WHERE id = o2) = 'completed'
    AND (SELECT COALESCE(commission_balance, 0) FROM driver_profiles WHERE user_id = dv) - cb1 = 10200 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  -- Then the buyer scanning sees it validated, no button
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := scan_parcel(t2);
  log := log || ' after_code_no_button=' || CASE WHEN r->>'status' = 'completed' AND NOT (r->>'can_confirm')::boolean THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  -- Someone else cannot confirm
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  BEGIN PERFORM confirm_parcel(t2); log := log || ' others_refused=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' others_refused=ok'; END;
  BEGIN PERFORM _settle_handover(o2); log := log || ' helper_private=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' helper_private=ok'; END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
