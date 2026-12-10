-- Payments: commission by kind, plan, trade and merchant; 24-hour escrow; compliance mode;
-- crediting a provider payment (amount and currency checked, idempotent).
-- One transaction, always rolled back by the final RAISE. Any "=NO" in the result is a failure.
DO $$
DECLARE sel uuid := gen_random_uuid(); pv uuid := gen_random_uuid(); ht uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); adm uuid;
  pr uuid; o uuid; pay uuid; r jsonb; v numeric; log text := '';
BEGIN
  -- These checks cover the escrow mode (the MVP pays sellers directly; see lot5 for that mode).
  UPDATE platform_settings SET value = 'true' WHERE key = 'escrow_enabled';
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (sel, 'l5s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (pv,  'l5p_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (ht,  'l5h_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu,  'l5b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  SELECT user_id INTO adm FROM user_roles WHERE role = 'admin' LIMIT 1;
  INSERT INTO user_roles (user_id, role) VALUES (sel, 'seller'), (pv, 'provider'), (ht, 'provider');
  INSERT INTO shops (owner_id, slug, name, business_type) VALUES (pv, 'l5-pressing', 'Pressing L5', 'pressing'), (ht, 'l5-hotel', 'Hôtel L5', 'hotel');
  INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'Article L5', 10000, 10, true) RETURNING id INTO pr;
  UPDATE wallets SET balance = 100000 WHERE user_id IN (sel, bu);

  -- Rates
  log := log || ' sale_free_rate=' || CASE WHEN commission_rate(sel, 'product', 10000) = (SELECT rate FROM commission_rules WHERE key = 'sale') THEN 'ok' ELSE 'NO(' || commission_rate(sel, 'product', 10000) || ')' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  PERFORM subscribe_plan('business', 1);
  log := log || ' sale_business_min=' || CASE WHEN commission_rate(sel, 'product', 10000) = (SELECT min_rate FROM commission_rules WHERE key = 'sale') THEN 'ok' ELSE 'NO(' || commission_rate(sel, 'product', 10000) || ')' END;
  log := log || ' small_trade_3pct=' || CASE WHEN commission_rate(pv, 'service', 20000) = 0.03 THEN 'ok' ELSE 'NO(' || commission_rate(pv, 'service', 20000) || ')' END;
  log := log || ' big_order_large=' || CASE WHEN commission_rate(pv, 'service', 600000) = 0.07 THEN 'ok' ELSE 'NO(' || commission_rate(pv, 'service', 600000) || ')' END;
  log := log || ' hotel_7pct=' || CASE WHEN commission_rate(ht, 'service', 20000) = 0.07 THEN 'ok' ELSE 'NO(' || commission_rate(ht, 'service', 20000) || ')' END;
  log := log || ' no_shop_4pct=' || CASE WHEN commission_rate(bu, 'service', 20000) = 0.04 THEN 'ok' ELSE 'NO(' || commission_rate(bu, 'service', 20000) || ')' END;
  INSERT INTO merchant_commissions (user_id, sale_rate, service_rate) VALUES (ht, 0.002, 0.15);
  log := log || ' override_clamped=' || CASE WHEN commission_rate(ht, 'service', 20000) = 0.10 AND commission_rate(ht, 'product', 1000) = (SELECT min_rate FROM commission_rules WHERE key = 'sale') THEN 'ok' ELSE 'NO' END;

  -- An order: escrow holds both halves of the platform fee (buyer's half + seller's half, 50/50 since lot 14)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'wallet', 'shipping_address', 'Lomé'));
  o := (r->>'order_id')::uuid;
  log := log || ' escrow_fee=' || CASE WHEN (SELECT platform_commission FROM escrow_transactions WHERE order_id = o) = (SELECT fee_total FROM orders WHERE id = o) AND (SELECT buyer_fee FROM orders WHERE id = o) * 2 = (SELECT fee_total FROM orders WHERE id = o) THEN 'ok' ELSE 'NO(' || (SELECT platform_commission FROM escrow_transactions WHERE order_id = o) || ')' END;

  -- escrow_hours (admin setting) after delivery without a claim: paid automatically (not before)
  UPDATE orders SET status = 'shipped', actual_delivery = now() - make_interval(hours => COALESCE((setting('escrow_hours'))::int, 24) - 1) WHERE id = o;
  PERFORM auto_release_escrow();
  log := log || ' held_before_delay=' || CASE WHEN (SELECT status FROM escrow_transactions WHERE order_id = o) = 'held' THEN 'ok' ELSE 'NO' END;
  UPDATE orders SET actual_delivery = now() - make_interval(hours => COALESCE((setting('escrow_hours'))::int, 24) + 1) WHERE id = o;
  SELECT balance INTO v FROM wallets WHERE user_id = sel;
  PERFORM auto_release_escrow();
  log := log || ' released_after_delay=' || CASE WHEN (SELECT status FROM escrow_transactions WHERE order_id = o) = 'released'
    AND (SELECT balance FROM wallets WHERE user_id = sel) = v + (SELECT seller_amount FROM escrow_transactions WHERE order_id = o) THEN 'ok' ELSE 'NO' END;

  -- Compliance mode: savings and bills refused
  UPDATE platform_settings SET value = 'true' WHERE key = 'compliance_mode';
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  BEGIN PERFORM create_savings_plan(pr, 1); log := log || ' compliance_savings=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' compliance_savings=' || CASE WHEN SQLERRM LIKE '%momentanément%' THEN 'ok' ELSE 'NO(' || left(SQLERRM, 60) || ')' END; END;
  BEGIN PERFORM pay_bill((SELECT id FROM bill_providers WHERE name LIKE 'CEET%'), '0123456789', 5000); log := log || ' compliance_bills=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' compliance_bills=' || CASE WHEN SQLERRM LIKE '%momentanément%' THEN 'ok' ELSE 'NO(' || left(SQLERRM, 60) || ')' END; END;
  UPDATE platform_settings SET value = 'false' WHERE key = 'compliance_mode';

  -- Provider payment: wrong currency refused, right one credited once
  INSERT INTO provider_payments (provider, user_id, amount, charge_amount, charge_currency, country) VALUES ('flutterwave', bu, 6500, 150, 'GHS', 'GH') RETURNING id INTO pay;
  BEGIN PERFORM credit_from_provider(pay, 'approved', 150, 'NGN', 'x1'); log := log || ' currency_checked=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' currency_checked=ok'; END;
  INSERT INTO provider_payments (provider, user_id, amount, charge_amount, charge_currency, country) VALUES ('cinetpay', bu, 5000, 5000, 'XOF', 'CI') RETURNING id INTO pay;
  SELECT balance INTO v FROM wallets WHERE user_id = bu;
  r := credit_from_provider(pay, 'approved', 5000, 'XOF', 'cp-1');
  log := log || ' credited=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v + 5000 THEN 'ok' ELSE 'NO' END;
  r := credit_from_provider(pay, 'approved', 5000, 'XOF', 'cp-1');
  log := log || ' idempotent=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v + 5000 AND r->>'reason' = 'already_credited' THEN 'ok' ELSE 'NO' END;
  log := log || ' routes_tg=' || CASE WHEN (SELECT provider FROM payment_routes WHERE country = 'TG' AND enabled ORDER BY priority LIMIT 1) = 'fedapay' THEN 'ok' ELSE 'NO' END;

  -- Direct payment (MVP): the seller is paid at once; a cancellation refunds the buyer from the seller's balance
  UPDATE platform_settings SET value = 'false' WHERE key = 'escrow_enabled';
  UPDATE merchant_commissions SET sale_rate = NULL WHERE user_id = ht;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  SELECT balance INTO v FROM wallets WHERE user_id = sel;
  r := place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'wallet', 'shipping_address', 'Lomé'));
  o := (r->>'order_id')::uuid;
  log := log || ' direct_paid=' || CASE WHEN (SELECT status FROM escrow_transactions WHERE order_id = o) = 'released'
    AND (SELECT balance FROM wallets WHERE user_id = sel) = v + (SELECT seller_amount FROM escrow_transactions WHERE order_id = o) THEN 'ok' ELSE 'NO' END;
  SELECT balance INTO v FROM wallets WHERE user_id = bu;
  UPDATE orders SET status = 'cancelled' WHERE id = o;
  log := log || ' direct_cancel_refund=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v + (SELECT total_price + COALESCE(buyer_fee, 0) FROM orders WHERE id = o)  -- price + buyer's fee
    AND (SELECT status FROM escrow_transactions WHERE order_id = o) = 'refunded' THEN 'ok' ELSE 'NO' END;
  r := place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'wallet', 'shipping_address', 'Lomé'));
  o := (r->>'order_id')::uuid;
  UPDATE wallets SET balance = 0 WHERE user_id = sel;   -- the seller withdrew everything
  BEGIN UPDATE orders SET status = 'cancelled' WHERE id = o; log := log || ' withdrawn_needs_dispute=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' withdrawn_needs_dispute=' || CASE WHEN SQLERRM LIKE '%litige%' THEN 'ok' ELSE 'NO' END; END;
  UPDATE platform_settings SET value = 'true' WHERE key = 'escrow_enabled';

  log := log || ' ledger_balanced=' || CASE WHEN (SELECT sum(debit) = sum(credit) FROM ledger_entries) THEN 'true' ELSE 'false' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
