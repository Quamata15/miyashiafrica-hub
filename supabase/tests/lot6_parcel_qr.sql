-- Parcel QR: the page shows what each person may see; the buyer confirms reception or complains.
-- One transaction, always rolled back by the final RAISE. Any "=NO" in the result is a failure.
DO $$
DECLARE sel uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); dv uuid := gen_random_uuid(); ot uuid := gen_random_uuid();
  pr uuid; o uuid; tok text; r jsonb; v numeric; vd numeric; log text := '';
BEGIN
  UPDATE platform_settings SET value = 'true' WHERE key = 'escrow_enabled';
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (sel, 'l6s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu,  'l6b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (dv,  'l6d_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (ot,  'l6o_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO user_roles (user_id, role) VALUES (sel, 'seller'), (dv, 'driver');
  INSERT INTO shops (owner_id, slug, name) VALUES (sel, 'l6-boutique', 'Boutique L6');
  INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'Pagne L6', 10000, 10, true) RETURNING id INTO pr;
  UPDATE wallets SET balance = 100000 WHERE user_id = bu;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'wallet', 'shipping_address', 'Bè, Lomé'));
  o := (r->>'order_id')::uuid;
  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, pickup_address, delivery_address, total_delivery_price, commission, fee_held, accepted_at)
  VALUES (o, dv, bu, sel, 'accepted', 'Marché Adawlato', 'Bè, rue 12, Lomé', 1500, 150, true, now());

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  INSERT INTO shipping_labels (order_id, seller_id, buyer_id, pickup_address, delivery_address) VALUES (o, sel, bu, 'Marché Adawlato', 'Bè, Lomé') RETURNING qr_token INTO tok;
  r := scan_parcel(tok);
  log := log || ' seller_view=' || CASE WHEN r->>'role' = 'seller' AND r->>'delivery_address' IS NULL THEN 'ok' ELSE 'NO' END;

  PERFORM set_config('request.jwt.claims', '{}', true);
  r := scan_parcel(tok);
  log := log || ' guest_no_data=' || CASE WHEN r->>'role' = 'guest' AND r->>'shop' = 'Boutique L6' AND r->>'delivery_address' IS NULL AND r->>'order_id' IS NULL THEN 'ok' ELSE 'NO' END;
  r := scan_parcel('inconnu');
  log := log || ' unknown=' || CASE WHEN (r->>'found')::boolean = false THEN 'ok' ELSE 'NO' END;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ot, 'role','authenticated')::text, true);
  r := scan_parcel(tok);
  log := log || ' stranger_no_data=' || CASE WHEN r->>'role' = 'other' AND r->>'delivery_address' IS NULL THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM confirm_parcel(tok); log := log || ' stranger_cannot_confirm=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_cannot_confirm=ok'; END;
  BEGIN PERFORM scan_shipping_label(tok); log := log || ' stranger_manual_scan=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_manual_scan=ok'; END;

  -- Driver: addresses revealed, pickup recorded (this failed before: the label was never linked)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', dv, 'role','authenticated')::text, true);
  r := scan_parcel(upper(tok));
  log := log || ' driver_addresses=' || CASE WHEN r->>'role' = 'driver' AND r->>'delivery_address' = 'Bè, rue 12, Lomé' THEN 'ok' ELSE 'NO(' || COALESCE(r->>'role','') || ')' END;
  log := log || ' picked_up=' || CASE WHEN (SELECT status FROM delivery_requests WHERE order_id = o) = 'picked_up' AND (SELECT scanned_at FROM shipping_labels WHERE order_id = o) IS NOT NULL THEN 'ok' ELSE 'NO' END;
  r := scan_shipping_label(tok);
  log := log || ' manual_scan_ok=' || CASE WHEN r->>'role' = 'driver' THEN 'ok' ELSE 'NO' END;

  -- Buyer: confirms "received, all good" -> order completed, seller and driver paid
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := scan_parcel(tok);
  log := log || ' buyer_can_confirm=' || CASE WHEN r->>'role' = 'buyer' AND (r->>'can_confirm')::boolean AND (r->>'can_dispute')::boolean THEN 'ok' ELSE 'NO' END;
  SELECT balance INTO v FROM wallets WHERE user_id = sel;
  SELECT COALESCE((SELECT balance FROM wallets WHERE user_id = dv), 0) INTO vd;
  r := confirm_parcel(tok);
  log := log || ' completed=' || CASE WHEN (SELECT status FROM orders WHERE id = o) = 'completed' THEN 'ok' ELSE 'NO' END;
  log := log || ' seller_paid=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = sel) = v + (SELECT seller_amount FROM escrow_transactions WHERE order_id = o) THEN 'ok' ELSE 'NO' END;
  log := log || ' driver_paid=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = dv) = vd + 1350 THEN 'ok' ELSE 'NO(' || COALESCE((SELECT balance FROM wallets WHERE user_id = dv), -1) || ')' END;
  log := log || ' delivery_closed=' || CASE WHEN (SELECT status FROM delivery_requests WHERE order_id = o) = 'delivered' THEN 'ok' ELSE 'NO' END;
  r := confirm_parcel(tok);
  log := log || ' confirm_idempotent=' || CASE WHEN (r->>'already')::boolean AND (SELECT balance FROM wallets WHERE user_id = sel) = v + (SELECT seller_amount FROM escrow_transactions WHERE order_id = o) THEN 'ok' ELSE 'NO' END;

  -- Complaint still possible after confirming (14 days)
  r := scan_parcel(tok);
  log := log || ' dispute_after=' || CASE WHEN (r->>'can_dispute')::boolean AND NOT (r->>'can_confirm')::boolean THEN 'ok' ELSE 'NO' END;
  PERFORM open_dispute(o, 'Produit endommagé', 'Le tissu est déchiré');
  r := scan_parcel(tok);
  log := log || ' dispute_shown=' || CASE WHEN r->>'dispute_id' IS NOT NULL AND NOT (r->>'can_dispute')::boolean THEN 'ok' ELSE 'NO' END;

  -- Pay at reception (in the app, no cash): the buyer cannot confirm alone, sees the hand-over code instead
  r := place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'app_on_delivery', 'shipping_address', 'Bè, Lomé'));
  o := (r->>'order_id')::uuid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  INSERT INTO shipping_labels (order_id, seller_id, buyer_id) VALUES (o, sel, bu) RETURNING qr_token INTO tok;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := scan_parcel(tok);
  log := log || ' unpaid_shows_amount_not_code=' || CASE WHEN NOT (r->>'can_confirm')::boolean AND (r->>'app_due')::numeric > 0 AND r->>'handover_code' IS NULL THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  -- Pay-at-reception order not yet on its way: no validation yet (once shipped, the buyer can validate: see lot 12)
  BEGIN PERFORM confirm_parcel(tok); log := log || ' not_before_shipping=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' not_before_shipping=' || CASE WHEN SQLERRM LIKE '%pas encore%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END; END;

  RAISE EXCEPTION 'RESULT:%', log;
END $$;
