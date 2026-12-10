-- Lot 16: cash switched off. Pay-at-reception in the app, delivery fee in the app, parcels, rides and till by QR.
-- Runs in one transaction and is rolled back by the final RAISE (nothing is kept).
DO $$
DECLARE s uuid; b uuid; pr uuid; r jsonb := '{}'; x jsonb; oid uuid; bal0 numeric; now_s text := extract(epoch from now())::bigint::text;
  ref uuid; v_price numeric;
BEGIN
  -- products all belong to the admin: create a temporary one for a regular account (rolled back with the rest)
  SELECT pf.user_id INTO s FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at OFFSET 1 LIMIT 1;
  INSERT INTO user_roles (user_id, role) VALUES (s, 'seller') ON CONFLICT DO NOTHING;
  UPDATE shops SET accepts_cod = true, vacation_mode = false WHERE owner_id = s;
  v_price := 5000;
  INSERT INTO products (seller_id, title, price, stock, is_active, location) VALUES (s, 'Test sans espèces', v_price, 5, true, 'Lomé') RETURNING id INTO pr;
  SELECT pf.user_id INTO b FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE pf.user_id <> s AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at LIMIT 1;
  DELETE FROM security_events WHERE user_id IN (b, s);
  INSERT INTO wallets (user_id, balance) VALUES (b, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 200000 WHERE user_id = b;
  r := r || jsonb_build_object('product_price', v_price);

  -- buyer
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'cod', 'shipping_address', 'Lomé, Bè')); r := r || '{"cod":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('cod', split_part(SQLERRM, '|', 1)); END;
  x := public.place_order(jsonb_build_object('product_id', pr, 'quantity', 1, 'payment_mode', 'app_on_delivery', 'shipping_address', 'Lomé, Bè'));
  oid := (x->>'order_id')::uuid;
  r := r || jsonb_build_object('placed', x->>'success', 'balance_after_order', (SELECT balance FROM wallets WHERE user_id = b),
    'status', (SELECT payment_status FROM orders WHERE id = oid), 'escrow_before', (SELECT count(*) FROM escrow_transactions WHERE order_id = oid));

  -- seller calls a courier: the delivery fee is due in the app, never in cash
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  x := public.request_driver(oid, NULL, 'moto', 5);
  r := r || jsonb_build_object('driver_cash', x->'cash_to_collect', 'driver_app', x->'app_to_collect', 'due_seller_view', public.order_app_due(oid));

  -- handover before payment is refused
  PERFORM set_config('role','postgres', true);
  BEGIN PERFORM public._settle_handover(oid); r := r || '{"handover_unpaid":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('handover_unpaid', split_part(SQLERRM, '|', 1)); END;

  -- buyer pays in the app at the door
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  bal0 := (SELECT balance FROM wallets WHERE user_id = b);
  x := public.pay_order_in_app(oid);
  r := r || jsonb_build_object('paid', x, 'debited', bal0 - (SELECT balance FROM wallets WHERE user_id = b), 'again', public.pay_order_in_app(oid) -> 'already',
    'due_after', public.order_app_due(oid) -> 'total');
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('status_after', (SELECT payment_status FROM orders WHERE id = oid),
    'escrow_rows', (SELECT jsonb_agg(jsonb_build_object('st',status,'amt',total_amount,'seller',seller_amount)) FROM escrow_transactions WHERE order_id = oid), 'seller_tx', (SELECT jsonb_agg(jsonb_build_object('t',type,'a',amount)) FROM wallet_transactions WHERE user_id = s AND reference_id = oid),
    'fee_held', (SELECT fee_held FROM delivery_requests WHERE order_id = oid ORDER BY created_at DESC LIMIT 1));
  PERFORM public._settle_handover(oid);
  r := r || jsonb_build_object('after_handover', (SELECT status FROM orders WHERE id = oid));

  -- other people cannot pay or read someone else's order
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1')::text, true);
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.pay_order_in_app(oid); r := r || '{"pay_other":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || jsonb_build_object('pay_other', SQLERRM); END;

  -- parcels and rides: no cash
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  BEGIN PERFORM public.create_parcel(jsonb_build_object('payer','cash_recipient','description','Documents','size','petit','pickup_address','Lomé, Bè','dropoff_address','Lomé, Tokoin','recipient_name','Ama','recipient_phone','+22890000001'));
    r := r || '{"parcel_cash":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || jsonb_build_object('parcel_cash', split_part(SQLERRM, '|', 1)); END;
  BEGIN PERFORM public.request_mobility(jsonb_build_object('kind','car','payment_mode','cash','pickup_address','Lomé, Bè','dropoff_address','Lomé, Tokoin'));
    r := r || '{"ride_cash":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN r := r || jsonb_build_object('ride_cash', split_part(SQLERRM, '|', 1)); END;

  -- till: the customer pays the seller's QR, the sale is linked to that payment
  x := public.wallet_pay_merchant(s, 1500, 'caisse');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1')::text, true);
  BEGIN PERFORM public.pos_sale('[{"label":"Riz 1 kg","qty":1,"unit_price":1500}]'::jsonb, 'cash'); r := r || '{"till_cash":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('till_cash', split_part(SQLERRM, '|', 1)); END;
  x := public.pos_sale('[{"label":"Riz 1 kg","qty":1,"unit_price":1000}]'::jsonb, 'cash', 'old-offline-1', public.cash_cutover() - interval '1 hour');
  r := r || jsonb_build_object('till_legacy_offline', x ? 'receipt_code');
  ref := (public.till_find_payment(1500) ->> 'ref')::uuid;
  r := r || jsonb_build_object('till_found', ref IS NOT NULL);
  BEGIN PERFORM public.pos_sale('[{"label":"Riz 2 kg","qty":1,"unit_price":3000}]'::jsonb, 'app', NULL, NULL, NULL, ref); r := r || '{"till_short":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('till_short', left(SQLERRM, 40)); END;
  x := public.pos_sale('[{"label":"Riz 1 kg","qty":1,"unit_price":1500}]'::jsonb, 'app', NULL, NULL, NULL, ref);
  r := r || jsonb_build_object('till_app', x ? 'receipt_code');
  BEGIN PERFORM public.pos_sale('[{"label":"Riz 1 kg","qty":1,"unit_price":1500}]'::jsonb, 'app', NULL, NULL, NULL, ref); r := r || '{"till_reuse":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('till_reuse', SQLERRM); END;

  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries GROUP BY txn_id HAVING sum(coalesce(debit,0)) <> sum(coalesce(credit,0))) z),
    'cod_flag', (SELECT enabled FROM feature_flags WHERE key = 'cash_on_delivery'));
  RAISE EXCEPTION 'RESULT %', r;
END $$;
