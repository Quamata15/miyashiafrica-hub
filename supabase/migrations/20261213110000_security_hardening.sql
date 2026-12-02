-- Security hardening (advisor review, December 2026).
-- 1. Functions that only work for a signed-in user: not callable without a session (guests use an
--    anonymous session, which is "authenticated", so guest checkout is unaffected).
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.cancel_parcel(uuid)',
    'public.create_parcel(jsonb)',
    'public.get_my_agent()',
    'public.handover_to_driver(uuid, text)',
    'public.my_plan()',
    'public.quote_delivery(uuid, uuid, text, jsonb)',
    'public.set_driver_photo(text)',
    'public.get_delivery_live(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;

  -- 2. Internal helpers, used only by other server functions and triggers: no direct calls.
  FOREACH f IN ARRAY ARRAY[
    'public.commission_rate(uuid, text, numeric)',
    'public.current_plan(uuid)',
    'public.fill_delivery_points()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- 3. Fixed search path (no object substitution through a user-controlled schema).
ALTER FUNCTION public.km_between(double precision, double precision, double precision, double precision) SET search_path TO 'public';
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = 'ship_size_specs' LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path TO ''public''', r.sig);
  END LOOP;
END $$;

-- 4. Chat attachments: size limit and safe types (no HTML or SVG that could carry scripts).
UPDATE storage.buckets SET file_size_limit = 20971520,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','application/pdf',
    'audio/webm','audio/ogg','audio/mp4','audio/mpeg','video/mp4','video/webm',
    'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain']
WHERE id = 'chat-attachments';
UPDATE storage.buckets SET file_size_limit = 524288000 WHERE id = 'backups';
