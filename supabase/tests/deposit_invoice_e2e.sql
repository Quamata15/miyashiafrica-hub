-- A rental deposit goes to the owner only for damage backed by a repair invoice, and never more than the invoice.
-- Without an invoice 7 days after the damage report, the deposit returns to the renter. One transaction, rolled back.
-- Any "=NO" in the result is a failure.
DO $$
DECLARE ow uuid := gen_random_uuid(); ri uuid := gen_random_uuid(); xx uuid := gen_random_uuid();
  a uuid := (SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1);
  t1 uuid; t2 uuid; t3 uuid; p1 text; p3 text; log text := ''; msg text; b_ri numeric; b_ow numeric;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (ow, 'di-ow@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (ri, 'di-ri@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (xx, 'di-xx@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());
  INSERT INTO wallets (user_id) VALUES (ow), (ri), (xx) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO user_roles (user_id, role) VALUES (ow, 'chauffeur') ON CONFLICT DO NOTHING;
  -- three self-drive rentals under way, paid from the wallet, 50 000 F deposit held
  INSERT INTO mobility_trips (rider_id, provider_id, kind, service, pickup_address, price, payment_mode, amount_held, deposit, deposit_held, status, started_at)
  VALUES (ri, ow, 'rental', 'rental', 'Agence Bè', 20000, 'wallet', 20000, 50000, 50000, 'in_progress', now()) RETURNING id INTO t1;
  INSERT INTO mobility_trips (rider_id, provider_id, kind, service, pickup_address, price, payment_mode, amount_held, deposit, deposit_held, status, started_at)
  VALUES (ri, ow, 'rental', 'rental', 'Agence Bè', 20000, 'wallet', 20000, 50000, 50000, 'in_progress', now()) RETURNING id INTO t2;
  INSERT INTO mobility_trips (rider_id, provider_id, kind, service, pickup_address, price, payment_mode, amount_held, deposit, deposit_held, status, started_at)
  VALUES (ri, ow, 'rental', 'rental', 'Agence Bè', 20000, 'wallet', 20000, 50000, 50000, 'in_progress', now()) RETURNING id INTO t3;
  p1 := ow || '/mob-' || t1 || '/facture.jpg';
  p3 := ow || '/mob-' || t3 || '/facture.pdf';

  -- 1. damage reported without invoice: the deposit stays blocked
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ow, 'role', 'authenticated')::text, true);
  PERFORM advance_mobility(t1, 'complete', 'Rétroviseur cassé et portière rayée');
  log := log || ' damage_holds=' || CASE WHEN (SELECT status = 'disputed' AND deposit_held = 50000 AND damage_reported_at IS NOT NULL AND damage_invoice_path IS NULL FROM mobility_trips WHERE id = t1) THEN 'ok' ELSE 'NO' END;

  -- 2. staff cannot give the deposit to the owner without an invoice
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  BEGIN PERFORM admin_resolve_mobility(t1, 0, 30000, 'Dégâts constatés'); log := log || ' staff_no_invoice=NO';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' staff_no_invoice=' || CASE WHEN msg LIKE '%facture%' THEN 'ok' ELSE 'NO(' || msg || ')' END; END;

  -- 3. the owner attaches the invoice: a file must really be there, in this trip's folder
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ow, 'role', 'authenticated')::text, true);
  BEGIN PERFORM mobility_attach_damage_invoice(t1, p1, 30000); log := log || ' invoice_file_needed=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' invoice_file_needed=ok'; END;
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('repair-invoices', p1, ow), ('repair-invoices', p3, ow),
    ('repair-invoices', ow || '/mob-' || t2 || '/autre.jpg', ow);
  BEGIN PERFORM mobility_attach_damage_invoice(t1, ow || '/mob-' || t2 || '/autre.jpg', 30000); log := log || ' invoice_other_trip=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' invoice_other_trip=ok'; END;
  PERFORM mobility_attach_damage_invoice(t1, p1, 30000);
  log := log || ' invoice_saved=' || CASE WHEN (SELECT damage_invoice_path = p1 AND damage_amount = 30000 FROM mobility_trips WHERE id = t1) THEN 'ok' ELSE 'NO' END;

  -- 4. who can open the invoice: the renter yes, a stranger no
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ri, 'role', 'authenticated')::text, true);
  log := log || ' renter_reads=' || CASE WHEN _invoice_can_read(p1) THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', xx, 'role', 'authenticated')::text, true);
  log := log || ' stranger_blocked=' || CASE WHEN NOT _invoice_can_read(p1) THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM mobility_attach_damage_invoice(t1, p1, 1); log := log || ' stranger_attach=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_attach=ok'; END;

  -- 5. staff decision capped at the invoice; the rest of the deposit goes back to the renter
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  BEGIN PERFORM admin_resolve_mobility(t1, 0, 40000, 'Dégâts constatés'); log := log || ' staff_over_invoice=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' staff_over_invoice=ok'; END;
  b_ri := (SELECT balance FROM wallets WHERE user_id = ri); b_ow := (SELECT balance FROM wallets WHERE user_id = ow);
  PERFORM admin_resolve_mobility(t1, 0, 30000, 'Facture du rétroviseur vérifiée');
  log := log || ' split_ok=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = ri) = b_ri + 20000 AND (SELECT balance FROM wallets WHERE user_id = ow) = b_ow + 30000
    AND (SELECT status = 'completed' AND deposit_held = 0 FROM mobility_trips WHERE id = t1) THEN 'ok' ELSE 'NO' END;

  -- 6. invoice given at return
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ow, 'role', 'authenticated')::text, true);
  PERFORM advance_mobility(t3, 'complete', 'Pare-choc enfoncé', p3, 45000);
  log := log || ' invoice_at_return=' || CASE WHEN (SELECT damage_amount = 45000 AND damage_invoice_path = p3 AND status = 'disputed' FROM mobility_trips WHERE id = t3) THEN 'ok' ELSE 'NO' END;

  -- 7. no invoice after 7 days: the deposit goes back to the renter on its own
  PERFORM advance_mobility(t2, 'complete', 'Siège taché');
  UPDATE mobility_trips SET damage_reported_at = now() - interval '8 days' WHERE id = t2;
  BEGIN PERFORM mobility_attach_damage_invoice(t2, ow || '/mob-' || t2 || '/autre.jpg', 5000); log := log || ' late_invoice=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' late_invoice=ok'; END;
  PERFORM set_config('request.jwt.claims', '', true);
  b_ri := (SELECT balance FROM wallets WHERE user_id = ri);
  PERFORM expire_mobility();
  log := log || ' auto_return=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = ri) = b_ri + 50000
    AND (SELECT status = 'completed' AND deposit_held = 0 FROM mobility_trips WHERE id = t2)
    AND (SELECT deposit_held FROM mobility_trips WHERE id = t3) = 50000 THEN 'ok' ELSE 'NO' END;

  RAISE EXCEPTION 'RESULT %', '{"log":"' || btrim(log) || '"}';
END $$;
