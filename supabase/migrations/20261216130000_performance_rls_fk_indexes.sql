-- Performance (Supabase advisors):
-- 1. RLS policies call auth.uid() / auth.jwt() / auth.role() once per query instead of once per row
--    (same rule, only wrapped in a sub-select).
-- 2. Every foreign key gets a covering index (faster joins and deletes).
-- Idempotent: already wrapped calls and existing indexes are left alone.

DO $perf$
DECLARE pol record; v_qual text; v_check text; v_sql text; n int := 0;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies
    WHERE schemaname = 'public'
      AND (COALESCE(qual, '') ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)' OR COALESCE(with_check, '') ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)')
  LOOP
    v_qual := regexp_replace(pol.qual, '(?<!SELECT )auth\.(uid|jwt|role)\(\)', '(SELECT auth.\1())', 'g');
    v_check := regexp_replace(pol.with_check, '(?<!SELECT )auth\.(uid|jwt|role)\(\)', '(SELECT auth.\1())', 'g');
    v_sql := format('ALTER POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    IF v_qual IS NOT NULL THEN v_sql := v_sql || ' USING (' || v_qual || ')'; END IF;
    IF v_check IS NOT NULL THEN v_sql := v_sql || ' WITH CHECK (' || v_check || ')'; END IF;
    EXECUTE v_sql;
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'policies rewritten: %', n;
END $perf$;

DO $fk$
DECLARE r record; v_name text; n int := 0;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conrelid, cl.relname, a.attname, c.conkey[1] AS col
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = cl.relnamespace AND ns.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
      AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
  LOOP
    v_name := left(r.relname || '_' || r.attname, 55) || '_fkidx';
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%I)', v_name, r.tbl, r.attname);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'foreign key indexes created: %', n;
END $fk$;
