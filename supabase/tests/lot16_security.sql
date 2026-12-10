-- Lot 16 · security 1-15. One transaction, rolled back by the final RAISE (nothing is kept).
DO $$
DECLARE a uuid; m uuid; b uuid; r jsonb := '{}'; x jsonb; tx uuid; sess uuid := gen_random_uuid(); i int;
  now_s text := extract(epoch from now())::bigint::text; bal numeric; v_id uuid;
BEGIN
  SELECT user_id INTO a FROM user_roles WHERE role = 'admin' LIMIT 1;
  SELECT pf.user_id INTO b FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = pf.user_id AND ur.role = 'admin') AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = pf.user_id AND f.status = 'verified') ORDER BY pf.created_at LIMIT 1;
  SELECT pf.user_id INTO m FROM profiles pf JOIN auth.users au ON au.id = pf.user_id AND NOT au.is_anonymous
   WHERE pf.user_id NOT IN (a, b) ORDER BY pf.created_at LIMIT 1;
  DELETE FROM security_events WHERE user_id = b;
  DELETE FROM wallet_freezes WHERE user_id = b;
  DELETE FROM known_devices WHERE user_id = b;
  INSERT INTO wallets (user_id, balance) VALUES (b, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 500000 WHERE user_id = b;

  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);

  -- 13 · vault needs 2FA; with the vault on, QR payments stop
  BEGIN PERFORM public.set_wallet_vault(true); r := r || '{"vault_without_mfa":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('vault_without_mfa', split_part(SQLERRM, '|', 1)); END;
  PERFORM set_config('role','postgres', true);
  INSERT INTO wallet_vault (user_id, enabled) VALUES (b, true) ON CONFLICT (user_id) DO UPDATE SET enabled = true;
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.wallet_pay_merchant(m, 1000, 'test'); r := r || '{"qr_in_vault":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('qr_in_vault', split_part(SQLERRM, '|', 1)); END;
  r := r || jsonb_build_object('status_vault', public.my_security_status() -> 'vault');
  PERFORM set_config('role','postgres', true);
  DELETE FROM wallet_vault WHERE user_id = b;

  -- 1 · new device: 25 000 F cap during the first 24 h
  INSERT INTO known_devices (user_id, device_hash, label, first_seen) VALUES (b, 'old-device', 'Ancien', now() - interval '30 days');
  INSERT INTO auth.sessions (id, user_id, created_at, updated_at, user_agent, ip)
  VALUES (sess, b, now(), now(), 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile', '41.207.10.20');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','session_id',sess,'amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM set_config('role','authenticated', true);
  r := r || jsonb_build_object('new_device', public.my_security_status() -> 'new_device');
  x := public.wallet_pay_merchant(m, 20000, 'petit achat');
  r := r || jsonb_build_object('new_device_small_ok', x ? 'ref');
  BEGIN PERFORM public.wallet_pay_merchant(m, 10000, 'dépasse'); r := r || '{"new_device_cap":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('new_device_cap', split_part(SQLERRM, '|', 1)); END;
  PERFORM set_config('role','postgres', true);
  DELETE FROM auth.sessions WHERE id = sess;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);

  -- 8 · many payees in one hour: preventive freeze, then every exit is blocked
  FOR i IN 1..11 LOOP
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status, metadata)
    VALUES (b, 'qr_payment', -500, 'test anomalie', gen_random_uuid(), 'completed', jsonb_build_object('merchant', gen_random_uuid()));
  END LOOP;
  PERFORM public.scan_wallet_anomalies();
  r := r || jsonb_build_object('frozen', EXISTS (SELECT 1 FROM wallet_freezes WHERE user_id = b AND lifted_at IS NULL),
    'staff_alerted', EXISTS (SELECT 1 FROM notifications WHERE user_id = a AND title = 'Portefeuille gelé automatiquement' AND created_at > now() - interval '1 minute'));
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.wallet_pay_merchant(m, 1000, 'test'); r := r || '{"pay_when_frozen":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('pay_when_frozen', split_part(SQLERRM, '|', 1)); END;
  r := r || jsonb_build_object('status_frozen', (public.my_security_status() ->> 'frozen') IS NOT NULL);
  -- a regular user cannot lift it
  BEGIN PERFORM public.admin_wallet_unfreeze(b, 'moi'); r := r || '{"self_unfreeze":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('self_unfreeze', SQLERRM); END;
  -- admin lifts it
  PERFORM set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated','aal','aal2','amr',json_build_array(json_build_object('method','totp','timestamp',now_s)))::text, true);
  PERFORM public.admin_wallet_unfreeze(b, 'vérifié');
  r := r || jsonb_build_object('unfrozen', NOT EXISTS (SELECT 1 FROM wallet_freezes WHERE user_id = b AND lifted_at IS NULL));

  -- 9 · a large pending withdrawal cannot be paid before its delay, and the owner can cancel it
  PERFORM set_config('role','postgres', true);
  bal := (SELECT balance FROM wallets WHERE user_id = b);
  UPDATE wallets SET balance = balance - 400000, total_withdrawn = total_withdrawn + 400000 WHERE user_id = b;
  INSERT INTO wallet_transactions (user_id, type, amount, description, status, metadata)
  VALUES (b, 'withdrawal', -400000, 'Retrait test', 'pending', jsonb_build_object('release_at', now() + interval '24 hours', 'phone_masked', '****1234'))
  RETURNING id INTO tx;
  PERFORM set_config('role','authenticated', true);
  BEGIN PERFORM public.admin_withdrawal_decide(tx, 'paid', 'test'); r := r || '{"pay_before_delay":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('pay_before_delay', left(SQLERRM, 40)); END;
  r := r || jsonb_build_object('admin_flag', (SELECT flags FROM public.admin_withdrawals('pending') w WHERE w.id = tx));
  PERFORM set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  BEGIN PERFORM public.cancel_my_withdrawal(tx); r := r || '{"cancel_other":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('cancel_other', SQLERRM); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  r := r || jsonb_build_object('pending_listed', (SELECT count(*) FROM public.my_pending_withdrawals() w WHERE w.id = tx));
  PERFORM public.cancel_my_withdrawal(tx);
  r := r || jsonb_build_object('balance_restored', (SELECT balance FROM wallets WHERE user_id = b) = bal,
    'tx_status', (SELECT status FROM wallet_transactions WHERE id = tx));

  -- 7 · own activity log only
  r := r || jsonb_build_object('activity_rows', (SELECT count(*) FROM public.my_activity_log(50)) > 0,
    'activity_foreign', (SELECT count(*) FROM public.my_activity_log(300) l WHERE l.category = 'money' AND l.detail ->> 'description' = 'Paiement QR reçu'));

  -- 2 · fingerprint registered (hashed), admin-only listing
  PERFORM public.register_device_fp(repeat('ab', 32));
  BEGIN PERFORM * FROM public.admin_linked_accounts(); r := r || '{"linked_by_user":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('linked_by_user', SQLERRM); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated','aal','aal1','amr',json_build_array(json_build_object('method','password','timestamp',now_s)))::text, true);
  PERFORM public.register_device_fp(repeat('ab', 32));
  PERFORM set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated','aal','aal2','amr',json_build_array(json_build_object('method','totp','timestamp',now_s)))::text, true);
  r := r || jsonb_build_object('linked_found', (SELECT accounts FROM public.admin_linked_accounts() l WHERE l.fp_hash = md5('miyashi-fp|' || repeat('ab', 32))),
    'raw_fp_stored', EXISTS (SELECT 1 FROM device_fingerprints WHERE fp_hash = repeat('ab', 32)));

  -- 5 · secret rotation list (names only)
  r := r || jsonb_build_object('secrets_tracked', (SELECT count(*) FROM public.admin_secret_rotation()));

  -- 14 · anonymous report accepted, but the reports are not readable without admin rights
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role','anon', true);
  PERFORM public.report_vulnerability('Test de faille fictive', 'Description de test suffisamment longue pour passer.', NULL);
  r := r || jsonb_build_object('vuln_submitted', true);
  BEGIN r := r || jsonb_build_object('anon_reads_reports', (SELECT count(*) FROM vulnerability_reports));
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('anon_reads_reports', 'denied'); END;
  BEGIN PERFORM public.webhook_first_seen('x', 'y'); r := r || '{"anon_webhook_fn":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('anon_webhook_fn', 'denied'); END;
  BEGIN PERFORM public._backup_key(); r := r || '{"anon_backup_key":"NOT BLOCKED"}';
  EXCEPTION WHEN others THEN r := r || jsonb_build_object('anon_backup_key', 'denied'); END;
  -- 15 · the processing register is public
  r := r || jsonb_build_object('register_rows', (SELECT count(*) FROM processing_register));

  -- 4 · replayed webhook delivery is refused
  PERFORM set_config('role','postgres', true);
  r := r || jsonb_build_object('webhook_first', public.webhook_first_seen('fedapay', 'abc123'), 'webhook_replay', public.webhook_first_seen('fedapay', 'abc123'));
  -- 6 · restore drill runs and records its result; the backup key exists in Vault
  x := public.backup_restore_drill();
  r := r || jsonb_build_object('drill_recorded', (SELECT count(*) FROM backup_drills) > 0, 'drill', x -> 'issues', 'backup_key_len', length(public._backup_key()));

  RAISE EXCEPTION 'RESULT %', r;
END $$;
