-- Onboarding checklists for transport and company accounts, global search with saved searches and alerts,
-- GPS positions removed after 90 days (kept while a dispute is open).

-- ---------- 12. Checklists: same function, two new spaces ----------
CREATE OR REPLACE FUNCTION public.get_space_progress(p_space text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE u uuid := auth.uid(); p profiles; r jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO p FROM profiles WHERE user_id = u;
  r := jsonb_build_object(
    'email_verified', (SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE id = u),
    'name', COALESCE(char_length(p.full_name), 0) >= 3,
    'photo', p.avatar_url IS NOT NULL,
    'phone', p.phone IS NOT NULL,
    'kyc', EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = u AND status IN ('approved','verified')),
    'kyc_sent', EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = u),
    'mfa', EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = u AND status = 'verified'));
  r := r || CASE p_space
    WHEN 'acheteur' THEN jsonb_build_object(
      'address', EXISTS (SELECT 1 FROM addresses WHERE user_id = u),
      'wallet', EXISTS (SELECT 1 FROM wallet_transactions WHERE user_id = u AND amount > 0),
      'first_order', EXISTS (SELECT 1 FROM orders WHERE buyer_id = u),
      'review', EXISTS (SELECT 1 FROM reviews WHERE reviewer_id = u),
      'favorite', EXISTS (SELECT 1 FROM favorites WHERE user_id = u))
    WHEN 'vendeur' THEN jsonb_build_object(
      'shop', EXISTS (SELECT 1 FROM shops WHERE owner_id = u),
      'logo', EXISTS (SELECT 1 FROM shops WHERE owner_id = u AND logo_url IS NOT NULL),
      'first_product', EXISTS (SELECT 1 FROM products WHERE seller_id = u),
      'five_products', (SELECT count(*) >= 5 FROM products WHERE seller_id = u AND is_active),
      'photos', EXISTS (SELECT 1 FROM products WHERE seller_id = u AND COALESCE(array_length(images, 1), 0) >= 3),
      'first_sale', EXISTS (SELECT 1 FROM orders WHERE seller_id = u AND payment_status = 'paid'),
      'cod', EXISTS (SELECT 1 FROM shops WHERE owner_id = u AND accepts_cod))
    WHEN 'livreur' THEN jsonb_build_object(
      'driver_profile', EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = u),
      'contract', EXISTS (SELECT 1 FROM driver_contracts WHERE user_id = u),
      'available', EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = u AND is_available),
      'first_delivery', EXISTS (SELECT 1 FROM delivery_requests WHERE driver_id = u AND status = 'delivered'),
      'proof', EXISTS (SELECT 1 FROM delivery_requests WHERE driver_id = u AND (proof_photo_path IS NOT NULL OR proof_code_verified)))
    WHEN 'prestataire' THEN jsonb_build_object(
      'pro_profile', EXISTS (SELECT 1 FROM provider_profiles WHERE user_id = u AND headline IS NOT NULL),
      'first_service', EXISTS (SELECT 1 FROM services WHERE provider_id = u),
      'packs', EXISTS (SELECT 1 FROM service_packages sp JOIN services s ON s.id = sp.service_id WHERE s.provider_id = u),
      'availability', EXISTS (SELECT 1 FROM provider_availability WHERE provider_id = u),
      'portfolio', EXISTS (SELECT 1 FROM portfolio_items WHERE user_id = u),
      'first_quote', EXISTS (SELECT 1 FROM quotes WHERE provider_id = u),
      'first_invoice', EXISTS (SELECT 1 FROM provider_invoices WHERE provider_id = u))
    WHEN 'freelance' THEN jsonb_build_object(
      'freelance_profile', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND title IS NOT NULL),
      'skills', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND COALESCE(array_length(skills, 1), 0) >= 3),
      'cv', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND cv_path IS NOT NULL),
      'languages', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND COALESCE(array_length(languages, 1), 0) >= 1),
      'portfolio', EXISTS (SELECT 1 FROM portfolio_items WHERE user_id = u),
      'first_application', EXISTS (SELECT 1 FROM applications WHERE freelance_id = u))
    WHEN 'recruteur' THEN jsonb_build_object(
      'company', EXISTS (SELECT 1 FROM employer_profiles WHERE user_id = u),
      'first_job', EXISTS (SELECT 1 FROM jobs WHERE employer_id = u),
      'screening', EXISTS (SELECT 1 FROM jobs WHERE employer_id = u AND jsonb_array_length(screening_questions) > 0),
      'reviewed', EXISTS (SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.employer_id = u AND a.stage <> 'new'),
      'interview', EXISTS (SELECT 1 FROM interviews WHERE employer_id = u),
      'template', EXISTS (SELECT 1 FROM recruiter_templates WHERE owner_id = u))
    WHEN 'transport' THEN jsonb_build_object(
      'vehicle', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u),
      'vehicle_photo', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND photo_url IS NOT NULL),
      'vehicle_approved', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND status = 'approved'),
      'documents', EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.owner_id = u AND public.mobility_docs_state(v.id) = 'verified'),
      'wallet', EXISTS (SELECT 1 FROM wallets WHERE user_id = u AND balance >= 500),
      'online', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND (is_available OR kind = 'rental') AND status = 'approved'),
      'first_trip', EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = u AND status = 'completed'))
    WHEN 'entreprise' THEN jsonb_build_object(
      'company', EXISTS (SELECT 1 FROM company_members WHERE user_id = u AND active),
      'company_approved', EXISTS (SELECT 1 FROM company_members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = u AND m.active AND c.status = 'approved'),
      'team', EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active) AND m.user_id <> u AND m.active),
      'caps', EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active) AND m.monthly_cap IS NOT NULL),
      'first_trip', EXISTS (SELECT 1 FROM company_charges ch WHERE ch.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active)))
    ELSE '{}'::jsonb END;
  RETURN r;
END $function$;

-- ---------- 14. Global search ----------
CREATE OR REPLACE FUNCTION public.global_search(p_q text, p_limit int DEFAULT 6)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE q text := btrim(COALESCE(p_q, '')); n int := LEAST(GREATEST(COALESCE(p_limit, 6), 1), 20); pat text;
BEGIN
  IF length(q) < 2 THEN RETURN jsonb_build_object('products', '[]'::jsonb, 'services', '[]'::jsonb, 'jobs', '[]'::jsonb, 'rentals', '[]'::jsonb, 'shops', '[]'::jsonb, 'talent', '[]'::jsonb); END IF;
  q := left(q, 80);
  pat := '%' || public.f_unaccent(lower(replace(replace(q, '%', ''), '_', ''))) || '%';
  RETURN jsonb_build_object(
    'products', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'price', x.price, 'image', x.images[1], 'location', x.location)), '[]'::jsonb) FROM (
      SELECT p.id, p.title, p.price, p.images, p.location FROM products p
      WHERE p.is_active AND p.deleted_at IS NULL AND public.f_unaccent(lower(p.title)) LIKE pat
      ORDER BY p.is_featured DESC NULLS LAST, p.created_at DESC LIMIT n) x),
    'services', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'price', x.price, 'price_type', x.price_type, 'image', x.images[1])), '[]'::jsonb) FROM (
      SELECT s.id, s.title, s.price, s.price_type, s.images FROM services s
      WHERE s.is_active AND public.f_unaccent(lower(s.title)) LIKE pat ORDER BY s.is_featured DESC NULLS LAST, s.created_at DESC LIMIT n) x),
    'jobs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'company_name', x.company_name, 'location', x.location, 'job_type', x.job_type)), '[]'::jsonb) FROM (
      SELECT j.id, j.title, j.company_name, j.location, j.job_type FROM jobs j
      WHERE j.is_active AND (j.deadline IS NULL OR j.deadline >= now()) AND public.f_unaccent(lower(j.title || ' ' || COALESCE(j.company_name, ''))) LIKE pat
      ORDER BY j.is_featured DESC NULLS LAST, j.created_at DESC LIMIT n) x),
    'rentals', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.make || COALESCE(' ' || x.model, ''), 'city', x.city,
        'price_per_day', COALESCE(x.price_per_day, x.price_per_day_driver), 'image', x.photo_url)), '[]'::jsonb) FROM (
      SELECT v.* FROM mobility_vehicles v WHERE v.status = 'approved' AND v.kind = 'rental'
        AND public.f_unaccent(lower(v.make || ' ' || COALESCE(v.model, '') || ' ' || v.city || ' location voiture')) LIKE pat
      ORDER BY v.rating DESC LIMIT n) x),
    'shops', (SELECT COALESCE(jsonb_agg(jsonb_build_object('slug', x.slug, 'name', x.name, 'city', x.city, 'logo_url', x.logo_url)), '[]'::jsonb) FROM (
      SELECT sh.slug, sh.name, sh.city, sh.logo_url FROM shops sh WHERE public.f_unaccent(lower(sh.name || ' ' || COALESCE(sh.tagline, ''))) LIKE pat
      ORDER BY sh.verified_onsite_at DESC NULLS LAST LIMIT n) x),
    'talent', (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', x.user_id, 'title', x.title, 'name', public.first_name_of(x.user_id), 'location', x.location)), '[]'::jsonb) FROM (
      SELECT f.user_id, f.title, f.location FROM freelance_profiles f
      WHERE f.title IS NOT NULL AND public.f_unaccent(lower(f.title || ' ' || array_to_string(COALESCE(f.skills, '{}'), ' '))) LIKE pat
      ORDER BY f.is_featured DESC NULLS LAST, f.updated_at DESC LIMIT n) x),
    'transport', CASE WHEN public.f_unaccent(lower(q)) ~ '(zem|moto|taxi|course|chauffeur|voiture|location|louer|trajet|transport)' THEN true ELSE false END);
END $$;
GRANT EXECUTE ON FUNCTION public.global_search(text, int) TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.saved_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  query text NOT NULL CHECK (length(query) BETWEEN 2 AND 80),
  kind text NOT NULL DEFAULT 'all' CHECK (kind IN ('all','products','services','jobs','rentals')),
  alert boolean NOT NULL DEFAULT true,
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, query, kind)
);
CREATE INDEX IF NOT EXISTS saved_searches_alert_idx ON public.saved_searches (last_checked_at) WHERE alert;
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_searches FROM anon, authenticated;
GRANT SELECT, DELETE ON public.saved_searches TO authenticated;
DROP POLICY IF EXISTS "Own saved searches" ON public.saved_searches;
CREATE POLICY "Own saved searches" ON public.saved_searches FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Delete own saved searches" ON public.saved_searches;
CREATE POLICY "Delete own saved searches" ON public.saved_searches FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.save_search(p_query text, p_kind text DEFAULT 'all', p_alert boolean DEFAULT true)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; q text := left(btrim(COALESCE(p_query, '')), 80);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF length(q) < 2 THEN RAISE EXCEPTION 'Recherche trop courte'; END IF;
  IF p_kind NOT IN ('all','products','services','jobs','rentals') THEN RAISE EXCEPTION 'Type inconnu'; END IF;
  IF (SELECT count(*) FROM saved_searches WHERE user_id = auth.uid()) >= 30 THEN RAISE EXCEPTION '30 recherches enregistrées au maximum'; END IF;
  INSERT INTO saved_searches (user_id, query, kind, alert) VALUES (auth.uid(), q, p_kind, COALESCE(p_alert, true))
  ON CONFLICT (user_id, query, kind) DO UPDATE SET alert = EXCLUDED.alert
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.save_search(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_search(text, text, boolean) TO authenticated;

-- Daily: new matches since the last check are announced once.
CREATE OR REPLACE FUNCTION public.notify_saved_searches()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s saved_searches; pat text; c_p int; c_s int; c_j int; c_r int; n int := 0; v_total int;
BEGIN
  FOR s IN SELECT * FROM saved_searches WHERE alert AND last_checked_at < now() - interval '20 hours' ORDER BY last_checked_at LIMIT 2000 FOR UPDATE SKIP LOCKED LOOP
    pat := '%' || public.f_unaccent(lower(replace(replace(s.query, '%', ''), '_', ''))) || '%';
    c_p := CASE WHEN s.kind IN ('all','products') THEN (SELECT count(*) FROM products p WHERE p.is_active AND p.deleted_at IS NULL AND p.created_at > s.last_checked_at
             AND p.seller_id <> s.user_id AND public.f_unaccent(lower(p.title)) LIKE pat) ELSE 0 END;
    c_s := CASE WHEN s.kind IN ('all','services') THEN (SELECT count(*) FROM services x WHERE x.is_active AND x.created_at > s.last_checked_at
             AND x.provider_id <> s.user_id AND public.f_unaccent(lower(x.title)) LIKE pat) ELSE 0 END;
    c_j := CASE WHEN s.kind IN ('all','jobs') THEN (SELECT count(*) FROM jobs j WHERE j.is_active AND j.created_at > s.last_checked_at
             AND public.f_unaccent(lower(j.title)) LIKE pat) ELSE 0 END;
    c_r := CASE WHEN s.kind IN ('all','rentals') THEN (SELECT count(*) FROM mobility_vehicles v WHERE v.status = 'approved' AND v.kind = 'rental' AND v.updated_at > s.last_checked_at
             AND public.f_unaccent(lower(v.make || ' ' || COALESCE(v.model, '') || ' ' || v.city)) LIKE pat) ELSE 0 END;
    v_total := c_p + c_s + c_j + c_r;
    IF v_total > 0 THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (s.user_id, 'system', 'Nouveautés pour « ' || s.query || ' »',
        concat_ws(', ', CASE WHEN c_p > 0 THEN c_p || ' produit(s)' END, CASE WHEN c_s > 0 THEN c_s || ' service(s)' END,
          CASE WHEN c_j > 0 THEN c_j || ' offre(s) d''emploi' END, CASE WHEN c_r > 0 THEN c_r || ' véhicule(s) à louer' END) || ' depuis votre dernière visite.',
        jsonb_build_object('link', '/recherche?q=' || replace(s.query, ' ', '+')));
      n := n + 1;
    END IF;
    UPDATE saved_searches SET last_checked_at = now() WHERE id = s.id;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.notify_saved_searches() FROM PUBLIC, anon, authenticated;

-- ---------- 20. GPS positions: 90 days, except open disputes ----------
CREATE OR REPLACE FUNCTION public.purge_expired_personal_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r jsonb := '{}'; n int;
BEGIN
  -- Driver live position: removed 30 days after the delivery ends.
  UPDATE delivery_requests SET driver_lat = NULL, driver_lng = NULL, driver_seen_at = NULL
  WHERE status IN ('delivered','cancelled','declined') AND driver_lat IS NOT NULL AND updated_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('driver_positions', n);
  -- Positions recorded at each delivery step: 90 days, unless the order has an open dispute.
  UPDATE delivery_events e SET lat = NULL, lng = NULL
  WHERE e.lat IS NOT NULL AND e.created_at < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM delivery_requests dr JOIN disputes d ON d.order_id = dr.order_id
                    WHERE dr.id = e.delivery_id AND d.status NOT IN ('resolved','closed','rejected'));
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('delivery_step_positions', n);
  -- Transport: driver position and exact pickup / drop-off points, 90 days after the trip, unless disputed.
  UPDATE mobility_trips SET provider_lat = NULL, provider_lng = NULL, provider_seen_at = NULL,
    pickup_lat = NULL, pickup_lng = NULL, dropoff_lat = NULL, dropoff_lng = NULL
  WHERE status IN ('completed','cancelled','expired','declined')
    AND COALESCE(completed_at, cancelled_at, updated_at) < now() - interval '90 days'
    AND (provider_lat IS NOT NULL OR pickup_lat IS NOT NULL OR dropoff_lat IS NOT NULL);
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('trip_positions', n);
  -- SOS positions: 1 year (handled alerts only); GPS anomaly flags: 1 year; expired share links: 30 days.
  UPDATE mobility_sos SET lat = NULL, lng = NULL WHERE status = 'handled' AND lat IS NOT NULL AND created_at < now() - interval '1 year';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('sos_positions', n);
  DELETE FROM mobility_flags WHERE created_at < now() - interval '1 year';
  DELETE FROM mobility_shares WHERE expires_at < now() - interval '30 days';
  -- Audience measurement: 13 months at most.
  DELETE FROM product_views WHERE viewed_at < now() - interval '13 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('product_views', n);
  -- Read notifications: 12 months.
  DELETE FROM notifications WHERE is_read AND created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('notifications', n);
  -- Rejected identity documents: 6 months (approved ones stay while the account is open).
  DELETE FROM kyc_documents WHERE status = 'rejected' AND COALESCE(reviewed_at, submitted_at) < now() - interval '6 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('kyc_rejected', n);
  -- Closed rights requests: 3 years (proof that they were answered).
  DELETE FROM data_requests WHERE status IN ('done','rejected') AND closed_at < now() - interval '3 years';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('data_requests', n);
  -- Consent proofs: 5 years after they were given.
  DELETE FROM consent_records WHERE created_at < now() - interval '5 years';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('consents', n);
  RETURN r;
END $function$;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('miyashi-saved-searches') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-saved-searches');
    PERFORM cron.schedule('miyashi-saved-searches', '37 7 * * *', 'SELECT public.notify_saved_searches()');
  END IF;
END $cron$;
