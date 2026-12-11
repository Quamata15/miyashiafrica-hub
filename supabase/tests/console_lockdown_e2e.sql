-- Admin console lockdown: team rights only from a device approved by the primary admin, 5 failures lock the console,
-- optional IP / country rules, no self-lockout, tables closed to the API. One transaction, rolled back.
-- API calls are simulated with request.headers (Cloudflare address + device token). Any "=NO" is a failure.
DO $$
DECLARE p uuid := gen_random_uuid(); s uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  t1 text := repeat('a', 64); t2 text := repeat('b', 64); log text := ''; msg text; j jsonb; dev uuid; ip_id uuid; i int;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (p, 'cl-p@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (s, 'cl-s@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (x, 'cl-x@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());
  INSERT INTO user_roles (user_id, role) VALUES (p, 'admin'), (s, 'support');
  UPDATE console_settings SET primary_admin = p, ip_allowlist_on = false, countries = NULL WHERE id = 1;

  -- 1. outside the API (SQL editor, cron): the 2FA rule alone
  PERFORM set_config('request.headers', '', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  log := log || ' sql_context=' || CASE WHEN is_admin() THEN 'ok' ELSE 'NO' END;

  -- 2. from the API without an approved device: no admin rights anywhere
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG')::text, true);
  log := log || ' no_device=' || CASE WHEN NOT is_admin() AND NOT has_role(p, 'admin') AND cardinality(my_staff_teams()) = 0 THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t1)::text, true);
  j := console_status();
  log := log || ' status_none=' || CASE WHEN (j->>'console')::boolean AND j->>'device' = 'none' AND (j->>'is_primary')::boolean THEN 'ok' ELSE 'NO(' || j::text || ')' END;

  -- 3. registering needs the 2FA code; the primary admin's first device opens the system
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  BEGIN PERFORM console_register_device('PC bureau'); log := log || ' register_needs_2fa=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' register_needs_2fa=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := console_register_device('PC bureau');
  log := log || ' primary_bootstrap=' || CASE WHEN j->>'status' = 'approved' AND is_admin() AND has_role(p, 'admin') THEN 'ok' ELSE 'NO' END;
  log := log || ' token_hashed=' || CASE WHEN NOT EXISTS (SELECT 1 FROM console_devices WHERE token_hash = t1) THEN 'ok' ELSE 'NO' END;

  -- 4. a staff member's device waits for the primary admin
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  j := console_register_device('Téléphone support');
  log := log || ' staff_pending=' || CASE WHEN j->>'status' = 'pending' AND NOT is_staff('support') THEN 'ok' ELSE 'NO' END;
  log := log || ' primary_notified=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = p AND title = 'Nouvel appareil pour la console') THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM console_admin_overview(); log := log || ' staff_no_overview=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' staff_no_overview=ok'; END;
  SELECT id INTO dev FROM console_devices WHERE user_id = s;
  BEGIN PERFORM console_decide_device(dev, 'approve'); log := log || ' self_approve=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' self_approve=ok'; END;
  -- a normal account sees nothing at all
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', x, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  log := log || ' stranger_hidden=' || CASE WHEN NOT (console_status()->>'console')::boolean THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM console_register_device('x'); log := log || ' stranger_register=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_register=ok'; END;

  -- primary admin approves
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t1)::text, true);
  j := console_admin_overview();
  log := log || ' overview=' || CASE WHEN (SELECT count(*) FROM jsonb_array_elements(j->'devices') e WHERE e->>'id' IN (SELECT id::text FROM console_devices WHERE user_id IN (p, s))) = 2 THEN 'ok' ELSE 'NO' END;
  PERFORM console_decide_device(dev, 'approve');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  log := log || ' staff_approved=' || CASE WHEN is_staff('support') AND has_role(s, 'support') THEN 'ok' ELSE 'NO' END;
  -- the token alone, with another account, gives nothing
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  log := log || ' token_bound_to_user=' || CASE WHEN NOT is_admin() THEN 'ok' ELSE 'NO' END;

  -- 5. too many devices waiting counts as a failure; 5 failures lock the console
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  FOR i IN 1..3 LOOP
    PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'x-miyashi-device', repeat(chr(99 + i), 64))::text, true);
    PERFORM console_register_device('Appareil ' || i);
  END LOOP;
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'x-miyashi-device', repeat('9', 64))::text, true);
  j := console_register_device('Encore un');
  log := log || ' pending_cap=' || CASE WHEN NOT (j->>'success')::boolean AND NOT EXISTS (SELECT 1 FROM console_devices WHERE token_hash = encode(sha256(convert_to(repeat('9', 64), 'UTF8')), 'hex')) THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  FOR i IN 1..2 LOOP PERFORM console_fail('mfa'); END LOOP;  -- + the refused 4th device = 3 failures
  PERFORM console_fail('mfa');
  log := log || ' four_not_locked=' || CASE WHEN is_staff('support') THEN 'ok' ELSE 'NO' END;
  j := console_fail('mfa');
  log := log || ' fifth_locks=' || CASE WHEN (j->>'locked')::boolean AND NOT is_staff('support') AND (console_status()->>'locked_until') IS NOT NULL THEN 'ok' ELSE 'NO(' || j::text || ')' END;
  log := log || ' lock_alert=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = p AND title LIKE 'Console d''administration bloquée') THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t1)::text, true);
  PERFORM console_unlock(s);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.4', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  log := log || ' unlocked=' || CASE WHEN is_staff('support') THEN 'ok' ELSE 'NO' END;

  -- 6. network rules: no self-lockout, then only allowed addresses / countries
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t1)::text, true);
  BEGIN PERFORM console_set_network(true, NULL); log := log || ' no_self_lockout=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' no_self_lockout=ok'; END;
  BEGIN PERFORM console_allow_ip('0.0.0.0/0', 'tout'); log := log || ' range_too_wide=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' range_too_wide=ok'; END;
  PERFORM console_allow_ip('41.1.2.3', 'Bureau');
  PERFORM console_set_network(true, ARRAY['tg', 'BJ']);
  log := log || ' primary_still_in=' || CASE WHEN is_admin() THEN 'ok' ELSE 'NO' END;
  SELECT id INTO ip_id FROM console_ip_allowlist WHERE cidr = '41.1.2.3/32';
  BEGIN PERFORM console_remove_ip(ip_id); log := log || ' keep_own_ip=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' keep_own_ip=ok'; END;
  -- staff from an address outside the list
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '9.9.9.9', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  j := console_status();
  log := log || ' foreign_ip_blocked=' || CASE WHEN NOT (j->>'network_ok')::boolean AND NOT is_staff('support') THEN 'ok' ELSE 'NO' END;
  -- the same staff from the office, then from a country outside the list
  PERFORM console_unlock(s) FROM (SELECT 1) z WHERE false;
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  j := console_status();
  log := log || ' office_ok=' || CASE WHEN (j->>'network_ok')::boolean AND is_staff('support') THEN 'ok' ELSE 'NO(' || j::text || ')' END;
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'FR', 'x-miyashi-device', t2)::text, true);
  j := console_status();
  log := log || ' country_blocked=' || CASE WHEN NOT (j->>'network_ok')::boolean AND NOT is_staff('support') THEN 'ok' ELSE 'NO' END;

  -- 7. a revoked device loses everything; the primary admin cannot remove the device in use
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t1)::text, true);
  PERFORM console_decide_device(dev, 'revoke');
  BEGIN PERFORM console_decide_device((SELECT id FROM console_devices WHERE user_id = p), 'revoke'); log := log || ' keep_own_device=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' keep_own_device=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM set_config('request.headers', jsonb_build_object('cf-connecting-ip', '41.1.2.3', 'cf-ipcountry', 'TG', 'x-miyashi-device', t2)::text, true);
  log := log || ' revoked=' || CASE WHEN NOT is_staff('support') AND console_status()->>'device' = 'revoked' THEN 'ok' ELSE 'NO' END;

  -- 8. closed to the API; recovery only from the SQL editor
  log := log || ' tables_closed=' || CASE WHEN NOT has_table_privilege('authenticated', 'public.console_devices', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.console_settings', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.console_events', 'INSERT') THEN 'ok' ELSE 'NO' END;
  log := log || ' recover_not_api=' || CASE WHEN NOT has_function_privilege('authenticated', 'public.console_recover_primary()', 'EXECUTE') THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM console_recover_primary(); log := log || ' recover_refuses_api=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' recover_refuses_api=ok'; END;
  PERFORM set_config('request.headers', '', true);
  PERFORM console_recover_primary();
  log := log || ' recovered=' || CASE WHEN NOT EXISTS (SELECT 1 FROM console_devices WHERE user_id = p AND status = 'approved')
    AND NOT (SELECT ip_allowlist_on FROM console_settings WHERE id = 1) THEN 'ok' ELSE 'NO' END;

  RAISE EXCEPTION 'RESULT:%', log;
END $$;
