-- ============================================================================
-- Lot 16 · adoption et commerce (16-38)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 22 · avis vidéo (un clip court par avis, dans le stockage de la plateforme)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('review-videos', 'review-videos', true, 31457280, ARRAY['video/mp4', 'video/webm', 'video/quicktime'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "Review videos upload" ON storage.objects;
CREATE POLICY "Review videos upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'review-videos' AND (auth.uid())::text = (storage.foldername(name))[1] AND NOT public.is_guest());
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS video_url text;
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_video_url_check;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_video_url_check CHECK (
  video_url IS NULL OR video_url ~ '^https://decycxufopbagjdpejul\.supabase\.co/storage/v1/object/public/review-videos/[0-9a-f-]{36}/[A-Za-z0-9._-]+$');

-- ---------------------------------------------------------------------------
-- 23 · ventes en direct (le direct se fait sur Facebook, TikTok, YouTube ou Instagram ; l'achat dans l'app)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 4 AND 120),
  description text CHECK (length(description) <= 1000),
  starts_at timestamptz NOT NULL,
  duration_min int NOT NULL DEFAULT 60 CHECK (duration_min BETWEEN 10 AND 480),
  stream_url text CHECK (stream_url IS NULL OR stream_url ~* '^https://(www\.|m\.|web\.)?(facebook\.com|fb\.watch|tiktok\.com|youtube\.com|youtu\.be|instagram\.com)/'),
  product_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(product_ids) <= 30),
  cancelled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_sessions_starts_idx ON public.live_sessions (starts_at);
ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "live read" ON public.live_sessions;
CREATE POLICY "live read" ON public.live_sessions FOR SELECT TO anon, authenticated USING (NOT cancelled OR seller_id = auth.uid());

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
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT f.follower_id, 'live', v_name || ' passe en direct', btrim(p_title) || ' · ' || to_char(p_starts_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'),
         jsonb_build_object('link', '/direct', 'live', v_id)
  FROM follows f WHERE f.followed_id = uid LIMIT 5000;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_live(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE live_sessions SET cancelled = true WHERE id = p_id AND seller_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Direct introuvable'; END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 27 · badges (calculés) et défis de la semaine (récompensés en points fidélité)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.challenge_claims (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge text NOT NULL,
  week date NOT NULL,
  points int NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, challenge, week)
);
ALTER TABLE public.challenge_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own claims" ON public.challenge_claims;
CREATE POLICY "own claims" ON public.challenge_claims FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.my_badges(p_user uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := COALESCE(p_user, auth.uid()); v_sales int; v_buys int; v_deliv int; v_avg numeric; v_rev int; v_given int; v_lessons int; b jsonb := '[]';
BEGIN
  IF u IS NULL THEN RETURN b; END IF;
  SELECT count(*) FILTER (WHERE seller_id = u AND status IN ('delivered', 'completed')),
         count(*) FILTER (WHERE buyer_id = u AND status IN ('delivered', 'completed'))
    INTO v_sales, v_buys FROM orders WHERE seller_id = u OR buyer_id = u;
  SELECT count(*) INTO v_deliv FROM delivery_requests WHERE driver_id = u AND status = 'delivered';
  SELECT avg(rating), count(*) INTO v_avg, v_rev FROM reviews WHERE reviewed_user_id = u;
  SELECT count(*) INTO v_given FROM reviews WHERE reviewer_id = u;
  SELECT count(*) INTO v_lessons FROM academy_progress WHERE user_id = u AND passed;
  IF v_sales >= 1 THEN b := b || '[{"key":"first_sale","label":"Première vente","icon":"🎉"}]'; END IF;
  IF v_sales >= 10 THEN b := b || '[{"key":"sales_10","label":"10 ventes","icon":"🛍️"}]'; END IF;
  IF v_sales >= 100 THEN b := b || '[{"key":"sales_100","label":"100 ventes","icon":"🏆"}]'; END IF;
  IF v_rev >= 10 AND v_avg >= 4.8 THEN b := b || '[{"key":"top_rated","label":"Note 4,8+","icon":"⭐"}]'; END IF;
  IF v_buys >= 10 THEN b := b || '[{"key":"loyal_buyer","label":"Client fidèle","icon":"💛"}]'; END IF;
  IF v_deliv >= 50 THEN b := b || '[{"key":"courier_50","label":"50 livraisons","icon":"🛵"}]'; END IF;
  IF v_given >= 5 THEN b := b || '[{"key":"reviewer","label":"Donne son avis","icon":"💬"}]'; END IF;
  IF v_lessons >= 3 THEN b := b || '[{"key":"academy","label":"Diplômé de l''Académie","icon":"🎓"}]'; END IF;
  IF EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = u AND status = 'verified') THEN b := b || '[{"key":"secured","label":"Compte protégé","icon":"🛡️"}]'; END IF;
  IF EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = u AND status IN ('approved', 'verified')) THEN b := b || '[{"key":"verified","label":"Identité vérifiée","icon":"✅"}]'; END IF;
  RETURN b;
END $$;

-- weekly challenges: progress since Monday, claimable once per week
CREATE OR REPLACE FUNCTION public.my_challenges()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); w date := date_trunc('week', now())::date; v jsonb := '[]'; c record;
BEGIN
  IF u IS NULL THEN RETURN v; END IF;
  FOR c IN
    SELECT * FROM (VALUES
      ('sell_5', 'Vendez 5 articles', 5, 150, (SELECT count(*) FROM orders WHERE seller_id = u AND created_at >= w AND payment_status = 'paid')::int,
        EXISTS (SELECT 1 FROM user_roles WHERE user_id = u AND role = 'seller')),
      ('deliver_10', 'Livrez 10 colis', 10, 200, (SELECT count(*) FROM delivery_requests WHERE driver_id = u AND status = 'delivered' AND updated_at >= w)::int,
        EXISTS (SELECT 1 FROM user_roles WHERE user_id = u AND role = 'driver')),
      ('review_3', 'Donnez 3 avis', 3, 60, (SELECT count(*) FROM reviews WHERE reviewer_id = u AND created_at >= w)::int, true),
      ('buy_2', 'Faites 2 achats', 2, 50, (SELECT count(*) FROM orders WHERE buyer_id = u AND created_at >= w AND payment_status = 'paid')::int, true),
      ('learn_1', 'Terminez une leçon de l''Académie', 1, 40, (SELECT count(*) FROM academy_progress WHERE user_id = u AND passed AND passed_at >= w)::int, true)
    ) t(key, label, goal, points, progress, eligible)
  LOOP
    CONTINUE WHEN NOT c.eligible;
    v := v || jsonb_build_array(jsonb_build_object('key', c.key, 'label', c.label, 'goal', c.goal, 'points', c.points,
      'progress', LEAST(c.progress, c.goal), 'claimed', EXISTS (SELECT 1 FROM challenge_claims WHERE user_id = u AND challenge = c.key AND week = w)));
  END LOOP;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.claim_challenge(p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); w date := date_trunc('week', now())::date; c jsonb;
BEGIN
  IF u IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT x INTO c FROM jsonb_array_elements(public.my_challenges()) x WHERE x ->> 'key' = p_key;
  IF c IS NULL THEN RAISE EXCEPTION 'Défi introuvable'; END IF;
  IF (c ->> 'progress')::int < (c ->> 'goal')::int THEN RAISE EXCEPTION 'Défi pas encore terminé'; END IF;
  INSERT INTO challenge_claims (user_id, challenge, week, points) VALUES (u, p_key, w, (c ->> 'points')::int);
  PERFORM public.award_loyalty_points(u, (c ->> 'points')::int, 'challenge', 'Défi : ' || (c ->> 'label'), NULL);
  RETURN jsonb_build_object('points', (c ->> 'points')::int);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Récompense déjà reçue cette semaine';
END $$;

-- ---------------------------------------------------------------------------
-- 28 · Académie : leçons courtes avec quiz
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.academy_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lesson text NOT NULL,
  score int NOT NULL CHECK (score BETWEEN 0 AND 100),
  passed boolean NOT NULL,
  passed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson)
);
ALTER TABLE public.academy_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own progress" ON public.academy_progress;
CREATE POLICY "own progress" ON public.academy_progress FOR SELECT TO authenticated USING (user_id = auth.uid());

-- answers are checked on the server; the client only sends the chosen options
CREATE OR REPLACE FUNCTION public.complete_lesson(p_lesson text, p_answers int[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); v_key int[]; v_ok int := 0; i int; v_score int; v_passed boolean; v_first boolean;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('lesson:' || u, 60, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  v_key := CASE p_lesson
    WHEN 'paiement-app' THEN ARRAY[1, 0, 2]
    WHEN 'securite-compte' THEN ARRAY[2, 1, 0]
    WHEN 'bien-vendre' THEN ARRAY[0, 2, 1]
    WHEN 'photos-produits' THEN ARRAY[1, 1, 0]
    WHEN 'livrer-proprement' THEN ARRAY[2, 0, 1]
    WHEN 'litiges-retours' THEN ARRAY[0, 1, 2]
  END;
  IF v_key IS NULL THEN RAISE EXCEPTION 'Leçon inconnue'; END IF;
  IF p_answers IS NULL OR cardinality(p_answers) <> cardinality(v_key) THEN RAISE EXCEPTION 'Répondez à toutes les questions'; END IF;
  FOR i IN 1..cardinality(v_key) LOOP IF p_answers[i] = v_key[i] THEN v_ok := v_ok + 1; END IF; END LOOP;
  v_score := round(100.0 * v_ok / cardinality(v_key));
  v_passed := v_ok = cardinality(v_key);
  v_first := v_passed AND NOT EXISTS (SELECT 1 FROM academy_progress WHERE user_id = u AND lesson = p_lesson AND passed);
  INSERT INTO academy_progress (user_id, lesson, score, passed) VALUES (u, p_lesson, v_score, v_passed)
  ON CONFLICT (user_id, lesson) DO UPDATE SET score = GREATEST(academy_progress.score, EXCLUDED.score),
    passed = academy_progress.passed OR EXCLUDED.passed,
    passed_at = CASE WHEN academy_progress.passed THEN academy_progress.passed_at ELSE now() END;
  IF v_first THEN PERFORM public.award_loyalty_points(u, 30, 'academy', 'Leçon réussie : ' || p_lesson, NULL); END IF;
  RETURN jsonb_build_object('score', v_score, 'passed', v_passed, 'points', CASE WHEN v_first THEN 30 ELSE 0 END,
    'wrong', (SELECT COALESCE(jsonb_agg(q.n), '[]') FROM generate_subscripts(v_key, 1) AS q(n) WHERE p_answers[q.n] <> v_key[q.n]));
END $$;

-- ---------------------------------------------------------------------------
-- 29 · versements d'épargne automatiques depuis le portefeuille
-- ---------------------------------------------------------------------------
ALTER TABLE public.savings_goals ADD COLUMN IF NOT EXISTS autopay boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_savings_autopay(p_goal uuid, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE savings_goals SET autopay = p_on WHERE id = p_goal AND user_id = auth.uid() AND plan = 'installments' AND status IN ('active', 'pending_seller');
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan en tranches introuvable'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.run_savings_autopay()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g record; n int := 0; v_res jsonb;
BEGIN
  FOR g IN SELECT id, user_id, title, installment_amount, target_amount - saved_amount AS left_amount
           FROM savings_goals WHERE autopay AND status = 'active' AND plan = 'installments' AND next_due_date <= current_date
           ORDER BY next_due_date LIMIT 500
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', g.user_id, 'role', 'authenticated')::text, true);
    BEGIN
      v_res := public.contribute_savings(g.id, LEAST(g.installment_amount, g.left_amount));
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (g.user_id, 'savings', 'Tranche versée automatiquement',
        to_char(LEAST(g.installment_amount, g.left_amount), 'FM999G999G999') || ' F versés pour « ' || g.title || ' ».', jsonb_build_object('link', '/epargne'));
      n := n + 1;
    EXCEPTION WHEN others THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (g.user_id, 'savings', 'Tranche non versée',
        'Solde insuffisant pour « ' || g.title || ' ». Rechargez votre portefeuille : la tranche sera reprise demain.', jsonb_build_object('link', '/wallet'));
    END;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- 30 · abonnements : un produit commandé automatiquement à intervalle régulier
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid,
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  every_days int NOT NULL CHECK (every_days IN (7, 14, 30, 60, 90)),
  address_id uuid,
  fulfillment_method text NOT NULL DEFAULT 'delivery',
  next_at date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  last_order_id uuid,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_subscriptions_due_idx ON public.product_subscriptions (next_at) WHERE status = 'active';
ALTER TABLE public.product_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own subs" ON public.product_subscriptions;
CREATE POLICY "own subs" ON public.product_subscriptions FOR SELECT TO authenticated USING (buyer_id = auth.uid());

CREATE OR REPLACE FUNCTION public.subscribe_product(p_product uuid, p_quantity int, p_every_days int, p_address uuid DEFAULT NULL,
  p_variant uuid DEFAULT NULL, p_first date DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); v_id uuid;
BEGIN
  IF u IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez un compte pour vous abonner'; END IF;
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = p_product AND is_active AND deleted_at IS NULL AND seller_id <> u) THEN RAISE EXCEPTION 'Produit indisponible'; END IF;
  IF p_address IS NOT NULL AND NOT EXISTS (SELECT 1 FROM addresses WHERE id = p_address AND user_id = u) THEN RAISE EXCEPTION 'Adresse introuvable'; END IF;
  IF (SELECT count(*) FROM product_subscriptions WHERE buyer_id = u AND status <> 'cancelled') >= 20 THEN RAISE EXCEPTION 'Maximum 20 abonnements'; END IF;
  INSERT INTO product_subscriptions (buyer_id, product_id, variant_id, quantity, every_days, address_id, next_at)
  VALUES (u, p_product, p_variant, p_quantity, p_every_days, p_address, GREATEST(COALESCE(p_first, current_date), current_date))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_product_subscription(p_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_action NOT IN ('pause', 'resume', 'cancel', 'skip') THEN RAISE EXCEPTION 'Action inconnue'; END IF;
  UPDATE product_subscriptions SET
    status = CASE p_action WHEN 'pause' THEN 'paused' WHEN 'resume' THEN 'active' WHEN 'cancel' THEN 'cancelled' ELSE status END,
    next_at = CASE WHEN p_action = 'skip' THEN next_at + every_days WHEN p_action = 'resume' THEN GREATEST(next_at, current_date) ELSE next_at END
  WHERE id = p_id AND buyer_id = auth.uid() AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Abonnement introuvable'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.run_product_subscriptions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; n int := 0; v_res jsonb; v_title text;
BEGIN
  FOR s IN SELECT * FROM product_subscriptions WHERE status = 'active' AND next_at <= current_date ORDER BY next_at LIMIT 500 FOR UPDATE SKIP LOCKED LOOP
    SELECT title INTO v_title FROM products WHERE id = s.product_id;
    BEGIN
      v_res := public._place_order(s.buyer_id, jsonb_build_object('product_id', s.product_id, 'variant_id', s.variant_id, 'quantity', s.quantity,
        'payment_mode', 'wallet', 'address_id', s.address_id, 'fulfillment_method', s.fulfillment_method, 'source', 'subscription', 'source_id', s.id));
      UPDATE product_subscriptions SET next_at = next_at + every_days, last_order_id = (v_res ->> 'order_id')::uuid, last_error = NULL WHERE id = s.id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.buyer_id, 'order', 'Commande d''abonnement passée',
        COALESCE(v_title, 'Votre article') || ' × ' || s.quantity || ', payé depuis votre portefeuille.', jsonb_build_object('link', '/dashboard'));
      n := n + 1;
    EXCEPTION WHEN others THEN
      UPDATE product_subscriptions SET last_error = left(SQLERRM, 200), next_at = next_at + 1 WHERE id = s.id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.buyer_id, 'order', 'Abonnement en attente',
        COALESCE(v_title, 'Votre article') || ' : ' || left(regexp_replace(SQLERRM, '^[A-Z_]+\|', ''), 140) || '. Nouvel essai demain.', jsonb_build_object('link', '/abonnements'));
    END;
  END LOOP;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- 33 · plusieurs entrepôts : stock par lieu, total du produit tenu à jour automatiquement
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  address text,
  city text,
  lat double precision, lng double precision,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS warehouses_primary_key ON public.warehouses (owner_id) WHERE is_primary;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own warehouses" ON public.warehouses;
CREATE POLICY "own warehouses" ON public.warehouses FOR ALL TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.warehouse_stock (
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  qty int NOT NULL DEFAULT 0 CHECK (qty >= 0),
  PRIMARY KEY (warehouse_id, product_id)
);
ALTER TABLE public.warehouse_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own warehouse stock" ON public.warehouse_stock;
CREATE POLICY "own warehouse stock" ON public.warehouse_stock FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM warehouses w WHERE w.id = warehouse_id AND w.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM warehouses w WHERE w.id = warehouse_id AND w.owner_id = auth.uid())
              AND EXISTS (SELECT 1 FROM products p WHERE p.id = product_id AND p.seller_id = auth.uid()));

-- warehouse quantities → product total
CREATE OR REPLACE FUNCTION public._wh_to_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid := COALESCE(NEW.product_id, OLD.product_id);
BEGIN
  IF current_setting('miyashi.wh_sync', true) = 'product' THEN RETURN NULL; END IF;
  PERFORM set_config('miyashi.wh_sync', 'warehouse', true);
  UPDATE products SET stock = (SELECT COALESCE(sum(qty), 0) FROM warehouse_stock WHERE product_id = pid) WHERE id = pid;
  PERFORM set_config('miyashi.wh_sync', '', true);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS wh_to_product ON public.warehouse_stock;
CREATE TRIGGER wh_to_product AFTER INSERT OR UPDATE OR DELETE ON public.warehouse_stock FOR EACH ROW EXECUTE FUNCTION public._wh_to_product();

-- product stock changes (orders, cancellations, edits) → warehouses: sales leave from the fullest place, returns go to the main one
CREATE OR REPLACE FUNCTION public._product_to_wh() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d int := COALESCE(NEW.stock, 0) - COALESCE(OLD.stock, 0); r record; take int;
BEGIN
  IF d = 0 OR current_setting('miyashi.wh_sync', true) = 'warehouse' THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM warehouse_stock WHERE product_id = NEW.id) THEN RETURN NEW; END IF;
  PERFORM set_config('miyashi.wh_sync', 'product', true);
  IF d > 0 THEN
    UPDATE warehouse_stock SET qty = qty + d WHERE product_id = NEW.id AND warehouse_id = COALESCE(
      (SELECT ws.warehouse_id FROM warehouse_stock ws JOIN warehouses w ON w.id = ws.warehouse_id WHERE ws.product_id = NEW.id ORDER BY w.is_primary DESC, ws.qty DESC LIMIT 1), NULL);
  ELSE
    d := -d;
    FOR r IN SELECT warehouse_id, qty FROM warehouse_stock WHERE product_id = NEW.id AND qty > 0 ORDER BY qty DESC LOOP
      EXIT WHEN d = 0;
      take := LEAST(r.qty, d);
      UPDATE warehouse_stock SET qty = qty - take WHERE warehouse_id = r.warehouse_id AND product_id = NEW.id;
      d := d - take;
    END LOOP;
  END IF;
  PERFORM set_config('miyashi.wh_sync', '', true);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS product_to_wh ON public.products;
CREATE TRIGGER product_to_wh AFTER UPDATE OF stock ON public.products FOR EACH ROW EXECUTE FUNCTION public._product_to_wh();

-- ---------------------------------------------------------------------------
-- 35 · retours : demande, accord du vendeur, réception, remboursement dans l'app
-- ---------------------------------------------------------------------------
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS return_days int NOT NULL DEFAULT 7 CHECK (return_days BETWEEN 0 AND 30);

CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('defective', 'not_as_described', 'wrong_item', 'changed_mind', 'other')),
  details text CHECK (length(details) <= 1000),
  photos text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 4),
  amount numeric NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'accepted', 'rejected', 'received', 'refunded', 'escalated', 'cancelled')),
  seller_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS return_requests_open_key ON public.return_requests (order_id) WHERE status NOT IN ('rejected', 'cancelled');
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "parties read returns" ON public.return_requests;
CREATE POLICY "parties read returns" ON public.return_requests FOR SELECT TO authenticated USING (buyer_id = auth.uid() OR seller_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.request_return(p_order uuid, p_reason text, p_details text DEFAULT NULL, p_photos text[] DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid(); o orders; v_days int; v_id uuid; v_at timestamptz;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order AND buyer_id = u FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.product_id IS NULL THEN RAISE EXCEPTION 'Les retours concernent les produits'; END IF;
  IF o.status NOT IN ('delivered', 'completed') OR o.payment_status <> 'paid' THEN RAISE EXCEPTION 'Retour possible après la livraison d''une commande payée'; END IF;
  IF EXISTS (SELECT 1 FROM escrow_transactions WHERE order_id = o.id AND status = 'held') THEN
    RAISE EXCEPTION 'L''argent est encore protégé : signalez plutôt un problème sur la commande';
  END IF;
  SELECT COALESCE(return_days, 7) INTO v_days FROM shops WHERE owner_id = o.seller_id;
  v_days := COALESCE(v_days, 7);
  v_at := COALESCE(o.actual_delivery, o.updated_at);
  IF v_days = 0 AND p_reason = 'changed_mind' THEN RAISE EXCEPTION 'Ce vendeur ne reprend pas les articles qui ne vous plaisent plus'; END IF;
  IF v_at < now() - make_interval(days => GREATEST(v_days, CASE WHEN p_reason = 'changed_mind' THEN 0 ELSE 7 END)) THEN
    RAISE EXCEPTION 'Délai de retour dépassé (% jours)', GREATEST(v_days, 7);
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_photos, '{}')) x WHERE x !~ '^https://decycxufopbagjdpejul\.supabase\.co/storage/v1/object/public/review-photos/') THEN
    RAISE EXCEPTION 'Photos invalides';
  END IF;
  INSERT INTO return_requests (order_id, buyer_id, seller_id, reason, details, photos, amount)
  VALUES (o.id, u, o.seller_id, p_reason, NULLIF(btrim(p_details), ''), COALESCE(p_photos, '{}'), o.total_price + COALESCE(o.buyer_fee, 0))
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.seller_id, 'order', 'Demande de retour',
    'Commande #' || left(o.id::text, 8) || ' : le client demande un retour. Répondez sous 48 h.', jsonb_build_object('link', '/retours'));
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Un retour est déjà en cours pour cette commande';
END $$;

CREATE OR REPLACE FUNCTION public.seller_decide_return(p_id uuid, p_accept boolean, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r return_requests;
BEGIN
  SELECT * INTO r FROM return_requests WHERE id = p_id AND seller_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR r.status <> 'requested' THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée'; END IF;
  IF NOT p_accept AND COALESCE(btrim(p_note), '') = '' THEN RAISE EXCEPTION 'Expliquez le refus au client'; END IF;
  UPDATE return_requests SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END, seller_note = left(p_note, 500), updated_at = now() WHERE id = p_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.buyer_id, 'order',
    CASE WHEN p_accept THEN 'Retour accepté' ELSE 'Retour refusé' END,
    CASE WHEN p_accept THEN 'Renvoyez l''article au vendeur (envoi de colis MIYASHI ou dépôt en boutique). Vous êtes remboursé dès sa réception.'
         ELSE 'Motif : ' || left(p_note, 200) || '. Vous pouvez ouvrir un litige si vous n''êtes pas d''accord.' END,
    jsonb_build_object('link', '/retours'));
END $$;

-- seller confirms the item came back. The buyer gets back everything paid for the item (price + service fee);
-- the seller gives back what this sale actually paid them; MIYASHI gives back its commission.
CREATE OR REPLACE FUNCTION public.ledger_counterparty(p_type text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT CASE p_type
    WHEN 'deposit' THEN 'external:fedapay'
    WHEN 'purchase' THEN 'escrow'
    WHEN 'escrow_release' THEN 'escrow'
    WHEN 'refund' THEN 'escrow'
    WHEN 'savings' THEN 'hold:savings'
    WHEN 'group_buy' THEN 'hold:group_buy'
    WHEN 'commission' THEN 'platform_revenue'
    WHEN 'withdrawal' THEN 'payout_pending'
    WHEN 'withdrawal_reversal' THEN 'payout_pending'
    WHEN 'boost' THEN 'platform_revenue'
    WHEN 'subscription' THEN 'platform_revenue'
    WHEN 'bill' THEN 'payout:bills'
    WHEN 'bill_refund' THEN 'payout:bills'
    WHEN 'agent_bonus' THEN 'marketing'
    WHEN 'referral_bonus' THEN 'marketing'
    WHEN 'promo_credit' THEN 'marketing'
    WHEN 'loyalty_reward' THEN 'marketing'
    WHEN 'company_billing' THEN 'receivable:companies'
    WHEN 'company_invoice' THEN 'receivable:companies'
    WHEN 'qr_payment' THEN 'transfer:qr'
    WHEN 'return_debit' THEN 'returns'
    WHEN 'return_refund' THEN 'returns'
    ELSE 'adjustment' END
$function$;

CREATE OR REPLACE FUNCTION public.confirm_return_received(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r return_requests; o orders; v_bal numeric; v_net numeric; v_fee numeric; v_tx uuid;
BEGIN
  SELECT * INTO r FROM return_requests WHERE id = p_id AND seller_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR r.status <> 'accepted' THEN RAISE EXCEPTION 'Retour introuvable ou pas encore accepté'; END IF;
  SELECT * INTO o FROM orders WHERE id = r.order_id FOR UPDATE;
  -- what the seller actually received for this order
  SELECT COALESCE(sum(seller_amount), 0) INTO v_net FROM escrow_transactions WHERE order_id = o.id AND status = 'released';
  IF v_net = 0 THEN v_net := GREATEST(o.total_price - (COALESCE(o.fee_total, 0) - COALESCE(o.buyer_fee, 0)), 0); END IF;
  v_net := LEAST(round(v_net), r.amount);
  v_fee := r.amount - v_net;
  SELECT balance INTO v_bal FROM wallets WHERE user_id = r.seller_id FOR UPDATE;
  IF COALESCE(v_bal, 0) < v_net THEN
    UPDATE return_requests SET status = 'escalated', updated_at = now() WHERE id = p_id;
    INSERT INTO disputes (order_id, opened_by, against_user, reason, description, status, refund_amount)
    VALUES (r.order_id, r.buyer_id, r.seller_id, 'return_refund', 'Retour reçu mais solde vendeur insuffisant pour rendre ' || v_net || ' F', 'open', r.amount);
    PERFORM public._notify_staff('Retour à rembourser', 'Solde vendeur insuffisant pour le retour de la commande #' || left(r.order_id::text, 8), '/admin');
    RETURN jsonb_build_object('refunded', false, 'escalated', true);
  END IF;
  UPDATE wallets SET balance = balance - v_net, updated_at = now() WHERE user_id = r.seller_id;
  INSERT INTO wallets (user_id, balance) VALUES (r.buyer_id, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + r.amount, updated_at = now() WHERE user_id = r.buyer_id;
  IF v_net > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (r.seller_id, 'return_debit', -v_net, 'Retour commande #' || left(r.order_id::text, 8), r.id, 'completed');
  END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (r.buyer_id, 'return_refund', r.amount, 'Remboursement retour #' || left(r.order_id::text, 8), r.id, 'completed') RETURNING id INTO v_tx;
  -- MIYASHI's commission goes back too: platform_revenue → returns
  IF v_fee > 0 THEN
    INSERT INTO ledger_entries (txn_id, account, debit) VALUES (v_tx, 'platform_revenue', v_fee);
    INSERT INTO ledger_entries (txn_id, account, credit) VALUES (v_tx, 'returns', v_fee);
  END IF;
  UPDATE return_requests SET status = 'refunded', updated_at = now() WHERE id = p_id;
  UPDATE orders SET status = 'returned', updated_at = now() WHERE id = r.order_id;
  IF o.variant_id IS NOT NULL THEN UPDATE product_variants SET stock = stock + o.quantity WHERE id = o.variant_id;
  ELSIF o.product_id IS NOT NULL THEN UPDATE products SET stock = stock + o.quantity WHERE id = o.product_id AND stock IS NOT NULL; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.buyer_id, 'wallet', 'Retour remboursé',
    to_char(r.amount, 'FM999G999G999') || ' F sont revenus dans votre portefeuille.', jsonb_build_object('link', '/wallet'));
  RETURN jsonb_build_object('refunded', true, 'amount', r.amount, 'seller_part', v_net, 'platform_part', v_fee);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_return(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE return_requests SET status = 'cancelled', updated_at = now() WHERE id = p_id AND buyer_id = auth.uid() AND status IN ('requested', 'accepted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Retour introuvable ou déjà traité'; END IF;
END $$;

-- ---------------------------------------------------------------------------
-- grants and schedules
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.run_savings_autopay(), public.run_product_subscriptions(), public._wh_to_product(), public._product_to_wh() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_live(text, timestamptz, int, text, uuid[], text), public.cancel_live(uuid), public.my_badges(uuid), public.my_challenges(),
  public.claim_challenge(text), public.complete_lesson(text, int[]), public.set_savings_autopay(uuid, boolean),
  public.subscribe_product(uuid, int, int, uuid, uuid, date), public.set_product_subscription(uuid, text),
  public.request_return(uuid, text, text, text[]), public.seller_decide_return(uuid, boolean, text), public.confirm_return_received(uuid), public.cancel_return(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.schedule_live(text, timestamptz, int, text, uuid[], text), public.cancel_live(uuid), public.my_badges(uuid), public.my_challenges(),
  public.claim_challenge(text), public.complete_lesson(text, int[]), public.set_savings_autopay(uuid, boolean),
  public.subscribe_product(uuid, int, int, uuid, uuid, date), public.set_product_subscription(uuid, text),
  public.request_return(uuid, text, text, text[]), public.seller_decide_return(uuid, boolean, text), public.confirm_return_received(uuid), public.cancel_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_badges(uuid) TO anon;

SELECT cron.schedule('miyashi-savings-autopay', '37 6 * * *', 'SELECT public.run_savings_autopay()');
SELECT cron.schedule('miyashi-product-subscriptions', '13 7 * * *', 'SELECT public.run_product_subscriptions()');
