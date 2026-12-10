-- Lot 15 (#6-18): guests, lockout, staff roles, four-eyes approvals, tamper-evident journal, anti-scam chat. Rolled back by the final RAISE.
DO $$
DECLARE
  U uuid := (SELECT p.user_id FROM profiles p JOIN auth.users au ON au.id=p.user_id AND NOT au.is_anonymous WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='admin') ORDER BY p.created_at OFFSET 0 LIMIT 1);
  F uuid := (SELECT p.user_id FROM profiles p JOIN auth.users au ON au.id=p.user_id AND NOT au.is_anonymous WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='admin') ORDER BY p.created_at OFFSET 1 LIMIT 1);
  G uuid := (SELECT p.user_id FROM profiles p JOIN auth.users au ON au.id=p.user_id AND NOT au.is_anonymous WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='admin') ORDER BY p.created_at OFFSET 2 LIMIT 1);
  A uuid := (SELECT user_id FROM user_roles WHERE role='admin' LIMIT 1);
  out jsonb := '{}'; now_ts bigint := extract(epoch from now())::bigint; tx uuid; ap uuid; v jsonb; mid uuid; conv uuid;
BEGIN
  -- guest (real anonymous account)
  UPDATE auth.users SET is_anonymous = true WHERE id = G;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',G,'role','authenticated','is_anonymous',true)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO products (seller_id, title, price) VALUES (G, 'x', 1000); out := out || '{"guest_product":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('guest_product', left(SQLERRM,70)); END;
  BEGIN PERFORM debit_wallet(1000,'tmoney','+228 90 11 22 33'); out := out || '{"guest_withdraw":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('guest_withdraw', split_part(SQLERRM,'|',1)); END;
  RESET ROLE;
  UPDATE auth.users SET is_anonymous = false WHERE id = G;

  -- a pending withdrawal of 150000 for U
  INSERT INTO wallet_transactions (user_id, type, amount, description, payment_method, status, metadata)
  VALUES (U, 'withdrawal', -150000, 'Retrait test', 'tmoney', 'pending', '{"phone":"+22890112233"}') RETURNING id INTO tx;
  -- F becomes finance staff
  INSERT INTO user_roles (user_id, role) VALUES (F, 'finance');
  -- admin tries to pay -> needs approval
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM admin_withdrawal_decide(tx, 'paid', 'ok'); out := out || '{"admin_pay":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('admin_pay', split_part(SQLERRM,'|',1)); END;
  out := out || jsonb_build_object('reveal', admin_reveal_payout(tx));
  ap := admin_request_approval('withdrawal_pay', jsonb_build_object('tx', tx, 'note', 'ok'), 150000, 'test');
  BEGIN PERFORM admin_decide_approval(ap, true); out := out || '{"self_approve":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('self_approve', left(SQLERRM,60)); END;
  out := out || jsonb_build_object('list_admin', (SELECT count(*) FROM admin_withdrawals('pending')));
  RESET ROLE;
  -- finance without 2FA
  PERFORM set_config('request.jwt.claims', json_build_object('sub',F,'role','authenticated','aal','aal1')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM admin_decide_approval(ap, true); out := out || '{"finance_aal1":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('finance_aal1', left(SQLERRM,60)); END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',F,'role','authenticated','aal','aal2')::text, true);
  SET LOCAL ROLE authenticated;
  out := out || jsonb_build_object('finance_decide', admin_decide_approval(ap, true));
  BEGIN PERFORM admin_disputes_unified(); out := out || '{"finance_disputes":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('finance_disputes', left(SQLERRM,40)); END;
  out := out || jsonb_build_object('finance_sees_tx', (SELECT count(*) FROM wallet_transactions WHERE id = tx));
  RESET ROLE;
  out := out || jsonb_build_object('tx_status', (SELECT status FROM wallet_transactions WHERE id = tx));
  -- reject path with reversal (small amount, no approval)
  INSERT INTO wallet_transactions (user_id, type, amount, description, payment_method, status) VALUES (U, 'withdrawal', -5000, 'x', 'tmoney', 'pending') RETURNING id INTO tx;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',F,'role','authenticated','aal','aal2')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM admin_withdrawal_decide(tx, 'rejected', 'numéro invalide');
  RESET ROLE;
  out := out || jsonb_build_object('reversal', (SELECT amount FROM wallet_transactions WHERE reference_id = tx AND type='withdrawal_reversal'),
     'ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) z));
  -- audit chain
  PERFORM set_config('request.jwt.claims', json_build_object('sub',A,'role','authenticated','aal','aal2')::text, true);
  SET LOCAL ROLE authenticated;
  out := out || jsonb_build_object('chain', admin_verify_audit_chain());
  BEGIN UPDATE admin_audit_log SET action = 'x' WHERE id = (SELECT max(id) FROM admin_audit_log); out := out || '{"tamper":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('tamper', left(SQLERRM,50)); END;
  RESET ROLE;
  BEGIN DELETE FROM admin_audit_log WHERE id = (SELECT max(id) FROM admin_audit_log); out := out || '{"tamper_owner":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('tamper_owner', left(SQLERRM,50)); END;
  -- scam
  out := out || jsonb_build_object('scam1', scam_signals('Envoie moi l''argent directement sur mon flooz stp'),
     'scam2', scam_signals('Donne-moi le code que tu as reçu par SMS'), 'scam3', scam_signals('voir https://bit.ly/abc et https://miyashiafrica-hub.vercel.app/p/1'),
     'clean', scam_signals('Bonjour, le produit est disponible en taille 42 ? Prix 15000 F'));
  -- login lockout progression
  PERFORM login_failed('lock@test.x') FROM generate_series(1,5);
  out := out || jsonb_build_object('lock1', (SELECT extract(epoch FROM locked_until-now())::int/60 FROM login_attempts WHERE email_hash=md5('lock@test.x')));
  PERFORM login_failed('lock@test.x') FROM generate_series(1,5);
  out := out || jsonb_build_object('lock2', (SELECT extract(epoch FROM locked_until-now())::int/60 FROM login_attempts WHERE email_hash=md5('lock@test.x')));
  out := out || jsonb_build_object('ua', _ua_label('Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/130 Mobile Safari'));
  RAISE EXCEPTION 'RESULT %', out;
END $$;
