-- Lot 15 (#1-11): recovery codes, step-up, 48 h hold, payout numbers, caps. Runs in one transaction, rolled back by the final RAISE.
DO $$
DECLARE
  U uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='admin') ORDER BY p.created_at OFFSET 0 LIMIT 1);
  F uuid := (SELECT p.user_id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='admin') ORDER BY p.created_at OFFSET 1 LIMIT 1);
  A uuid := (SELECT user_id FROM user_roles WHERE role='admin' LIMIT 1);
  out jsonb := '{}'; now_ts bigint := extract(epoch from now())::bigint; old_ts bigint := extract(epoch from now())::bigint - 3600;
  v jsonb; codes text[]; tx uuid; ap uuid; n int; fid uuid := gen_random_uuid();
  PROCEDURE_DUMMY int;
BEGIN
  -- make U old enough and funded
  UPDATE auth.users SET created_at = now() - interval '90 days' WHERE id = U;
  INSERT INTO wallets (user_id, balance) VALUES (U, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 300000 WHERE user_id = U;
  DELETE FROM user_roles WHERE user_id = U AND role IN ('seller','provider','driver','freelance','employer');
  DELETE FROM security_events WHERE user_id = U;

  -- 1. stale sign-in -> reauth required
  PERFORM set_config('request.jwt.claims', json_build_object('sub',U,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',old_ts)))::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM debit_wallet(10000,'tmoney','+228 90 11 22 33'); out := out || '{"stale":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('stale', split_part(SQLERRM,'|',1)); END;
  -- 2. fresh sign-in, first number -> ok
  PERFORM set_config('request.jwt.claims', json_build_object('sub',U,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_ts)))::text, true);
  BEGIN PERFORM debit_wallet(10000,'tmoney','+228 90 11 22 33'); out := out || '{"first":"ok"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('first', SQLERRM); END;
  out := out || jsonb_build_object('meta', (SELECT metadata FROM wallet_transactions WHERE user_id=U AND type='withdrawal' ORDER BY created_at DESC LIMIT 1));
  -- 3. other number -> must be added, then 48h
  BEGIN PERFORM debit_wallet(10000,'moov','+228 99 88 77 66'); out := out || '{"new_number":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('new_number', split_part(SQLERRM,'|',1)); END;
  v := add_payout_number('moov','+228 99 88 77 66'); out := out || jsonb_build_object('added_later', (v->>'usable_from')::timestamptz > now() + interval '47 hours');
  BEGIN PERFORM debit_wallet(10000,'moov','+228 99 88 77 66'); out := out || '{"new_number_used":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('new_number_used', split_part(SQLERRM,'|',1)); END;
  out := out || jsonb_build_object('numbers', (SELECT count(*) FROM my_payout_numbers()));
  -- 4. daily cap unverified 50000 (10000 used)
  BEGIN PERFORM debit_wallet(45000,'tmoney','+228 90 11 22 33'); out := out || '{"cap":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('cap', split_part(SQLERRM,'|',1)); END;
  out := out || jsonb_build_object('limits', withdrawal_limits());
  -- 5. sessions & status
  out := out || jsonb_build_object('status', my_security_status());
  RESET ROLE;
  -- 6. password change -> hold
  UPDATE auth.users SET encrypted_password = extensions.crypt('Xx123456!new', extensions.gen_salt('bf')) WHERE id = U;
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM debit_wallet(1000,'tmoney','+228 90 11 22 33'); out := out || '{"after_pwd":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('after_pwd', split_part(SQLERRM,'|',1)); END;
  out := out || jsonb_build_object('notif', (SELECT title FROM notifications WHERE user_id=U AND type='security' ORDER BY created_at DESC LIMIT 1));
  RESET ROLE;
  DELETE FROM security_events WHERE user_id = U;
  -- 7. seller with big balance and no 2FA
  INSERT INTO user_roles (user_id, role) VALUES (U, 'seller');
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM debit_wallet(1000,'tmoney','+228 90 11 22 33'); out := out || '{"mfa_required":"NOT BLOCKED"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('mfa_required', split_part(SQLERRM,'|',1)); END;
  RESET ROLE;
  -- 8. recovery codes: factor + aal2
  INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) VALUES (fid, U, 'test', 'totp', 'verified', now(), now(), 'X');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',U,'role','authenticated','aal','aal2','amr',json_build_array(json_build_object('method','totp','timestamp',now_ts)))::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM debit_wallet(1000,'tmoney','+228 90 11 22 33'); out := out || '{"with_mfa":"ok"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('with_mfa', SQLERRM); END;
  codes := generate_recovery_codes(); out := out || jsonb_build_object('codes', array_length(codes,1), 'sample', codes[1]);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',U,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_ts)))::text, true);
  out := out || jsonb_build_object('bad_code', use_recovery_code('AAAA-BBBB'));
  out := out || jsonb_build_object('good_code', use_recovery_code(lower(replace(codes[2],'-',''))));
  out := out || jsonb_build_object('reuse', use_recovery_code(codes[2]));
  RESET ROLE;
  out := out || jsonb_build_object('factors_left', (SELECT count(*) FROM auth.mfa_factors WHERE user_id=U), 'hold_kind', (SELECT kind FROM security_events WHERE user_id=U ORDER BY id DESC LIMIT 1));
  -- guests: see lot15_security_staff.sql (uses a real anonymous account)
  RAISE EXCEPTION 'RESULT %', out;
END $$;
