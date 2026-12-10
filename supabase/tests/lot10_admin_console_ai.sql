-- Admin console overview, platform assistant settings, personal assistant eligibility, ticket answers.
DO $$
DECLARE ad uuid := gen_random_uuid(); se uuid := gen_random_uuid(); bu uuid := gen_random_uuid();
  r jsonb; t uuid; log text := ''; ok boolean;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (ad, 'l10a_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (se, 'l10s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu, 'l10b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO user_roles (user_id, role) VALUES (ad, 'admin'), (se, 'seller');
  INSERT INTO support_tickets (user_id, subject, message) VALUES (bu, 'Colis', 'Où est mon colis ?') RETURNING id INTO t;
  SET LOCAL ROLE authenticated;

  -- Public: platform assistant readable by anyone
  r := get_platform_assistant();
  log := log || ' platform_assistant=' || CASE WHEN r ? 'name' AND r ? 'enabled' THEN 'ok' ELSE 'NO' END;

  -- Buyer: refused overview, not eligible for a personal assistant, cannot edit settings
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  BEGIN PERFORM admin_overview(); log := log || ' overview_refused=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' overview_refused=ok'; END;
  BEGIN PERFORM admin_answer_ticket(t, 'resolved', 'x'); log := log || ' answer_refused=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' answer_refused=ok'; END;
  r := my_assistant_status();
  log := log || ' buyer_not_eligible=' || CASE WHEN NOT (r->>'eligible')::boolean THEN 'ok' ELSE 'NO' END;
  UPDATE platform_ai_settings SET assistant_name = 'Pirate' WHERE id = 1;
  log := log || ' settings_locked=' || CASE WHEN (SELECT assistant_name FROM platform_ai_settings WHERE id = 1) IS DISTINCT FROM 'Pirate' THEN 'ok' ELSE 'NO' END;

  -- Seller: eligible
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', se, 'role','authenticated')::text, true);
  r := my_assistant_status();
  log := log || ' seller_eligible=' || CASE WHEN (r->>'eligible')::boolean AND (r->>'quota')::int >= 0 THEN 'ok' ELSE 'NO(' || r::text || ')' END;

  -- Admin: overview, AI overview, answer ticket
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ad, 'role','authenticated','aal','aal2')::text, true);
  r := admin_overview();
  log := log || ' overview=' || CASE WHEN (r->>'users')::int >= 3 AND jsonb_array_length(r->'daily') = 14 AND (r->'queue'->>'tickets')::int >= 1 THEN 'ok' ELSE 'NO(' || left(r::text, 200) || ')' END;
  r := admin_ai_overview();
  log := log || ' ai_overview=' || CASE WHEN r ? 'requests_24h' AND r ? 'by_action' THEN 'ok' ELSE 'NO' END;
  PERFORM admin_answer_ticket(t, 'resolved', 'Votre colis est en route.');
  RESET ROLE;
  ok := (SELECT status FROM support_tickets WHERE id = t) = 'resolved'
    AND EXISTS (SELECT 1 FROM notifications WHERE user_id = bu AND data->>'ticket_id' = t::text);
  log := log || ' ticket_answered=' || CASE WHEN ok THEN 'ok' ELSE 'NO' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
