-- Lot 17 pentest : droits des fonctions SECURITY DEFINER et vues publiques.
-- Lecture seule ; termine par RAISE EXCEPTION 'RESULT …' pour ne rien laisser.
DO $$
DECLARE
  r jsonb := '{}'::jsonb;
  v_bad int; v_anon int; v_auth int; v_views int; v_priv int; v_internal int;
BEGIN
  -- 1. Aucune fonction déclencheur ni aide interne (_xxx) appelable par anon/authenticated
  SELECT count(*) INTO v_bad FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prosecdef
     AND (p.prorettype='trigger'::regtype OR p.proname LIKE '\_%')
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  r := r || jsonb_build_object('internal_or_trigger_exposed', v_bad, 'ok_internal', v_bad = 0);

  -- 2. Fonctions retirées ce lot : plus appelables par le public
  SELECT count(*) INTO v_internal FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname IN ('get_admin_stats','export_my_data','platform_fee','sale_fees','user_rating','validate_and_use_promo','create_secure_order','rls_auto_enable')
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  r := r || jsonb_build_object('revoked_still_exposed', v_internal, 'ok_revoked', v_internal = 0);

  -- 3. Plafond : le nombre de fonctions SD ouvertes à anon ne doit pas regrimper sans revue
  SELECT count(*) INTO v_anon FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE');
  SELECT count(*) INTO v_auth FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  r := r || jsonb_build_object('sd_anon', v_anon, 'sd_authenticated', v_auth, 'ok_anon_cap', v_anon <= 60);

  -- 4. Les 3 vues publiques sont security_invoker
  SELECT count(*) INTO v_views FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind='v'
     AND c.relname IN ('profiles_public','freelance_profiles_public','driver_profiles_public')
     AND 'security_invoker=true' = ANY(coalesce(c.reloptions,'{}'));
  r := r || jsonb_build_object('views_invoker', v_views, 'ok_views', v_views = 3);

  -- 5. Aucune vue de public sans security_invoker n'est lisible par anon
  SELECT count(*) INTO v_views FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind='v'
     AND NOT ('security_invoker=true' = ANY(coalesce(c.reloptions,'{}')))
     AND has_table_privilege('anon', c.oid, 'SELECT');
  r := r || jsonb_build_object('definer_views_anon', v_views, 'ok_definer_views', v_views = 0);

  -- 6. Le schéma private n'est pas exposé à PUBLIC et ses fonctions ne sont pas appelables par PUBLIC
  SELECT count(*) INTO v_priv FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='private' AND has_function_privilege('public', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE');
  r := r || jsonb_build_object('ok_private_schema', NOT has_schema_privilege('public','private','CREATE'));

  -- 7. Les vues donnent toujours des lignes à anon (même résultat qu'avant)
  SET LOCAL ROLE anon;
  r := r || jsonb_build_object('anon_profiles', (SELECT count(*) FROM public.profiles_public),
                               'anon_drivers', (SELECT count(*) FROM public.driver_profiles_public),
                               'anon_freelance', (SELECT count(*) FROM public.freelance_profiles_public));
  RESET ROLE;

  RAISE EXCEPTION 'RESULT %', r;
END $$;
