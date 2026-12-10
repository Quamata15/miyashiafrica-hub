-- Lot 17: pay at delivery, in the app only (never cash). The recipient of a parcel pays in the app;
-- the sender's wallet is only a guarantee, refunded as soon as the recipient pays. Rolled back.
DO $$
DECLARE se uuid := gen_random_uuid(); rc uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  r jsonb; pid uuid; did uuid; tok text; price numeric; b0 numeric; out jsonb := '{}'; t0 timestamptz := clock_timestamp();
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (se, 'l17s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (rc, 'l17r_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (x,  'l17x_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  UPDATE wallets SET balance = 20000 WHERE user_id IN (se, rc);

  -- Cash is refused for new parcels
  PERFORM set_config('request.jwt.claims', json_build_object('sub', se, 'role','authenticated')::text, true);
  BEGIN
    r := create_parcel(jsonb_build_object('description','Docs','pickup_address','Bè, Lomé','pickup_lat',6.13,'pickup_lng',1.24,
      'dropoff_address','Agoè, Lomé','dropoff_lat',6.20,'dropoff_lng',1.20,'recipient_name','Afi','recipient_phone','+228 90 00 00 00','payer','cash_recipient','vehicle_type','moto'));
    out := out || '{"cash_refused":"NO"}';
  EXCEPTION WHEN OTHERS THEN out := out || '{"cash_refused":"ok"}'; END;

  -- Recipient pays at delivery, in the app
  r := create_parcel(jsonb_build_object('description','Docs','pickup_address','Bè, Lomé','pickup_lat',6.13,'pickup_lng',1.24,
    'dropoff_address','Agoè, Lomé','dropoff_lat',6.20,'dropoff_lng',1.20,'recipient_name','Afi','recipient_phone','+228 90 00 00 00','payer','app_recipient','vehicle_type','moto'));
  pid := (r->>'parcel_id')::uuid; did := (r->>'delivery_id')::uuid; price := (r->>'price')::numeric;
  SELECT track_token INTO tok FROM parcels WHERE id = pid;
  out := out || jsonb_build_object('guarantee_held', CASE WHEN (SELECT balance FROM wallets WHERE user_id = se) = 20000 - price THEN 'ok' ELSE 'NO' END);

  r := track_parcel(tok);
  out := out || jsonb_build_object('tracking_shows_due', CASE WHEN (r->>'app_due')::numeric = price AND r->>'payer' = 'app_recipient' AND NOT COALESCE((r->>'paid_in_app')::boolean, false) THEN 'ok' ELSE 'NO(' || r::text || ')' END);

  -- The sender cannot "pay" again; a stranger without money is refused; anon cannot call it
  BEGIN PERFORM pay_parcel_in_app(tok); out := out || '{"sender_cannot_pay":"NO"}'; EXCEPTION WHEN OTHERS THEN out := out || '{"sender_cannot_pay":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', x, 'role','authenticated')::text, true);
  BEGIN PERFORM pay_parcel_in_app(tok); out := out || '{"no_money_refused":"NO"}'; EXCEPTION WHEN OTHERS THEN out := out || jsonb_build_object('no_money_refused', CASE WHEN SQLERRM ILIKE '%solde%' OR SQLERRM ILIKE '%insuffisant%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  out := out || jsonb_build_object('anon_no_execute', CASE WHEN has_function_privilege('anon', 'public.pay_parcel_in_app(text)', 'EXECUTE') THEN 'NO' ELSE 'ok' END);

  -- The recipient pays
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rc, 'role','authenticated')::text, true);
  r := pay_parcel_in_app(tok);
  out := out || jsonb_build_object('recipient_debited', CASE WHEN (SELECT balance FROM wallets WHERE user_id = rc) = 20000 - price THEN 'ok' ELSE 'NO' END,
    'sender_refunded', CASE WHEN (SELECT balance FROM wallets WHERE user_id = se) = 20000 THEN 'ok' ELSE 'NO' END,
    'paid_by_set', CASE WHEN (SELECT paid_by FROM parcels WHERE id = pid) = rc AND (SELECT paid_at FROM parcels WHERE id = pid) IS NOT NULL THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM pay_parcel_in_app(tok); EXCEPTION WHEN OTHERS THEN NULL; END;
  out := out || jsonb_build_object('no_double_pay', CASE WHEN (SELECT balance FROM wallets WHERE user_id = rc) = 20000 - price THEN 'ok' ELSE 'NO' END);
  r := track_parcel(tok);
  out := out || jsonb_build_object('tracking_paid', CASE WHEN COALESCE((r->>'paid_in_app')::boolean, false) AND COALESCE((r->>'app_due')::numeric, 0) = 0 THEN 'ok' ELSE 'NO(' || r::text || ')' END);

  -- Sender cancels after the recipient paid: the recipient is refunded once, the sender gets nothing more
  PERFORM set_config('request.jwt.claims', json_build_object('sub', se, 'role','authenticated')::text, true);
  r := cancel_parcel(pid);
  out := out || jsonb_build_object('cancel_refunds_payer', CASE WHEN (SELECT balance FROM wallets WHERE user_id = rc) = 20000 THEN 'ok' ELSE 'NO(' || (SELECT balance FROM wallets WHERE user_id = rc) || ')' END,
    'no_double_refund_sender', CASE WHEN (SELECT balance FROM wallets WHERE user_id = se) = 20000 THEN 'ok' ELSE 'NO(' || (SELECT balance FROM wallets WHERE user_id = se) || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rc, 'role','authenticated')::text, true);
  BEGIN PERFORM pay_parcel_in_app(tok); EXCEPTION WHEN OTHERS THEN NULL; END;
  out := out || jsonb_build_object('no_pay_after_cancel', CASE WHEN (SELECT balance FROM wallets WHERE user_id = rc) = 20000 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', se, 'role','authenticated')::text, true);

  -- Unpaid app_recipient parcel cancelled: the sender gets the guarantee back
  r := create_parcel(jsonb_build_object('description','Docs 2','pickup_address','Bè, Lomé','pickup_lat',6.13,'pickup_lng',1.24,
    'dropoff_address','Agoè, Lomé','dropoff_lat',6.20,'dropoff_lng',1.20,'recipient_name','Afi','recipient_phone','+228 90 00 00 00','payer','app_recipient','vehicle_type','moto'));
  PERFORM cancel_parcel((r->>'parcel_id')::uuid);
  out := out || jsonb_build_object('unpaid_cancel_refunds_sender', CASE WHEN (SELECT balance FROM wallets WHERE user_id = se) = 20000 THEN 'ok' ELSE 'NO' END);

  -- Every money row is balanced in the ledger
  out := out || jsonb_build_object('ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries le JOIN wallet_transactions w ON w.id = le.txn_id
      WHERE w.user_id IN (se, rc, x) GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) z),
    'ledger_rows', (SELECT count(*) FROM ledger_entries le JOIN wallet_transactions w ON w.id = le.txn_id WHERE w.user_id IN (se, rc, x)));

  -- Rides keep the fare held at request and settle at the end, in the app; cash rides are refused
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rc, 'role','authenticated')::text, true);
  BEGIN
    PERFORM request_mobility(jsonb_build_object('kind','zem','pickup_lat',6.13,'pickup_lng',1.24,'dropoff_lat',6.20,'dropoff_lng',1.20,
      'pickup_address','Bè','dropoff_address','Agoè','payment_mode','cash'));
    out := out || '{"ride_cash_refused":"NO"}';
  EXCEPTION WHEN OTHERS THEN out := out || jsonb_build_object('ride_cash_refused', CASE WHEN SQLERRM ILIKE '%esp%' OR SQLERRM ILIKE '%cash%' OR SQLERRM ILIKE '%app%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;

  RAISE EXCEPTION 'RESULT %', out;
END $$;
