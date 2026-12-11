-- Money flows (lot 14): company accounts and invoices, transport promo codes paid by MIYASHI, loyalty points, statements, ledger balance.
-- Runs inside one DO block that ends with RAISE EXCEPTION, so nothing is kept.
DO $t$
DECLARE R uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 0); P uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 1); X uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p.user_id AND ur.role = 'admin') ORDER BY p.created_at LIMIT 1 OFFSET 2); A uuid := (SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1);
  out jsonb := '{}'; co uuid; tok text; vc uuid; j jsonb; tid uuid; pb0 numeric; pb1 numeric; xb0 numeric; xb1 numeric; inv uuid; pid uuid; pts0 int;
  ride jsonb := '{"kind":"car","pickup_address":"Bè, Lomé","pickup_lat":6.13,"pickup_lng":1.23,"dropoff_address":"Tokoin, Lomé","dropoff_lat":6.17,"dropoff_lng":1.21}';
BEGIN
  INSERT INTO wallets (user_id) VALUES (X) ON CONFLICT DO NOTHING; INSERT INTO wallets (user_id) VALUES (P) ON CONFLICT DO NOTHING; INSERT INTO wallets (user_id) VALUES (R) ON CONFLICT DO NOTHING;
  UPDATE wallets SET balance = balance + 50000 WHERE user_id IN (X, R);
  INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (X, 'deposit', 50000, 'test', 'completed'), (R, 'deposit', 50000, 'test', 'completed');
  DELETE FROM company_members WHERE user_id IN (R, X, P);
  INSERT INTO user_roles (user_id, role) VALUES (P, 'chauffeur') ON CONFLICT DO NOTHING;  -- vehicles are reserved to the driver space
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  vc := save_mobility_vehicle('{"kind":"car","make":"Toyota","model":"Yaris","plate":"TG-5555-CC","city":"Lomé"}'::jsonb);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  PERFORM admin_review_vehicle(vc, 'approved', NULL);
  -- company
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  co := create_company('Société Test SARL', 'NIF123', 'Lomé');
  BEGIN PERFORM company_invite('employee'); out := out || '{"invite_pending":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"invite_pending":"blocked"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  BEGIN PERFORM admin_review_company(co, 'approved', 999999, NULL); out := out || '{"x_approve":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"x_approve":"blocked"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  PERFORM admin_review_company(co, 'approved', 6000, 'ok');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  tok := company_invite('employee')->>'token';
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  PERFORM join_company(tok);
  BEGIN PERFORM join_company(tok); out := out || '{"reuse_invite":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"reuse_invite":"blocked"}'; END;
  BEGIN PERFORM company_invite('employee'); out := out || '{"employee_invite":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"employee_invite":"blocked"}'; END;
  BEGIN PERFORM remove_company_member(R); out := out || '{"remove_owner":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"remove_owner":"blocked"}'; END;
  j := request_mobility(ride || '{"payment_mode":"company"}'::jsonb);
  tid := (j->>'trip_id')::uuid;
  out := out || jsonb_build_object('company_req', j - 'trip_id' - 'drivers_notified');
  BEGIN PERFORM request_mobility(ride || '{"payment_mode":"company","dropoff_address":"Aného","dropoff_lat":6.23,"dropoff_lng":1.60}'::jsonb); out := out || '{"over_limit":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('over_limit', left(SQLERRM, 40)); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  PERFORM set_company_member_cap(X, 100);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  BEGIN PERFORM request_mobility(ride || '{"payment_mode":"company"}'::jsonb); out := out || '{"over_cap":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('over_cap', left(SQLERRM, 40)); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  SELECT balance INTO pb0 FROM wallets WHERE user_id = P;
  PERFORM accept_mobility(tid, vc); PERFORM advance_mobility(tid, 'arrived'); PERFORM advance_mobility(tid, 'start'); PERFORM advance_mobility(tid, 'complete');
  SELECT balance INTO pb1 FROM wallets WHERE user_id = P;
  out := out || jsonb_build_object('company_driver_gain', pb1 - pb0, 'trip_price', (SELECT price FROM mobility_trips WHERE id = tid), 'comm', (SELECT commission FROM mobility_trips WHERE id = tid));
  SELECT id INTO inv FROM company_invoices WHERE company_id = co;
  out := out || jsonb_build_object('invoice_amount', (SELECT amount FROM company_invoices WHERE id = inv), 'charges', (SELECT count(*) FROM company_charges WHERE company_id = co),
    'company_points', (SELECT count(*) FROM loyalty_transactions WHERE reference_id = tid));
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  j := my_company(); out := out || jsonb_build_object('emp_sees_members', j->'members', 'emp_sees_invoices', j->'invoices', 'emp_charges', jsonb_array_length(j->'charges'));
  BEGIN PERFORM pay_company_invoice(inv); out := out || '{"emp_pay":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"emp_pay":"blocked"}'; END;
  -- month closes, unpaid → suspended, then paid
  UPDATE company_invoices SET period = (date_trunc('month', now()) - interval '1 month')::date WHERE id = inv;
  out := out || jsonb_build_object('close1', close_company_invoices());
  UPDATE company_invoices SET due_at = now() - interval '1 day' WHERE id = inv;
  out := out || jsonb_build_object('close2', close_company_invoices(), 'co_status', (SELECT status FROM companies WHERE id = co));
  BEGIN PERFORM request_mobility(ride || '{"payment_mode":"company"}'::jsonb); out := out || '{"suspended_company":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('suspended_company', left(SQLERRM, 50)); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',R,'role','authenticated')::text, true);
  SELECT balance INTO xb0 FROM wallets WHERE user_id = R;
  PERFORM pay_company_invoice(inv);
  SELECT balance INTO xb1 FROM wallets WHERE user_id = R;
  out := out || jsonb_build_object('owner_paid', xb0 - xb1, 'co_status_after', (SELECT status FROM companies WHERE id = co), 'inv_status', (SELECT status FROM company_invoices WHERE id = inv));
  -- promo
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  pid := admin_save_promo('{"code":"PREMIERE","discount_type":"percentage","discount_value":100,"max_discount":1000,"first_ride_only":false,"budget":5000,"per_user_limit":1}'::jsonb);
  PERFORM admin_save_promo('{"code":"FIRSTONLY","discount_type":"fixed","discount_value":500,"first_ride_only":true}'::jsonb);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  PERFORM remove_company_member(X);
  out := out || jsonb_build_object('validate_shop', validate_and_use_promo('PREMIERE', 5000)->>'success');
  j := check_mobility_promo('premiere', 2400);
  BEGIN PERFORM check_mobility_promo('FIRSTONLY', 2400); out := out || '{"first_ride_repeat":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('first_ride_repeat', SQLERRM); END;
  out := out || jsonb_build_object('check', j->'discount');
  SELECT balance INTO xb0 FROM wallets WHERE user_id = X;
  j := request_mobility(ride || '{"payment_mode":"wallet","promo_code":"PREMIERE"}'::jsonb);
  tid := (j->>'trip_id')::uuid;
  SELECT balance INTO xb1 FROM wallets WHERE user_id = X;
  out := out || jsonb_build_object('promo_req', j - 'trip_id' - 'drivers_notified', 'x_held', xb0 - xb1);
  BEGIN PERFORM request_mobility(ride || '{"payment_mode":"wallet","promo_code":"PREMIERE"}'::jsonb); out := out || '{"promo_twice":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('promo_twice', SQLERRM); END;
  PERFORM cancel_mobility(tid, NULL);
  out := out || jsonb_build_object('after_cancel_used', (SELECT used_count FROM promo_codes WHERE id = pid), 'after_cancel_spent', (SELECT spent FROM promo_codes WHERE id = pid),
     'x_back', (SELECT balance FROM wallets WHERE user_id = X) - xb0);
  j := request_mobility(ride || '{"payment_mode":"wallet","promo_code":"PREMIERE"}'::jsonb); tid := (j->>'trip_id')::uuid;
  SELECT points INTO pts0 FROM loyalty_points WHERE user_id = X; pts0 := COALESCE(pts0, 0);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  SELECT balance INTO pb0 FROM wallets WHERE user_id = P;
  PERFORM accept_mobility(tid, vc); PERFORM advance_mobility(tid, 'start'); PERFORM advance_mobility(tid, 'complete');
  SELECT balance INTO pb1 FROM wallets WHERE user_id = P;
  out := out || jsonb_build_object('promo_driver_gain', pb1 - pb0, 'promo_price', (SELECT price FROM mobility_trips WHERE id = tid), 'promo_comm', (SELECT commission FROM mobility_trips WHERE id = tid),
    'x_points_gained', (SELECT points FROM loyalty_points WHERE user_id = X) - pts0);
  -- cash + promo for zem-like car cash
  -- ledger balanced for all txns of this test
  out := out || jsonb_build_object('ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries le JOIN wallet_transactions w ON w.id = le.txn_id
      WHERE w.created_at >= now() - interval '1 minute' GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) z));
  -- seller direct writes
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO promo_codes (code, seller_id, discount_type, discount_value, expires_at, scope) VALUES ('HACK1', P, 'fixed', 5000, now()+interval '1 day', 'transport'); out := out || '{"seller_transport_code":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN out := out || '{"seller_transport_code":"blocked"}'; END;
  BEGIN INSERT INTO promo_codes (code, seller_id, discount_type, discount_value, expires_at) VALUES ('SHOPOK1', P, 'fixed', 500, now()+interval '1 day'); out := out || '{"seller_shop_code":"ok"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('seller_shop_code', SQLERRM); END;
  BEGIN UPDATE promo_codes SET spent = 0, used_count = 0 WHERE id = pid; out := out || jsonb_build_object('seller_edit_admin_code_rows', (SELECT used_count FROM promo_codes WHERE id = pid)); EXCEPTION WHEN others THEN out := out || '{"seller_edit_admin_code":"blocked"}'; END;
  BEGIN PERFORM admin_save_promo('{"code":"XX1","discount_type":"fixed","discount_value":10}'); out := out || '{"p_admin_promo":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"p_admin_promo":"blocked"}'; END;
  BEGIN PERFORM admin_disputes_unified(); out := out || '{"p_unified":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"p_unified":"blocked"}'; END;
  BEGIN INSERT INTO company_members (company_id, user_id, role) VALUES (co, P, 'owner'); out := out || '{"direct_member":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"direct_member":"blocked"}'; END;
  out := out || jsonb_build_object('p_sees_company', (SELECT count(*) FROM companies WHERE id = co), 'p_sees_invoices', (SELECT count(*) FROM company_invoices WHERE company_id = co));
  RESET ROLE;
  -- loyalty redeem
  UPDATE loyalty_points SET points = 800 WHERE user_id = X;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  BEGIN PERFORM redeem_loyalty_points(100); out := out || '{"redeem_small":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"redeem_small":"blocked"}'; END;
  BEGIN PERFORM redeem_loyalty_points(900); out := out || '{"redeem_too_many":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || '{"redeem_too_many":"blocked"}'; END;
  out := out || jsonb_build_object('redeem', redeem_loyalty_points(600));
  -- statement
  PERFORM set_config('request.jwt.claims', json_build_object('sub',P,'role','authenticated')::text, true);
  j := my_statement(current_date - 1, current_date);
  out := out || jsonb_build_object('stmt_totals', j->'totals', 'stmt_rows', jsonb_array_length(j->'rows'), 'stmt_check', (j->>'closing')::numeric = (SELECT balance FROM wallets WHERE user_id = P),
    'stmt_sum_ok', (j->>'closing')::numeric - (j->>'opening')::numeric = (SELECT COALESCE(sum((rr->>'amount')::numeric), 0) FROM jsonb_array_elements(j->'rows') rr WHERE rr->>'status' = 'completed'));
  -- disputes
  PERFORM set_config('request.jwt.claims', json_build_object('sub',X,'role','authenticated')::text, true);
  PERFORM report_mobility(tid, 'Le chauffeur a pris un détour énorme');
  UPDATE mobility_trips SET disputed_at = now() - interval '50 hours' WHERE id = tid;
  out := out || jsonb_build_object('my_disputes', (SELECT count(*) FROM jsonb_array_elements(my_disputes()) xx WHERE xx->>'id' = tid::text));
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  out := out || jsonb_build_object('unified_overdue', (SELECT xx->'overdue' FROM jsonb_array_elements(admin_disputes_unified()) xx WHERE xx->>'id' = tid::text),
     'alert1', alert_stale_disputes() >= 1, 'alert2_again', (SELECT count(*) FROM dispute_alerts WHERE ref_id = tid));
  out := out || jsonb_build_object('alert_rerun', alert_stale_disputes());
  out := out || jsonb_build_object('fraud_rows', (SELECT count(*) FROM fraud_signals()), 'companies_admin', jsonb_array_length(admin_companies()), 'promos_admin', jsonb_array_length(admin_promos()->'promos'));
  RAISE EXCEPTION 'RESULT %', out;
END $t$;
