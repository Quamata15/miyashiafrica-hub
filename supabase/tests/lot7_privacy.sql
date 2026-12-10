-- Personal data: consents, rights requests, breach register, retention. Always rolled back.
DO $$
DECLARE u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); adm uuid; rq uuid; r jsonb; log text := '';
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (u, 'l7u_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (o, 'l7o_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  SELECT user_id INTO adm FROM user_roles WHERE role = 'admin' LIMIT 1;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role','authenticated')::text, true);
  PERFORM record_consent('terms', '2026-12', true, '{}', 'tg');
  PERFORM record_consent('cookies', '2', true, '{"analytics":true,"personalization":false,"ip":"1.2.3.4"}');
  log := log || ' consents=' || CASE WHEN (SELECT count(*) FROM consent_records WHERE user_id = u) = 2 THEN 'ok' ELSE 'NO' END;
  log := log || ' no_ip=' || CASE WHEN NOT EXISTS (SELECT 1 FROM consent_records WHERE user_id = u AND details ? 'ip') THEN 'ok' ELSE 'NO' END;
  log := log || ' country_upper=' || CASE WHEN (SELECT country FROM consent_records WHERE user_id = u AND kind = 'terms') = 'TG' THEN 'ok' ELSE 'NO' END;
  log := log || ' cookie_pref=' || CASE WHEN (SELECT cookie_consent->>'analytics' FROM user_preferences WHERE user_id = u) = 'true' THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM record_consent('spam', '1', true); log := log || ' bad_kind=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' bad_kind=ok'; END;

  rq := submit_data_request('deletion', 'Merci de supprimer mon compte');
  log := log || ' request_due_30d=' || CASE WHEN (SELECT due_at::date FROM data_requests WHERE id = rq) = (now() + interval '30 days')::date THEN 'ok' ELSE 'NO' END;
  log := log || ' admin_notified=' || CASE WHEN adm IS NULL OR EXISTS (SELECT 1 FROM notifications WHERE user_id = adm AND data->>'data_request_id' = rq::text) THEN 'ok' ELSE 'NO' END;
  r := export_my_data_v2();
  log := log || ' export_has_consents=' || CASE WHEN jsonb_array_length(r->'consents') = 2 AND jsonb_array_length(r->'data_requests') = 1 THEN 'ok' ELSE 'NO' END;

  -- Another user sees nothing of it
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', o, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  log := log || ' rls_consents=' || CASE WHEN (SELECT count(*) FROM consent_records WHERE user_id = u) = 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' rls_requests=' || CASE WHEN (SELECT count(*) FROM data_requests WHERE user_id = u) = 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' rls_incidents=' || CASE WHEN (SELECT count(*) FROM data_incidents) = 0 THEN 'ok' ELSE 'NO' END;
  BEGIN INSERT INTO data_incidents (title) VALUES ('x'); log := log || ' incident_insert_blocked=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' incident_insert_blocked=ok'; END;
  RESET ROLE;

  -- Admin closes the request: the user is notified
  IF adm IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', adm, 'role','authenticated','aal','aal2')::text, true);
    UPDATE data_requests SET status = 'done', response = 'Compte supprimé.' WHERE id = rq;
    log := log || ' closed_notified=' || CASE WHEN (SELECT closed_at FROM data_requests WHERE id = rq) IS NOT NULL
      AND EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND title = 'Demande traitée') THEN 'ok' ELSE 'NO' END;
  END IF;

  -- Retention
  INSERT INTO notifications (user_id, type, title, message, is_read, created_at) VALUES (u, 'system', 'vieille', 'x', true, now() - interval '13 months');
  r := purge_expired_personal_data();
  log := log || ' purge_old_notif=' || CASE WHEN NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND title = 'vieille') THEN 'ok' ELSE 'NO' END;
  log := log || ' purge_keeps_recent=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND title = 'Demande traitée') OR adm IS NULL THEN 'ok' ELSE 'NO' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
