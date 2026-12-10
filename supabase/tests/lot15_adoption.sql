DO $$
DECLARE a uuid; b uuid; r jsonb := '{}'; x jsonb; e text; bal_a numeric; bal_b numeric; now_s text := extract(epoch from now())::bigint::text;
BEGIN
  SELECT p.user_id INTO a FROM profiles p JOIN auth.users au ON au.id=p.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id=p.user_id AND ur.role='admin') ORDER BY p.created_at OFFSET 0 LIMIT 1;
  SELECT p.user_id INTO b FROM profiles p JOIN auth.users au ON au.id=p.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id=p.user_id AND ur.role='admin') ORDER BY p.created_at OFFSET 1 LIMIT 1;
  DELETE FROM security_events WHERE user_id = a;
  INSERT INTO wallets (user_id, balance) VALUES (a, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 200000 WHERE user_id = a;
  SELECT balance INTO bal_b FROM wallets WHERE user_id=b;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  x := public.wallet_pay_merchant(b, 1500, 'test');
  r := r || jsonb_build_object('pay_small', x ->> 'amount');
  BEGIN PERFORM public.wallet_pay_merchant(a, 1500); EXCEPTION WHEN others THEN r := r || jsonb_build_object('self', SQLERRM); END;
  BEGIN PERFORM public.wallet_pay_merchant(b, 50); EXCEPTION WHEN others THEN r := r || jsonb_build_object('tiny', SQLERRM); END;
  -- stale sign-in and big amount -> step-up
  PERFORM set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',(extract(epoch from now())-7200)::bigint)))::text, true);
  BEGIN PERFORM public.wallet_pay_merchant(b, 60000); EXCEPTION WHEN others THEN r := r || jsonb_build_object('big_stale', left(SQLERRM,40)); END;
  r := r || jsonb_build_object('suggest', public.suggest_price('chaussure', NULL));
  r := r || jsonb_build_object('trust', public.trust_level(b) -> 'label', 'today', public.seller_today() ?& array['sales_today','views_today','trust']);
  r := r || jsonb_build_object('support', public.support_response_stats());
  PERFORM set_config('role','postgres', true);
  SELECT balance INTO bal_a FROM wallets WHERE user_id=a;
  r := r || jsonb_build_object('bal_a', bal_a, 'b_gain', (SELECT balance FROM wallets WHERE user_id=b) - COALESCE(bal_b,0),
    'unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries GROUP BY txn_id HAVING sum(coalesce(debit,0)) <> sum(coalesce(credit,0))) z),
    'reminders', public.smart_reminders() >= 0, 'translations', (SELECT count(*) FROM ui_translations));
  RAISE EXCEPTION 'RESULT %', r;
END $$;
