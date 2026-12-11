-- Account verification by the team is immediate: staff switch, KYC review by a moderator, guard against
-- self-verification, notifications and audit log. One transaction, rolled back. Any "=NO" is a failure.
DO $$
DECLARE m uuid := gen_random_uuid(); u uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  log text := ''; j jsonb; d1 uuid; d2 uuid; d3 uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (m, 'iv-m@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (u, 'iv-u@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (x, 'iv-x@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());
  INSERT INTO profiles (user_id, full_name) VALUES (m, 'Modo Test'), (u, 'Ama Test'), (x, 'Kofi Test') ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO user_roles (user_id, role) VALUES (m, 'moderator');
  PERFORM set_config('request.headers', '', true);

  -- 1. an ordinary account cannot verify itself, neither directly nor by the RPC
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', x, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  UPDATE profiles SET is_verified = true WHERE user_id = x;
  log := log || ' self_direct=' || CASE WHEN NOT (SELECT COALESCE(is_verified,false) FROM profiles WHERE user_id = x) THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM admin_set_verified(x, true); log := log || ' self_rpc=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' self_rpc=ok'; END;
  BEGIN PERFORM admin_set_verified(u, true); log := log || ' stranger_rpc=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' stranger_rpc=ok'; END;
  -- the flag cannot be smuggled in by the client: set_config is per transaction and the RPC is the only writer
  -- 2. moderator without 2FA: refused
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', m, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  BEGIN PERFORM admin_set_verified(u, true); log := log || ' needs_2fa=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' needs_2fa=ok'; END;
  -- 3. moderator with 2FA: immediate
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', m, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := admin_set_verified(u, true);
  log := log || ' verify=' || CASE WHEN (j->>'changed')::boolean AND (SELECT is_verified FROM profiles WHERE user_id = u) THEN 'ok' ELSE 'NO(' || j::text || ')' END;
  log := log || ' notified=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND type = 'kyc_verified') THEN 'ok' ELSE 'NO' END;
  log := log || ' logged=' || CASE WHEN EXISTS (SELECT 1 FROM admin_audit_log WHERE actor_id = m AND action = 'verify_account' AND target_id = u::text) THEN 'ok' ELSE 'NO' END;
  log := log || ' flag_cleared=' || CASE WHEN COALESCE(current_setting('miyashi.verify', true), '') = '' THEN 'ok' ELSE 'NO' END;
  j := admin_set_verified(u, true);
  log := log || ' idempotent=' || CASE WHEN NOT (j->>'changed')::boolean THEN 'ok' ELSE 'NO' END;
  j := admin_set_verified(u, false, 'Document expiré');
  log := log || ' unverify=' || CASE WHEN NOT (SELECT is_verified FROM profiles WHERE user_id = u) AND EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND title = 'Vérification retirée' AND message LIKE '%Document expiré%') THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM admin_set_verified(m, true); log := log || ' staff_self=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' staff_self=ok'; END;

  -- 4. after the RPC, a plain update by the user still cannot flip it
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  UPDATE profiles SET is_verified = true, bio = 'Couturière à Lomé' WHERE user_id = u;
  log := log || ' user_cannot_flip=' || CASE WHEN NOT (SELECT is_verified FROM profiles WHERE user_id = u) AND (SELECT bio FROM profiles WHERE user_id = u) = 'Couturière à Lomé' THEN 'ok' ELSE 'NO' END;

  -- 5. KYC: a moderator approving the last required document verifies at once
  INSERT INTO kyc_documents (id, user_id, document_type, document_url, status) VALUES
    (gen_random_uuid(), u, 'selfie_verification', u || '/s.jpg', 'pending'),
    (gen_random_uuid(), u, 'cni_recto', u || '/r.jpg', 'pending'),
    (gen_random_uuid(), u, 'cni_verso', u || '/v.jpg', 'pending');
  SELECT id INTO d1 FROM kyc_documents WHERE user_id = u AND document_type = 'selfie_verification';
  SELECT id INTO d2 FROM kyc_documents WHERE user_id = u AND document_type = 'cni_recto';
  SELECT id INTO d3 FROM kyc_documents WHERE user_id = u AND document_type = 'cni_verso';
  BEGIN PERFORM admin_review_kyc(d1, 'approved'); log := log || ' user_review_own=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' user_review_own=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', m, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  BEGIN PERFORM admin_review_kyc(d1, 'maybe'); log := log || ' bad_status=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' bad_status=ok'; END;
  j := admin_review_kyc(d2, 'rejected', 'Photo floue');
  log := log || ' reject=' || CASE WHEN (SELECT status = 'rejected' AND rejection_reason = 'Photo floue' FROM kyc_documents WHERE id = d2)
       AND EXISTS (SELECT 1 FROM notifications WHERE user_id = u AND type = 'kyc_rejected' AND message LIKE '%Photo floue%') THEN 'ok' ELSE 'NO' END;
  j := admin_review_kyc(d1, 'approved');
  log := log || ' partial_not_verified=' || CASE WHEN NOT (j->>'verified')::boolean THEN 'ok' ELSE 'NO' END;
  j := admin_review_kyc(d2, 'approved');
  j := admin_review_kyc(d3, 'approved');
  log := log || ' kyc_verified_now=' || CASE WHEN (j->>'verified')::boolean AND (SELECT is_verified FROM profiles WHERE user_id = u) THEN 'ok' ELSE 'NO(' || j::text || ')' END;
  log := log || ' kyc_notified_once=' || CASE WHEN (SELECT count(*) FROM notifications WHERE user_id = u AND type = 'kyc_verified' AND title = 'Profil vérifié') = 1 THEN 'ok' ELSE 'NO' END;
  log := log || ' kyc_logged=' || CASE WHEN (SELECT count(*) FROM admin_audit_log WHERE actor_id = m AND action LIKE 'kyc_%' AND target_table = 'kyc_documents') >= 4 THEN 'ok' ELSE 'NO' END;

  RAISE EXCEPTION 'RESULT %', log;
END $$;
