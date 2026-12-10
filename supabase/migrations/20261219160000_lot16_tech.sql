-- Lot 16 · technique : recherche par photo (41), Web Vitals réels (44), tests A/B (45), file de tâches (46).
-- Rien d'externe : tout tourne dans la base et le navigateur.

-- ---------------------------------------------------------------------------
-- 41 · recherche par photo : empreinte visuelle de 64 nombres calculée dans le navigateur
--      (couleurs par zone + contours), comparée avec pgvector.
-- ---------------------------------------------------------------------------
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS visual_vec extensions.vector(64);

CREATE OR REPLACE FUNCTION public.set_product_visual(p_product uuid, p_vec real[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF p_vec IS NULL OR cardinality(p_vec) <> 64 OR EXISTS (SELECT 1 FROM unnest(p_vec) x WHERE x IS NULL OR x < 0 OR x > 1 OR x = 'NaN'::real) THEN
    RAISE EXCEPTION 'Empreinte invalide';
  END IF;
  UPDATE products SET visual_vec = p_vec::extensions.vector(64)
   WHERE id = p_product AND (seller_id = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.search_by_image(p_vec real[], p_limit int DEFAULT 24)
RETURNS TABLE (id uuid, title text, price numeric, images text[], location text, distance real)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF p_vec IS NULL OR cardinality(p_vec) <> 64 THEN RAISE EXCEPTION 'Empreinte invalide'; END IF;
  IF NOT public.hit_rate_limit('imgsearch:' || COALESCE(auth.uid()::text, 'anon'), 60, 3600) THEN RAISE EXCEPTION 'Trop de recherches, réessayez plus tard'; END IF;
  RETURN QUERY
    SELECT p.id, p.title, p.price::numeric, p.images, p.location, (p.visual_vec <-> p_vec::extensions.vector(64))::real
      FROM products p
     WHERE p.visual_vec IS NOT NULL AND p.is_active AND p.deleted_at IS NULL
     ORDER BY p.visual_vec <-> p_vec::extensions.vector(64)
     LIMIT LEAST(GREATEST(p_limit, 1), 48);
END $$;

-- products still without a fingerprint (admin backfill from the browser)
CREATE OR REPLACE FUNCTION public.admin_products_without_visual(p_limit int DEFAULT 50)
RETURNS TABLE (id uuid, image text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY SELECT p.id, p.images[1] FROM products p
    WHERE p.visual_vec IS NULL AND p.deleted_at IS NULL AND cardinality(p.images) > 0 ORDER BY p.created_at DESC LIMIT LEAST(p_limit, 200);
END $$;

-- ---------------------------------------------------------------------------
-- 44 · Web Vitals mesurés chez les vrais visiteurs (échantillon), sans outil externe
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.web_vitals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (name IN ('LCP', 'CLS', 'INP', 'FCP', 'TTFB')),
  value real NOT NULL CHECK (value >= 0 AND value < 600000),
  rating text CHECK (rating IN ('good', 'needs-improvement', 'poor')),
  path text CHECK (length(path) <= 200),
  connection text CHECK (length(connection) <= 20),
  device text CHECK (device IN ('mobile', 'desktop')),
  release text CHECK (length(release) <= 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_vitals_created_idx ON public.web_vitals (created_at);
ALTER TABLE public.web_vitals ENABLE ROW LEVEL SECURITY;  -- no policy: written by the function, read by admins through RPC

CREATE OR REPLACE FUNCTION public.log_web_vitals(p_metrics jsonb, p_path text, p_connection text DEFAULT NULL, p_device text DEFAULT NULL, p_release text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m jsonb;
BEGIN
  IF jsonb_typeof(p_metrics) <> 'array' OR jsonb_array_length(p_metrics) > 5 THEN RETURN; END IF;
  IF NOT public.hit_rate_limit('vitals:' || COALESCE(auth.uid()::text, left(md5(COALESCE(current_setting('request.headers', true), '')), 16)), 30, 3600) THEN RETURN; END IF;
  FOR m IN SELECT * FROM jsonb_array_elements(p_metrics) LOOP
    BEGIN
      INSERT INTO web_vitals (name, value, rating, path, connection, device, release)
      VALUES (m ->> 'name', (m ->> 'value')::real, m ->> 'rating', left(regexp_replace(COALESCE(p_path, ''), '[0-9a-f]{8}-[0-9a-f-]{27}', ':id', 'g'), 200),
              left(p_connection, 20), CASE WHEN p_device IN ('mobile', 'desktop') THEN p_device END, left(p_release, 40));
    EXCEPTION WHEN others THEN NULL;  -- ignore a malformed metric, keep the others
    END;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_web_vitals(p_days int DEFAULT 7)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN jsonb_build_object(
    'overall', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'name'), '[]') FROM (
      SELECT jsonb_build_object('name', name, 'device', device, 'n', count(*), 'p75', round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric, 3),
        'good', round(100.0 * count(*) FILTER (WHERE rating = 'good') / count(*))) x
      FROM web_vitals WHERE created_at > now() - make_interval(days => p_days) GROUP BY name, device) q),
    'worst_pages', (SELECT COALESCE(jsonb_agg(x), '[]') FROM (
      SELECT jsonb_build_object('path', path, 'n', count(*), 'lcp_p75', round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric)) x
      FROM web_vitals WHERE name = 'LCP' AND created_at > now() - make_interval(days => p_days)
      GROUP BY path HAVING count(*) >= 5 ORDER BY percentile_cont(0.75) WITHIN GROUP (ORDER BY value) DESC LIMIT 10) q));
END $$;

-- ---------------------------------------------------------------------------
-- 45 · tests A/B : variante stable par visiteur (calculée dans le navigateur), expositions et conversions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.experiments (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{3,40}$'),
  description text,
  variants text[] NOT NULL CHECK (cardinality(variants) BETWEEN 2 AND 4),
  weights int[] NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(weights) = cardinality(variants))
);
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "experiments public read" ON public.experiments;
CREATE POLICY "experiments public read" ON public.experiments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "experiments admin write" ON public.experiments;
CREATE POLICY "experiments admin write" ON public.experiments FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.experiment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  experiment text NOT NULL REFERENCES public.experiments(key) ON DELETE CASCADE,
  variant text NOT NULL,
  event text NOT NULL CHECK (event ~ '^[a-z_]{3,30}$'),
  session text NOT NULL CHECK (length(session) BETWEEN 8 AND 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (experiment, session, event)
);
ALTER TABLE public.experiment_events ENABLE ROW LEVEL SECURITY;  -- no policy: RPC only

CREATE OR REPLACE FUNCTION public.log_experiment(p_key text, p_variant text, p_event text, p_session text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM experiments WHERE key = p_key AND active AND p_variant = ANY (variants)) THEN RETURN; END IF;
  IF NOT public.hit_rate_limit('exp:' || left(p_session, 64), 60, 3600) THEN RETURN; END IF;
  INSERT INTO experiment_events (experiment, variant, event, session) VALUES (p_key, p_variant, p_event, p_session)
  ON CONFLICT (experiment, session, event) DO NOTHING;
EXCEPTION WHEN check_violation THEN RETURN;
END $$;

CREATE OR REPLACE FUNCTION public.admin_experiment_results()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', e.key, 'description', e.description, 'active', e.active, 'variants',
    (SELECT jsonb_agg(jsonb_build_object('variant', v,
       'exposed', (SELECT count(*) FROM experiment_events x WHERE x.experiment = e.key AND x.variant = v AND x.event = 'exposure'),
       'converted', (SELECT count(*) FROM experiment_events x WHERE x.experiment = e.key AND x.variant = v AND x.event <> 'exposure')))
     FROM unnest(e.variants) v))), '[]') FROM experiments e);
END $$;

INSERT INTO public.experiments (key, description, variants, weights)
VALUES ('product_cta', 'Libellé du bouton d''achat sur la fiche produit', ARRAY['acheter', 'commander'], ARRAY[50, 50])
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 46 · file de tâches en base : envoi différé, nouvelles tentatives, verrou SKIP LOCKED
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_queue (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('notify_followers', 'notify', 'reconcile')),
  payload jsonb NOT NULL DEFAULT '{}',
  run_at timestamptz NOT NULL DEFAULT now(),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS job_queue_ready_idx ON public.job_queue (run_at) WHERE status = 'queued';
ALTER TABLE public.job_queue ENABLE ROW LEVEL SECURITY;  -- no policy: internal

CREATE OR REPLACE FUNCTION public.enqueue_job(p_kind text, p_payload jsonb, p_delay interval DEFAULT '0')
RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO job_queue (kind, payload, run_at) VALUES (p_kind, COALESCE(p_payload, '{}'), now() + p_delay) RETURNING id
$$;

CREATE OR REPLACE FUNCTION public.run_job_queue(p_max int DEFAULT 50)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j job_queue; n int := 0;
BEGIN
  LOOP
    SELECT * INTO j FROM job_queue WHERE status = 'queued' AND run_at <= now() ORDER BY run_at, id FOR UPDATE SKIP LOCKED LIMIT 1;
    EXIT WHEN NOT FOUND OR n >= p_max;
    UPDATE job_queue SET status = 'running', attempts = attempts + 1 WHERE id = j.id;
    BEGIN
      IF j.kind = 'notify_followers' THEN
        INSERT INTO notifications (user_id, type, title, message, data)
        SELECT f.follower_id, j.payload ->> 'type', j.payload ->> 'title', j.payload ->> 'message', COALESCE(j.payload -> 'data', '{}')
          FROM follows f WHERE f.followed_id = (j.payload ->> 'user_id')::uuid LIMIT 20000;
      ELSIF j.kind = 'notify' THEN
        INSERT INTO notifications (user_id, type, title, message, data)
        VALUES ((j.payload ->> 'user_id')::uuid, j.payload ->> 'type', j.payload ->> 'title', j.payload ->> 'message', COALESCE(j.payload -> 'data', '{}'));
      ELSIF j.kind = 'reconcile' THEN
        PERFORM public.run_reconciliation();
      END IF;
      UPDATE job_queue SET status = 'done', finished_at = now(), last_error = NULL WHERE id = j.id;
    EXCEPTION WHEN others THEN
      UPDATE job_queue SET
        status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
        run_at = now() + make_interval(secs => 30 * power(2, attempts)),   -- 1 min, 2 min, 4 min…
        last_error = left(SQLERRM, 300),
        finished_at = CASE WHEN attempts >= max_attempts THEN now() END
      WHERE id = j.id;
    END;
    n := n + 1;
  END LOOP;
  DELETE FROM job_queue WHERE status = 'done' AND finished_at < now() - interval '7 days';
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.admin_job_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN jsonb_build_object(
    'counts', (SELECT COALESCE(jsonb_object_agg(status, c), '{}') FROM (SELECT status, count(*) c FROM job_queue GROUP BY status) q),
    'failed', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'error', last_error, 'at', finished_at) ORDER BY id DESC), '[]')
               FROM (SELECT * FROM job_queue WHERE status = 'failed' ORDER BY id DESC LIMIT 20) f));
END $$;

CREATE OR REPLACE FUNCTION public.admin_retry_job(p_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  UPDATE job_queue SET status = 'queued', attempts = 0, run_at = now(), last_error = NULL WHERE id = p_id AND status = 'failed';
END $$;

-- live announcements go through the queue instead of notifying thousands of followers inside the seller's request
CREATE OR REPLACE FUNCTION public.schedule_live(p_title text, p_starts_at timestamptz, p_duration int DEFAULT 60, p_stream_url text DEFAULT NULL,
  p_products uuid[] DEFAULT '{}', p_description text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); v_id uuid; v_name text;
BEGIN
  IF uid IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = uid AND role = 'seller') THEN RAISE EXCEPTION 'Réservé aux vendeurs'; END IF;
  IF p_starts_at < now() - interval '10 minutes' OR p_starts_at > now() + interval '60 days' THEN RAISE EXCEPTION 'Date du direct invalide'; END IF;
  IF NOT public.hit_rate_limit('live:' || uid, 10, 86400) THEN RAISE EXCEPTION 'Trop de directs programmés aujourd''hui'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_products, '{}')) x WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.id = x AND p.seller_id = uid AND p.deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'Choisissez uniquement vos propres articles';
  END IF;
  INSERT INTO live_sessions (seller_id, title, description, starts_at, duration_min, stream_url, product_ids)
  VALUES (uid, btrim(p_title), NULLIF(btrim(p_description), ''), p_starts_at, p_duration, NULLIF(btrim(p_stream_url), ''), COALESCE(p_products, '{}'))
  RETURNING id INTO v_id;
  SELECT COALESCE(s.name, pr.full_name, 'Une boutique') INTO v_name FROM profiles pr LEFT JOIN shops s ON s.owner_id = pr.user_id WHERE pr.user_id = uid;
  PERFORM public.enqueue_job('notify_followers', jsonb_build_object('user_id', uid, 'type', 'live', 'title', v_name || ' passe en direct',
    'message', btrim(p_title) || ' · ' || to_char(p_starts_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'),
    'data', jsonb_build_object('link', '/direct', 'live', v_id)));
  RETURN v_id;
END $$;

-- ---------------------------------------------------------------------------
-- grants and schedules
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.enqueue_job(text, jsonb, interval), public.run_job_queue(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_product_visual(uuid, real[]), public.admin_products_without_visual(int), public.admin_web_vitals(int),
  public.admin_experiment_results(), public.admin_job_queue(), public.admin_retry_job(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_product_visual(uuid, real[]), public.admin_products_without_visual(int), public.admin_web_vitals(int),
  public.admin_experiment_results(), public.admin_job_queue(), public.admin_retry_job(bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.search_by_image(real[], int), public.log_web_vitals(jsonb, text, text, text, text), public.log_experiment(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_by_image(real[], int), public.log_web_vitals(jsonb, text, text, text, text), public.log_experiment(text, text, text, text) TO anon, authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('miyashi-job-queue', 'miyashi-vitals-purge');
SELECT cron.schedule('miyashi-job-queue', '* * * * *', 'SELECT public.run_job_queue()');
SELECT cron.schedule('miyashi-vitals-purge', '41 3 * * *', $$DELETE FROM public.web_vitals WHERE created_at < now() - interval '90 days'; DELETE FROM public.experiment_events WHERE created_at < now() - interval '180 days'$$);
