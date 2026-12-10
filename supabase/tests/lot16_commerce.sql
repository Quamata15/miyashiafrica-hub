-- Lot 16 · commerce 16-38. One transaction, rolled back by the final RAISE (nothing is kept).
DO $$
DECLARE s uuid; b uuid; o uuid; pr uuid; r jsonb := '{}'; x jsonb; rid uuid; w1 uuid; w2 uuid; sub uuid; g uuid; bal_b numeric; bal_s numeric; drift0 jsonb; n int;
  now_s text := extract(epoch from now())::bigint::text; lid uuid;
BEGIN
  SELECT pf.user_id INTO s FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at OFFSET 1 LIMIT 1;
  SELECT pf.user_id INTO b FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE pf.user_id <> s AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') ORDER BY pf.created_at LIMIT 1;
  INSERT INTO user_roles (user_id, role) VALUES (s, 'seller') ON CONFLICT DO NOTHING;
  UPDATE shops SET vacation_mode = false, return_days = 7 WHERE owner_id = s;
  DELETE FROM wallet_freezes WHERE user_id IN (b, s);
  INSERT INTO products (seller_id, title, price, stock, is_active, location) VALUES (s, 'Test lot 16', 4000, 10, true, 'Lomé') RETURNING id INTO pr;
  INSERT INTO wallets (user_id, balance) VALUES (b, 0), (s, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 100000 WHERE user_id = b;
  -- balance minus transaction sum before the test (the top-up above is a direct write): only the change counts
  SELECT jsonb_object_agg(w.user_id, w.balance - (SELECT COALESCE(sum(amount), 0) FROM wallet_transactions t WHERE t.user_id = w.user_id AND COALESCE(t.status, 'completed') <> 'failed'))
    INTO drift0 FROM wallets w WHERE w.user_id IN (b, s);

  -- 33 · two warehouses: the product total follows, and a sale takes from the fullest one
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  INSERT INTO warehouses (owner_id, name, is_primary) VALUES (s, 'Boutique Bè', true) RETURNING id INTO w1;
  INSERT INTO warehouses (owner_id, name) VALUES (s, 'Dépôt Adidogomé') RETURNING id INTO w2;
  INSERT INTO warehouse_stock (warehouse_id, product_id, qty) VALUES (w1, pr, 3), (w2, pr, 5);
  r := r || jsonb_build_object('stock_total', (SELECT stock FROM products WHERE id = pr));
  BEGIN INSERT INTO warehouse_stock (warehouse_id, product_id, qty) VALUES (w1, (SELECT id FROM products WHERE seller_id <> s LIMIT 1), 1); r := r || '{"foreign_product_stock":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"foreign_product_stock":"denied"}'; END;

  -- 23 · live: only own products
  lid := public.schedule_live('Grand déstockage pagnes', now() + interval '1 day', 60, 'https://www.facebook.com/miyashi/live', ARRAY[pr]);
  r := r || jsonb_build_object('live_created', lid IS NOT NULL);
  BEGIN PERFORM public.schedule_live('Mauvais lien', now() + interval '1 day', 60, 'https://evil.example.com/x', ARRAY[pr]); r := r || '{"live_bad_url":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"live_bad_url":"denied"}'; END;

  -- buyer orders 2 from the wallet
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  x := public.place_order(jsonb_build_object('product_id', pr, 'quantity', 2, 'payment_mode', 'wallet', 'shipping_address', 'Lomé, Bè'));
  o := (x ->> 'order_id')::uuid;
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('after_sale_total', (SELECT stock FROM products WHERE id = pr),
    'after_sale_w1', (SELECT qty FROM warehouse_stock WHERE warehouse_id = w1 AND product_id = pr),
    'after_sale_w2', (SELECT qty FROM warehouse_stock WHERE warehouse_id = w2 AND product_id = pr));

  -- 35 · return: not before delivery, then requested → accepted → received → refunded from the seller's wallet
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.request_return(o, 'defective'); r := r || '{"return_before_delivery":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"return_before_delivery":"denied"}'; END;
  PERFORM set_config('role','postgres', true);
  UPDATE orders SET status = 'delivered', actual_delivery = now() WHERE id = o;
  PERFORM set_config('role','authenticated', true);
  rid := public.request_return(o, 'defective', 'Couture déchirée');
  BEGIN PERFORM public.request_return(o, 'defective'); r := r || '{"return_twice":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"return_twice":"denied"}'; END;
  BEGIN PERFORM public.confirm_return_received(rid); r := r || '{"buyer_confirms_own_return":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"buyer_confirms_own_return":"denied"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',s,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM public.seller_decide_return(rid, true, 'OK');
  PERFORM set_config('role','postgres', true);
  bal_b := (SELECT balance FROM wallets WHERE user_id = b);
  bal_s := (SELECT balance FROM wallets WHERE user_id = s);
  PERFORM set_config('role','authenticated', true);
  x := public.confirm_return_received(rid);
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('return', x, 'buyer_refunded', (SELECT balance FROM wallets WHERE user_id = b) - bal_b,
    'seller_debited', bal_s - (SELECT balance FROM wallets WHERE user_id = s), 'order_status', (SELECT status FROM orders WHERE id = o),
    'stock_back', (SELECT stock FROM products WHERE id = pr), 'w1_back', (SELECT qty FROM warehouse_stock WHERE warehouse_id = w1 AND product_id = pr));

  -- 30 · subscription: created by the buyer, ordered by the daily job from the wallet
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  sub := public.subscribe_product(pr, 1, 30, NULL);
  BEGIN PERFORM public.set_product_subscription(sub, 'hack'); r := r || '{"sub_bad_action":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"sub_bad_action":"denied"}'; END;
  PERFORM set_config('role','postgres', true);
  bal_b := (SELECT balance FROM wallets WHERE user_id = b);
  x := to_jsonb(public.run_product_subscriptions());
  r := r || jsonb_build_object('subs_run', x,
    'sub_next', (SELECT next_at - current_date FROM product_subscriptions WHERE id = sub),
    'sub_order', (SELECT source FROM orders WHERE id = (SELECT last_order_id FROM product_subscriptions WHERE id = sub)),
    'sub_paid', bal_b - (SELECT balance FROM wallets WHERE user_id = b));

  -- 29 · automatic instalment
  INSERT INTO savings_goals (user_id, title, target_amount, saved_amount, status, plan, installments, installment_amount, interval_days, next_due_date, autopay)
  VALUES (b, 'Test épargne auto', 9000, 0, 'active', 'installments', 3, 3000, 7, current_date, true) RETURNING id INTO g;
  bal_b := (SELECT balance FROM wallets WHERE user_id = b);
  x := to_jsonb(public.run_savings_autopay());
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('autopay_run', x, 'autopay_saved', (SELECT saved_amount FROM savings_goals WHERE id = g),
    'autopay_debited', bal_b - (SELECT balance FROM wallets WHERE user_id = b), 'autopay_next', (SELECT next_due_date - current_date FROM savings_goals WHERE id = g));

  -- 27 / 28 · lesson checked on the server, points once; challenges claim once
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  x := public.complete_lesson('paiement-app', ARRAY[0, 0, 0]);
  r := r || jsonb_build_object('lesson_wrong', x -> 'passed');
  x := public.complete_lesson('paiement-app', ARRAY[1, 0, 2]);
  r := r || jsonb_build_object('lesson_ok', x -> 'passed', 'lesson_points', x -> 'points');
  x := public.complete_lesson('paiement-app', ARRAY[1, 0, 2]);
  r := r || jsonb_build_object('lesson_points_again', x -> 'points');
  x := public.claim_challenge('learn_1');
  r := r || jsonb_build_object('challenge_points', x -> 'points');
  BEGIN PERFORM public.claim_challenge('learn_1'); r := r || '{"challenge_twice":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"challenge_twice":"denied"}'; END;
  BEGIN PERFORM public.claim_challenge('review_3'); r := r || '{"challenge_unfinished":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || '{"challenge_unfinished":"denied"}'; END;
  r := r || jsonb_build_object('badges', (SELECT jsonb_agg(e ->> 'key') FROM jsonb_array_elements(public.my_badges()) e));

  -- 22 · review video must come from the platform bucket
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object(
    'foreign_video_ok', 'https://evil.example.com/v.mp4' ~ '^https://decycxufopbagjdpejul\.supabase\.co/storage/v1/object/public/review-videos/[0-9a-f-]{36}/[A-Za-z0-9._-]+$',
    'own_video_ok', ('https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/review-videos/' || b || '/1.mp4') ~ '^https://decycxufopbagjdpejul\.supabase\.co/storage/v1/object/public/review-videos/[0-9a-f-]{36}/[A-Za-z0-9._-]+$',
    'video_check_installed', EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_video_url_check'));

  -- money stays balanced for both accounts
  r := r || jsonb_build_object('unbalanced', (SELECT count(*) FROM wallets w WHERE w.user_id IN (b, s)
    AND w.balance - (SELECT COALESCE(sum(amount), 0) FROM wallet_transactions t WHERE t.user_id = w.user_id AND COALESCE(t.status, 'completed') <> 'failed')
        <> (drift0 ->> w.user_id::text)::numeric),
    'ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries e JOIN wallet_transactions t ON t.id = e.txn_id
        WHERE t.user_id IN (b, s) AND t.created_at >= now() GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) q));

  RAISE EXCEPTION 'RESULT %', r;
END $$;
