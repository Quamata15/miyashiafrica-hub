-- Transport, second batch: live updates, SOS and trip sharing, vehicle documents with expiry,
-- rental calendar with weekly / monthly prices, riders rated by drivers, automatic suspensions.
-- Every change goes through SECURITY DEFINER functions; tables are read-only for their owners.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('mobility_rider_min_rating', '2.5', 'Transport : note moyenne minimale d''un client (sous ce seuil après 5 notes, compte transport suspendu 30 jours)'),
  ('mobility_driver_min_rating', '3', 'Transport : note moyenne minimale d''un véhicule (sous ce seuil après 10 notes, véhicule suspendu)'),
  ('mobility_doc_reminder_days', '15', 'Transport : rappel envoyé X jours avant l''expiration d''un document')
ON CONFLICT (key) DO NOTHING;

-- ---------- 1. Live updates (Supabase Realtime, RLS applies) ----------
DO $rt$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mobility_trips') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.mobility_trips;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mobility_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.mobility_messages;
    END IF;
  END IF;
END $rt$;

-- ---------- New columns ----------
ALTER TABLE public.mobility_vehicles
  ADD COLUMN IF NOT EXISTS price_per_week numeric CHECK (price_per_week IS NULL OR price_per_week BETWEEN 5000 AND 30000000),
  ADD COLUMN IF NOT EXISTS price_per_month numeric CHECK (price_per_month IS NULL OR price_per_month BETWEEN 20000 AND 100000000);
ALTER TABLE public.mobility_trips
  ADD COLUMN IF NOT EXISTS rider_rating smallint CHECK (rider_rating IS NULL OR rider_rating BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS rider_review text CHECK (rider_review IS NULL OR length(rider_review) <= 300);

-- ---------- Tables ----------
CREATE TABLE IF NOT EXISTS public.mobility_riders (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  rating numeric NOT NULL DEFAULT 0,
  ratings_count int NOT NULL DEFAULT 0,
  suspended_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mobility_shares (
  token text PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES public.mobility_trips(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_shares_trip_idx ON public.mobility_shares (trip_id);

CREATE TABLE IF NOT EXISTS public.mobility_sos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.mobility_trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lat double precision, lng double precision,
  note text CHECK (note IS NULL OR length(note) <= 300),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','handled')),
  handled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  handled_note text,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_sos_open_idx ON public.mobility_sos (created_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS mobility_sos_trip_idx ON public.mobility_sos (trip_id);

CREATE TABLE IF NOT EXISTS public.mobility_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.mobility_vehicles(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('license','registration','insurance','inspection')),
  file_path text NOT NULL CHECK (length(file_path) BETWEEN 5 AND 300),
  expires_at date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired')),
  review_note text,
  reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, doc_type)
);
CREATE INDEX IF NOT EXISTS mobility_documents_owner_idx ON public.mobility_documents (owner_id);
CREATE INDEX IF NOT EXISTS mobility_documents_expiry_idx ON public.mobility_documents (expires_at) WHERE status IN ('approved','pending');

CREATE TABLE IF NOT EXISTS public.mobility_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.mobility_vehicles(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text CHECK (reason IS NULL OR length(reason) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date AND end_date - start_date <= 366)
);
CREATE INDEX IF NOT EXISTS mobility_blocks_vehicle_idx ON public.mobility_blocks (vehicle_id, start_date);
CREATE INDEX IF NOT EXISTS mobility_blocks_owner_idx ON public.mobility_blocks (owner_id);
CREATE INDEX IF NOT EXISTS mobility_trips_vehicle_start_idx ON public.mobility_trips (vehicle_id, start_at);

ALTER TABLE public.mobility_riders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_sos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobility_riders, public.mobility_shares, public.mobility_sos, public.mobility_documents, public.mobility_blocks FROM anon, authenticated;
GRANT SELECT ON public.mobility_riders, public.mobility_shares, public.mobility_sos, public.mobility_documents, public.mobility_blocks TO authenticated;

DROP POLICY IF EXISTS "Own rider stats" ON public.mobility_riders;
CREATE POLICY "Own rider stats" ON public.mobility_riders FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own shares" ON public.mobility_shares;
CREATE POLICY "Own shares" ON public.mobility_shares FOR SELECT TO authenticated
  USING (created_by = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own SOS" ON public.mobility_sos;
CREATE POLICY "Own SOS" ON public.mobility_sos FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own vehicle documents" ON public.mobility_documents;
CREATE POLICY "Own vehicle documents" ON public.mobility_documents FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own vehicle blocks" ON public.mobility_blocks;
CREATE POLICY "Own vehicle blocks" ON public.mobility_blocks FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));

-- ---------- Helpers ----------
-- Documents a vehicle needs before it shows the « documents vérifiés » badge.
CREATE OR REPLACE FUNCTION public.mobility_required_docs(v mobility_vehicles)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN v.kind = 'zem' THEN ARRAY['license','insurance']
    WHEN v.kind = 'car' THEN ARRAY['license','registration','insurance']
    WHEN v.with_driver THEN ARRAY['license','registration','insurance']
    ELSE ARRAY['registration','insurance'] END
$$;
REVOKE ALL ON FUNCTION public.mobility_required_docs(mobility_vehicles) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mobility_docs_state(p_vehicle uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM mobility_documents d WHERE d.vehicle_id = p_vehicle AND (d.status = 'expired' OR d.expires_at < current_date)) THEN 'expired'
    WHEN (SELECT public.mobility_required_docs(v) FROM mobility_vehicles v WHERE v.id = p_vehicle)
         <@ COALESCE((SELECT array_agg(d.doc_type) FROM mobility_documents d WHERE d.vehicle_id = p_vehicle AND d.status = 'approved'), ARRAY[]::text[]) THEN 'verified'
    ELSE 'incomplete' END
$$;
REVOKE ALL ON FUNCTION public.mobility_docs_state(uuid) FROM PUBLIC, anon, authenticated;

-- Public card of a vehicle (adds long-term prices and the documents badge).
CREATE OR REPLACE FUNCTION public.mobility_vehicle_public(v mobility_vehicles, p_with_plate boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', v.id, 'kind', v.kind, 'operator', v.operator, 'company_name', v.company_name,
    'owner_name', public.first_name_of(v.owner_id), 'make', v.make, 'model', v.model, 'color', v.color, 'year', v.year, 'seats', v.seats,
    'photo_url', v.photo_url, 'city', v.city, 'country', v.country, 'with_driver', v.with_driver, 'self_drive', v.self_drive,
    'price_per_hour', v.price_per_hour, 'price_per_day', v.price_per_day, 'price_per_day_driver', v.price_per_day_driver,
    'price_per_week', v.price_per_week, 'price_per_month', v.price_per_month,
    'deposit', v.deposit, 'out_of_city', v.out_of_city, 'description', v.description,
    'rating', round(v.rating, 1), 'ratings_count', v.ratings_count, 'trips', v.trips,
    'verified', EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = v.owner_id AND k.status = 'approved'),
    'docs_verified', public.mobility_docs_state(v.id) = 'verified',
    'plate', CASE WHEN p_with_plate THEN v.plate END)
$$;
REVOKE ALL ON FUNCTION public.mobility_vehicle_public(mobility_vehicles, boolean) FROM PUBLIC, anon, authenticated;

-- Dates a rental vehicle is not available (owner blocks + bookings), no details.
CREATE OR REPLACE FUNCTION public.mobility_vehicle_busy(p_vehicle uuid, p_start timestamptz, p_end timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = p_vehicle AND t.status IN ('requested','accepted','in_progress')
           AND tstzrange(t.start_at, COALESCE(t.end_at, t.start_at + interval '1 hour')) && tstzrange(p_start, p_end))
      OR EXISTS (SELECT 1 FROM mobility_blocks b WHERE b.vehicle_id = p_vehicle
           AND tstzrange((b.start_date::timestamp AT TIME ZONE 'Africa/Lome'), ((b.end_date + 1)::timestamp AT TIME ZONE 'Africa/Lome')) && tstzrange(p_start, p_end))
$$;
REVOKE ALL ON FUNCTION public.mobility_vehicle_busy(uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;

-- ---------- Quote (blocks, expired documents, weekly / monthly prices) ----------
CREATE OR REPLACE FUNCTION public.quote_mobility(p jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_kind text := p->>'kind'; v_service text := COALESCE(p->>'service', 'point_to_point'); v_scope text := COALESCE(p->>'scope', 'city');
  v_driver boolean := COALESCE((p->>'with_driver')::boolean, true);
  la1 double precision := NULLIF(p->>'pickup_lat','')::double precision; ln1 double precision := NULLIF(p->>'pickup_lng','')::double precision;
  la2 double precision := NULLIF(p->>'dropoff_lat','')::double precision; ln2 double precision := NULLIF(p->>'dropoff_lng','')::double precision;
  v_km numeric; v_raw double precision; v_price numeric := 0; v_deposit numeric := 0; v_hours numeric; v_days int; v_daily numeric; v_long numeric;
  v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
  v mobility_vehicles; v_pct numeric; v_owner uuid; v_rate text := 'day';
BEGIN
  IF v_kind NOT IN ('zem','car','rental') THEN RAISE EXCEPTION 'Type de transport inconnu'; END IF;
  IF v_scope NOT IN ('city','out_of_city') THEN RAISE EXCEPTION 'Zone inconnue'; END IF;
  IF la1 IS NOT NULL AND (la1 NOT BETWEEN -90 AND 90 OR ln1 NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position de départ invalide'; END IF;
  IF la2 IS NOT NULL AND (la2 NOT BETWEEN -90 AND 90 OR ln2 NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position d''arrivée invalide'; END IF;
  IF la1 IS NULL AND COALESCE(p->>'pickup_address','') <> '' THEN SELECT c.lat, c.lng INTO la1, ln1 FROM public.city_point(p->>'pickup_address') c; END IF;
  IF la2 IS NULL AND COALESCE(p->>'dropoff_address','') <> '' THEN SELECT c.lat, c.lng INTO la2, ln2 FROM public.city_point(p->>'dropoff_address') c; END IF;
  v_raw := public.km_between(la1, ln1, la2, ln2);
  v_km := CASE WHEN v_raw IS NULL THEN NULL ELSE LEAST(GREATEST(round((v_raw * 1.3)::numeric, 1), 1), 1000) END;

  IF v_kind = 'zem' THEN
    IF v_km IS NULL THEN v_km := 3; END IF;
    v_price := GREATEST(public.mobility_num('mobility_zem_min', 200), ceil(v_km * public.mobility_num('mobility_zem_per_km', 100) / 50) * 50);
  ELSIF v_kind = 'car' THEN
    IF v_service = 'full_course' THEN
      v_hours := LEAST(GREATEST(COALESCE(NULLIF(p->>'hours','')::numeric, 2), 1), 24);
      v_price := ceil(v_hours * public.mobility_num('mobility_car_hour', 3000) / 100) * 100;
    ELSE
      IF v_km IS NULL THEN v_km := 5; END IF;
      v_price := GREATEST(public.mobility_num('mobility_car_min', 1500), ceil(v_km * public.mobility_num('mobility_car_per_km', 350) / 100) * 100);
    END IF;
  ELSE
    v_service := 'rental';
    SELECT * INTO v FROM mobility_vehicles WHERE id = NULLIF(p->>'vehicle_id','')::uuid AND kind = 'rental' AND status = 'approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
    v_owner := v.owner_id;
    IF v_end IS NULL OR v_end <= v_start THEN RAISE EXCEPTION 'Choisissez la date de fin après la date de début'; END IF;
    IF v_end - v_start > interval '90 days' THEN RAISE EXCEPTION 'Location de 90 jours au maximum'; END IF;
    IF NOT v_driver AND NOT v.self_drive THEN RAISE EXCEPTION 'Ce véhicule se loue seulement avec chauffeur'; END IF;
    IF v_driver AND NOT v.with_driver THEN RAISE EXCEPTION 'Ce véhicule se loue seulement sans chauffeur'; END IF;
    IF v_scope = 'out_of_city' AND NOT v.out_of_city THEN RAISE EXCEPTION 'Ce véhicule ne sort pas de la ville'; END IF;
    IF public.mobility_docs_state(v.id) = 'expired' THEN RAISE EXCEPTION 'Ce véhicule n''est pas disponible pour le moment (documents à renouveler)'; END IF;
    IF EXISTS (SELECT 1 FROM mobility_blocks b WHERE b.vehicle_id = v.id
         AND tstzrange((b.start_date::timestamp AT TIME ZONE 'Africa/Lome'), ((b.end_date + 1)::timestamp AT TIME ZONE 'Africa/Lome')) && tstzrange(v_start, v_end)) THEN
      RAISE EXCEPTION 'Le propriétaire a bloqué ces dates : choisissez d''autres jours';
    END IF;
    v_hours := ceil(extract(epoch FROM v_end - v_start) / 3600);
    IF v_driver AND v.price_per_hour IS NOT NULL AND v_hours < 8 THEN
      v_price := GREATEST(v_hours, 2) * v.price_per_hour; v_rate := 'hour';
    ELSE
      v_days := GREATEST(1, ceil(v_hours / 24.0)::int);
      v_daily := COALESCE(CASE WHEN v_driver THEN v.price_per_day_driver ELSE v.price_per_day END, CASE WHEN v_driver THEN v.price_per_hour * 10 END);
      IF v_daily IS NULL THEN RAISE EXCEPTION 'Prix non renseigné pour cette formule'; END IF;
      v_price := v_days * v_daily;
      -- weekly / monthly prices (formula without driver): the cheapest mix wins
      IF NOT v_driver AND (v.price_per_week IS NOT NULL OR v.price_per_month IS NOT NULL) AND v_days >= 7 THEN
        v_long := CASE WHEN v.price_per_month IS NOT NULL THEN (v_days / 30) * v.price_per_month ELSE (v_days / 30) * 30 * v_daily END
          + CASE WHEN v.price_per_week IS NOT NULL THEN ((v_days % 30) / 7) * v.price_per_week ELSE ((v_days % 30) / 7) * 7 * v_daily END
          + ((v_days % 30) % 7) * v_daily;
        IF v.price_per_month IS NOT NULL AND v_days >= 30 THEN v_long := LEAST(v_long, ceil(v_days / 30.0) * v.price_per_month); END IF;
        IF v.price_per_week IS NOT NULL THEN v_long := LEAST(v_long, (v_days / 30) * COALESCE(v.price_per_month, 30 * v_daily) + ceil((v_days % 30) / 7.0) * v.price_per_week); END IF;
        IF v_long < v_price THEN v_price := v_long; v_rate := CASE WHEN v_days >= 30 AND v.price_per_month IS NOT NULL THEN 'month' ELSE 'week' END; END IF;
      END IF;
    END IF;
    IF v_scope = 'out_of_city' THEN v_price := v_price * (1 + public.mobility_num('mobility_out_of_city_pct', 30) / 100); END IF;
    v_price := ceil(v_price / 100) * 100;
    v_deposit := CASE WHEN v_driver THEN 0 ELSE v.deposit END;
  END IF;
  v_pct := CASE WHEN v_kind = 'zem' THEN 0 WHEN v_owner IS NOT NULL THEN public.mobility_commission_pct(v_owner, v_kind)
                WHEN v_kind = 'car' THEN public.mobility_num('mobility_ride_commission_pct', 10) END;
  RETURN jsonb_build_object('kind', v_kind, 'service', v_service, 'distance_km', v_km, 'price', v_price, 'deposit', v_deposit,
    'hours', v_hours, 'days', v_days, 'commission_pct', v_pct, 'minutes', CASE WHEN v_km IS NOT NULL THEN GREATEST(3, ceil(v_km * 60 / 25)) END,
    'rate', CASE WHEN v_kind = 'rental' THEN v_rate END,
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2) END,
    'payment', CASE WHEN v_kind = 'zem' THEN 'cash' WHEN v_kind = 'rental' THEN 'wallet' ELSE 'cash_or_wallet' END);
END $$;
GRANT EXECUTE ON FUNCTION public.quote_mobility(jsonb) TO anon, authenticated;

-- ---------- Search (hides blocked dates and vehicles with expired documents) ----------
CREATE OR REPLACE FUNCTION public.search_mobility(p_kind text DEFAULT 'rental', p_city text DEFAULT NULL, p_with_driver boolean DEFAULT NULL,
  p_start timestamptz DEFAULT NULL, p_end timestamptz DEFAULT NULL, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL, p_limit int DEFAULT 40)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.available DESC, x.km NULLS LAST, x.rating DESC), '[]'::jsonb) FROM (
    SELECT public.mobility_vehicle_public(v) || jsonb_build_object(
        'available_now', v.is_available AND v.seen_at > now() - interval '30 minutes',
        'km', round(public.km_between(p_lat, p_lng, v.lat, v.lng)::numeric, 1)) AS j,
      (v.is_available AND v.seen_at > now() - interval '30 minutes') AS available,
      public.km_between(p_lat, p_lng, v.lat, v.lng) AS km, v.rating
    FROM mobility_vehicles v
    WHERE v.status = 'approved' AND v.kind = p_kind
      AND (p_city IS NULL OR btrim(p_city) = '' OR v.city ILIKE '%' || btrim(p_city) || '%')
      AND (p_with_driver IS NULL OR (p_with_driver AND v.with_driver) OR (NOT p_with_driver AND v.self_drive))
      AND public.mobility_docs_state(v.id) <> 'expired'
      AND (p_kind <> 'rental' OR p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR NOT public.mobility_vehicle_busy(v.id, p_start, p_end))
      AND (p_kind = 'rental' OR (p_lat IS NULL OR public.km_between(p_lat, p_lng, v.lat, v.lng) <= 15))
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100)
  ) x
$$;
GRANT EXECUTE ON FUNCTION public.search_mobility(text, text, boolean, timestamptz, timestamptz, double precision, double precision, int) TO anon, authenticated;

-- Calendar of a rental vehicle (busy days only, no customer details). Public.
CREATE OR REPLACE FUNCTION public.mobility_calendar(p_vehicle uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (SELECT COALESCE(p_from, current_date) AS f, LEAST(COALESCE(p_to, current_date + 90), COALESCE(p_from, current_date) + 366) AS t)
  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'start'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('start', (t.start_at AT TIME ZONE 'Africa/Lome')::date, 'end', (COALESCE(t.end_at, t.start_at) AT TIME ZONE 'Africa/Lome')::date, 'type', 'booked') x
    FROM mobility_trips t, r WHERE t.vehicle_id = p_vehicle AND t.kind = 'rental' AND t.status IN ('requested','accepted','in_progress')
      AND (COALESCE(t.end_at, t.start_at) AT TIME ZONE 'Africa/Lome')::date >= r.f AND (t.start_at AT TIME ZONE 'Africa/Lome')::date <= r.t
    UNION ALL
    SELECT jsonb_build_object('start', b.start_date, 'end', b.end_date, 'type', 'blocked')
    FROM mobility_blocks b, r WHERE b.vehicle_id = p_vehicle AND b.end_date >= r.f AND b.start_date <= r.t
  ) s
  WHERE EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.id = p_vehicle AND v.kind = 'rental' AND (v.status = 'approved' OR v.owner_id = auth.uid()))
$$;
GRANT EXECUTE ON FUNCTION public.mobility_calendar(uuid, date, date) TO anon, authenticated;

-- ---------- Owners: long-term prices, blocked dates, documents ----------
CREATE OR REPLACE FUNCTION public.set_rental_long_prices(p_vehicle uuid, p_week numeric, p_month numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles;
BEGIN
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF v.kind <> 'rental' THEN RAISE EXCEPTION 'Prix à la semaine et au mois : véhicules de location seulement'; END IF;
  IF NOT v.self_drive AND (p_week IS NOT NULL OR p_month IS NOT NULL) THEN RAISE EXCEPTION 'Prix longue durée : formule sans chauffeur seulement'; END IF;
  IF p_week IS NOT NULL AND v.price_per_day IS NOT NULL AND p_week > v.price_per_day * 7 THEN RAISE EXCEPTION 'Le prix à la semaine doit être inférieur à 7 jours au prix du jour'; END IF;
  IF p_month IS NOT NULL AND v.price_per_day IS NOT NULL AND p_month > v.price_per_day * 30 THEN RAISE EXCEPTION 'Le prix au mois doit être inférieur à 30 jours au prix du jour'; END IF;
  UPDATE mobility_vehicles SET price_per_week = p_week, price_per_month = p_month, updated_at = now() WHERE id = v.id;
END $$;
REVOKE ALL ON FUNCTION public.set_rental_long_prices(uuid, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_rental_long_prices(uuid, numeric, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.block_mobility_dates(p_vehicle uuid, p_start date, p_end date, p_reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles; v_id uuid; v_reason text;
BEGIN
  IF NOT public.hit_rate_limit('mobility_block:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF v.kind <> 'rental' THEN RAISE EXCEPTION 'Le calendrier concerne les véhicules de location'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'Dates invalides'; END IF;
  IF p_end < current_date OR p_start > current_date + 366 OR p_end - p_start > 366 THEN RAISE EXCEPTION 'Bloquez des dates dans l''année qui vient'; END IF;
  IF (SELECT count(*) FROM mobility_blocks WHERE vehicle_id = v.id AND end_date >= current_date) >= 60 THEN RAISE EXCEPTION '60 périodes bloquées au maximum'; END IF;
  IF EXISTS (SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('accepted','in_progress')
       AND tstzrange(t.start_at, COALESCE(t.end_at, t.start_at + interval '1 hour')) && tstzrange((p_start::timestamp AT TIME ZONE 'Africa/Lome'), ((p_end + 1)::timestamp AT TIME ZONE 'Africa/Lome'))) THEN
    RAISE EXCEPTION 'Une location acceptée tombe sur ces dates';
  END IF;
  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');
  IF v_reason IS NOT NULL THEN SELECT masked INTO v_reason FROM public.mask_contacts(left(v_reason, 120)); END IF;
  INSERT INTO mobility_blocks (vehicle_id, owner_id, start_date, end_date, reason) VALUES (v.id, auth.uid(), GREATEST(p_start, current_date), p_end, v_reason)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.block_mobility_dates(uuid, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_mobility_dates(uuid, date, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unblock_mobility_dates(p_block uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM mobility_blocks WHERE id = p_block AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Période introuvable'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.unblock_mobility_dates(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_mobility_dates(uuid) TO authenticated;

-- Document (file in the private kyc-documents bucket, under the owner's folder). Replacing one sends it back to review.
CREATE OR REPLACE FUNCTION public.save_mobility_document(p_vehicle uuid, p_type text, p_path text, p_expires date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles; v_id uuid;
BEGIN
  IF NOT public.hit_rate_limit('mobility_doc:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop d''envois, réessayez plus tard'; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF p_type NOT IN ('license','registration','insurance','inspection') THEN RAISE EXCEPTION 'Type de document inconnu'; END IF;
  IF p_path IS NULL OR p_path NOT LIKE auth.uid()::text || '/%' OR p_path LIKE '%..%' OR length(p_path) > 300 THEN RAISE EXCEPTION 'Fichier invalide : envoyez-le depuis le formulaire'; END IF;
  IF p_expires IS NULL OR p_expires <= current_date THEN RAISE EXCEPTION 'Ce document est déjà expiré : envoyez la version en cours de validité'; END IF;
  IF p_expires > current_date + 3650 THEN RAISE EXCEPTION 'Date d''expiration invalide'; END IF;
  INSERT INTO mobility_documents (vehicle_id, owner_id, doc_type, file_path, expires_at)
  VALUES (v.id, auth.uid(), p_type, p_path, p_expires)
  ON CONFLICT (vehicle_id, doc_type) DO UPDATE SET file_path = EXCLUDED.file_path, expires_at = EXCLUDED.expires_at,
    status = 'pending', review_note = NULL, reminded_at = NULL, updated_at = now()
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'admin_alert', 'Document transport à vérifier', v.make || ' ' || v.plate || ' : nouveau document (' || p_type || ').',
    jsonb_build_object('vehicle_id', v.id, 'link', '/admin?section=transport')
  FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.save_mobility_document(uuid, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_mobility_document(uuid, text, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_mobility_document(p_doc uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d mobility_documents; v mobility_vehicles;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF p_status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE mobility_documents SET status = p_status, review_note = left(p_note, 300), updated_at = now() WHERE id = p_doc RETURNING * INTO d;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document introuvable'; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = d.vehicle_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.owner_id, 'system',
    CASE WHEN p_status = 'approved' THEN 'Document validé ✅' ELSE 'Document refusé' END,
    v.make || ' ' || v.plate || COALESCE(' : ' || left(p_note, 200), '') || CASE WHEN p_status = 'rejected' THEN '. Envoyez une version lisible et en cours de validité.' ELSE '.' END,
    jsonb_build_object('vehicle_id', v.id, 'link', '/transport/conduire'));
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'mobility_document_' || p_status, 'mobility_documents', d.id::text, jsonb_build_object('status', p_status, 'note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.admin_review_mobility_document(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_mobility_document(uuid, text, text) TO authenticated;

-- Going online is refused while a document is expired.
CREATE OR REPLACE FUNCTION public.set_mobility_presence(p_vehicle uuid, p_available boolean, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles;
BEGIN
  IF p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('mobility_presence:' || auth.uid(), 240, 3600) THEN RETURN; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF p_available AND v.status <> 'approved' THEN RAISE EXCEPTION 'Votre véhicule doit d''abord être validé par MIYASHI'; END IF;
  IF p_available AND public.mobility_docs_state(v.id) = 'expired' THEN RAISE EXCEPTION 'Un document du véhicule est expiré : envoyez la nouvelle version pour repasser en ligne'; END IF;
  IF p_available AND v.kind <> 'rental' THEN
    UPDATE mobility_vehicles SET is_available = false WHERE owner_id = auth.uid() AND id <> v.id AND kind <> 'rental';
  END IF;
  UPDATE mobility_vehicles SET is_available = p_available, lat = COALESCE(p_lat, lat), lng = COALESCE(p_lng, lng),
    seen_at = CASE WHEN p_lat IS NOT NULL OR p_available THEN now() ELSE seen_at END WHERE id = v.id;
END $$;
REVOKE ALL ON FUNCTION public.set_mobility_presence(uuid, boolean, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mobility_presence(uuid, boolean, double precision, double precision) TO authenticated;

-- Daily: expired documents put the vehicle offline; reminder X days before.
CREATE OR REPLACE FUNCTION public.check_mobility_documents()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n_exp int := 0; n_rem int := 0; r record; v_days int := public.mobility_num('mobility_doc_reminder_days', 15)::int;
BEGIN
  FOR r IN UPDATE mobility_documents d SET status = 'expired', updated_at = now()
           WHERE d.status IN ('approved','pending') AND d.expires_at < current_date RETURNING d.vehicle_id, d.owner_id, d.doc_type LOOP
    UPDATE mobility_vehicles SET is_available = false, updated_at = now() WHERE id = r.vehicle_id;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT r.owner_id, 'system', 'Document expiré ⛔', v.make || ' ' || v.plate || ' : ' ||
      CASE r.doc_type WHEN 'license' THEN 'permis' WHEN 'registration' THEN 'carte grise' WHEN 'insurance' THEN 'assurance' ELSE 'visite technique' END ||
      ' expiré. Le véhicule est hors ligne jusqu''à l''envoi du nouveau document.', jsonb_build_object('vehicle_id', v.id, 'link', '/transport/conduire')
    FROM mobility_vehicles v WHERE v.id = r.vehicle_id;
    n_exp := n_exp + 1;
  END LOOP;
  FOR r IN UPDATE mobility_documents d SET reminded_at = now()
           WHERE d.status = 'approved' AND d.reminded_at IS NULL AND d.expires_at <= current_date + v_days RETURNING d.vehicle_id, d.owner_id, d.doc_type, d.expires_at LOOP
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT r.owner_id, 'system', 'Document bientôt expiré', v.make || ' ' || v.plate || ' : ' ||
      CASE r.doc_type WHEN 'license' THEN 'permis' WHEN 'registration' THEN 'carte grise' WHEN 'insurance' THEN 'assurance' ELSE 'visite technique' END ||
      ' valable jusqu''au ' || to_char(r.expires_at, 'DD/MM/YYYY') || '. Envoyez le nouveau pour rester en ligne.', jsonb_build_object('vehicle_id', v.id, 'link', '/transport/conduire')
    FROM mobility_vehicles v WHERE v.id = r.vehicle_id;
    n_rem := n_rem + 1;
  END LOOP;
  RETURN jsonb_build_object('expired', n_exp, 'reminded', n_rem);
END $$;
REVOKE ALL ON FUNCTION public.check_mobility_documents() FROM PUBLIC, anon, authenticated;

-- ---------- Safety: share a trip, SOS ----------
CREATE OR REPLACE FUNCTION public.share_mobility_trip(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_token text; v_exp timestamptz;
BEGIN
  IF NOT public.hit_rate_limit('mobility_share:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de liens créés, réessayez plus tard'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND (rider_id = auth.uid() OR provider_id = auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF t.status NOT IN ('open','requested','accepted','arrived','in_progress') THEN RAISE EXCEPTION 'Partage possible seulement pendant la course'; END IF;
  SELECT token INTO v_token FROM mobility_shares WHERE trip_id = t.id AND created_by = auth.uid() AND expires_at > now() LIMIT 1;
  IF v_token IS NOT NULL THEN RETURN jsonb_build_object('token', v_token); END IF;
  v_token := replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_exp := GREATEST(COALESCE(t.end_at, t.start_at), now()) + interval '12 hours';
  INSERT INTO mobility_shares (token, trip_id, created_by, expires_at) VALUES (v_token, t.id, auth.uid(), v_exp);
  RETURN jsonb_build_object('token', v_token, 'expires_at', v_exp);
END $$;
REVOKE ALL ON FUNCTION public.share_mobility_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_mobility_trip(uuid) TO authenticated;

-- Public page for a relative: no phone, no full name; position only while the trip is running.
CREATE OR REPLACE FUNCTION public.track_shared_trip(p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s mobility_shares; t mobility_trips; v mobility_vehicles; v_live boolean;
BEGIN
  IF p_token IS NULL OR length(p_token) <> 40 THEN RAISE EXCEPTION 'Lien invalide ou expiré'; END IF;
  SELECT * INTO s FROM mobility_shares WHERE token = p_token AND expires_at > now();
  IF NOT FOUND THEN RAISE EXCEPTION 'Lien invalide ou expiré'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = s.trip_id;
  SELECT * INTO v FROM mobility_vehicles WHERE id = t.vehicle_id;
  v_live := t.status IN ('accepted','arrived','in_progress');
  RETURN jsonb_build_object('code', t.code, 'kind', t.kind, 'service', t.service, 'status', t.status,
    'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'end_at', t.end_at,
    'pickup', CASE WHEN t.pickup_lat IS NOT NULL THEN jsonb_build_object('lat', t.pickup_lat, 'lng', t.pickup_lng) END,
    'dropoff', CASE WHEN t.dropoff_lat IS NOT NULL THEN jsonb_build_object('lat', t.dropoff_lat, 'lng', t.dropoff_lng) END,
    'rider_name', public.first_name_of(t.rider_id),
    'driver_name', CASE WHEN t.provider_id IS NOT NULL AND t.status NOT IN ('open','requested') THEN public.first_name_of(t.provider_id) END,
    'vehicle', CASE WHEN v.id IS NOT NULL AND t.status NOT IN ('open','requested') THEN jsonb_build_object('make', v.make, 'model', v.model, 'color', v.color, 'plate', v.plate) END,
    'position', CASE WHEN v_live AND t.provider_lat IS NOT NULL THEN jsonb_build_object('lat', t.provider_lat, 'lng', t.provider_lng, 'seen_at', t.provider_seen_at) END,
    'started_at', t.started_at, 'completed_at', t.completed_at, 'expires_at', s.expires_at);
END $$;
GRANT EXECUTE ON FUNCTION public.track_shared_trip(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.mobility_sos(p_trip uuid, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_id uuid; v_note text; v_lat double precision := p_lat; v_lng double precision := p_lng; v_where text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_sos:' || auth.uid(), 5, 3600) THEN RAISE EXCEPTION 'Alerte déjà envoyée : l''équipe MIYASHI vous contacte. En cas de danger immédiat, appelez la police (117 au Togo, 112 ailleurs).'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND (rider_id = auth.uid() OR provider_id = auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF t.status NOT IN ('accepted','arrived','in_progress','completed','disputed') OR (t.status = 'completed' AND t.completed_at < now() - interval '2 hours') THEN
    RAISE EXCEPTION 'Alerte possible pendant la course';
  END IF;
  IF v_lat IS NOT NULL AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180) THEN v_lat := NULL; v_lng := NULL; END IF;
  IF v_lat IS NULL THEN v_lat := t.provider_lat; v_lng := t.provider_lng; END IF;
  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');
  IF v_note IS NOT NULL THEN SELECT masked INTO v_note FROM public.mask_contacts(left(v_note, 300)); END IF;
  INSERT INTO mobility_sos (trip_id, user_id, lat, lng, note) VALUES (t.id, auth.uid(), v_lat, v_lng, v_note) RETURNING id INTO v_id;
  v_where := CASE WHEN v_lat IS NOT NULL THEN ' · position ' || round(v_lat::numeric, 5) || ', ' || round(v_lng::numeric, 5) ELSE '' END;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'admin_alert', '🚨 SOS transport ' || t.code,
    CASE WHEN t.rider_id = auth.uid() THEN 'Le client ' ELSE 'Le chauffeur ' END || public.first_name_of(auth.uid()) || ' demande de l''aide' || v_where || COALESCE(' · ' || v_note, ''),
    jsonb_build_object('trip_id', t.id, 'sos_id', v_id, 'lat', v_lat, 'lng', v_lng, 'link', '/admin?section=transport')
  FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.mobility_sos(uuid, double precision, double precision, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobility_sos(uuid, double precision, double precision, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_handle_sos(p_sos uuid, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s mobility_sos;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  UPDATE mobility_sos SET status = 'handled', handled_by = auth.uid(), handled_note = left(p_note, 500), handled_at = now()
  WHERE id = p_sos AND status = 'open' RETURNING * INTO s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable ou déjà traitée'; END IF;
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'mobility_sos_handled', 'mobility_sos', s.id::text, jsonb_build_object('note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.admin_handle_sos(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_handle_sos(uuid, text) TO authenticated;

-- ---------- Riders rated by drivers, automatic suspensions ----------
CREATE OR REPLACE FUNCTION public.rate_mobility_rider(p_trip uuid, p_rating int, p_review text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_review text; r mobility_riders;
BEGIN
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Note de 1 à 5'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR t.status NOT IN ('completed','disputed') THEN RAISE EXCEPTION 'Notez un client après la course'; END IF;
  IF t.rider_rating IS NOT NULL THEN RAISE EXCEPTION 'Déjà noté'; END IF;
  IF t.completed_at < now() - interval '7 days' THEN RAISE EXCEPTION 'Notez dans les 7 jours après la course'; END IF;
  v_review := NULLIF(btrim(COALESCE(p_review, '')), '');
  IF v_review IS NOT NULL THEN SELECT masked INTO v_review FROM public.mask_contacts(left(v_review, 300)); END IF;
  UPDATE mobility_trips SET rider_rating = p_rating, rider_review = v_review, updated_at = now() WHERE id = t.id;
  INSERT INTO mobility_riders (user_id, rating, ratings_count) VALUES (t.rider_id, p_rating, 1)
  ON CONFLICT (user_id) DO UPDATE SET rating = (mobility_riders.rating * mobility_riders.ratings_count + p_rating) / (mobility_riders.ratings_count + 1),
    ratings_count = mobility_riders.ratings_count + 1, updated_at = now()
  RETURNING * INTO r;
  IF r.ratings_count >= 5 AND r.rating < public.mobility_num('mobility_rider_min_rating', 2.5)
     AND (r.suspended_until IS NULL OR r.suspended_until < now()) THEN
    UPDATE mobility_riders SET suspended_until = now() + interval '30 days' WHERE user_id = r.user_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.user_id, 'system', 'Transport suspendu 30 jours',
      'Plusieurs chauffeurs ont signalé des problèmes (note moyenne ' || round(r.rating, 1) || '/5). Vous pourrez commander à nouveau dans 30 jours. Contactez le support pour contester.',
      jsonb_build_object('link', '/transport'));
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'admin_alert', 'Client transport suspendu', public.first_name_of(r.user_id) || ' : note ' || round(r.rating, 1) || '/5 sur ' || r.ratings_count || ' courses.',
      jsonb_build_object('user_id', r.user_id, 'link', '/admin?section=transport')
    FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.rate_mobility_rider(uuid, int, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_mobility_rider(uuid, int, text) TO authenticated;

-- A suspended rider cannot book.
CREATE OR REPLACE FUNCTION public.mobility_trip_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_until timestamptz;
BEGIN
  SELECT suspended_until INTO v_until FROM mobility_riders WHERE user_id = NEW.rider_id;
  IF v_until > now() THEN
    RAISE EXCEPTION 'Votre accès au transport est suspendu jusqu''au % (notes des chauffeurs). Contactez le support.', to_char(v_until AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mobility_trip_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobility_trip_guard ON public.mobility_trips;
CREATE TRIGGER mobility_trip_guard BEFORE INSERT ON public.mobility_trips FOR EACH ROW EXECUTE FUNCTION public.mobility_trip_guard();

-- A vehicle whose average falls under the threshold (after 10 ratings) is suspended for review.
CREATE OR REPLACE FUNCTION public.mobility_vehicle_rating_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.ratings_count > OLD.ratings_count AND NEW.status = 'approved' AND NEW.ratings_count >= 10
     AND NEW.rating < public.mobility_num('mobility_driver_min_rating', 3) THEN
    NEW.status := 'suspended'; NEW.is_available := false; NEW.review_note := 'Suspendu automatiquement : note moyenne ' || round(NEW.rating, 1) || '/5';
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (NEW.owner_id, 'system', 'Véhicule suspendu',
      NEW.make || ' ' || NEW.plate || ' : note moyenne ' || round(NEW.rating, 1) || '/5. Un administrateur va examiner votre compte.',
      jsonb_build_object('vehicle_id', NEW.id, 'link', '/transport/conduire'));
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'admin_alert', 'Véhicule suspendu (notes)', NEW.make || ' ' || NEW.plate || ' : ' || round(NEW.rating, 1) || '/5 sur ' || NEW.ratings_count || ' notes.',
      jsonb_build_object('vehicle_id', NEW.id, 'link', '/admin?section=transport')
    FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mobility_vehicle_rating_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobility_vehicle_rating_guard ON public.mobility_vehicles;
CREATE TRIGGER mobility_vehicle_rating_guard BEFORE UPDATE OF ratings_count ON public.mobility_vehicles FOR EACH ROW EXECUTE FUNCTION public.mobility_vehicle_rating_guard();

-- Drivers see the rider's score before accepting.
CREATE OR REPLACE FUNCTION public.mobility_open_requests()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'pickup_address', t.pickup_address,
      'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'hours', t.hours, 'passengers', t.passengers, 'note', t.note,
      'distance_km', t.distance_km, 'price', t.price, 'payment_mode', t.payment_mode, 'commission_pct', public.mobility_commission_pct(v.owner_id, t.kind),
      'rider_name', public.first_name_of(t.rider_id), 'vehicle_id', v.id,
      'rider_rating', (SELECT round(r.rating, 1) FROM mobility_riders r WHERE r.user_id = t.rider_id AND r.ratings_count > 0),
      'rider_ratings', COALESCE((SELECT r.ratings_count FROM mobility_riders r WHERE r.user_id = t.rider_id), 0),
      'km_to_pickup', round(public.km_between(v.lat, v.lng, t.pickup_lat, t.pickup_lng)::numeric, 1)) ORDER BY t.created_at DESC), '[]'::jsonb)
  FROM mobility_trips t
  JOIN LATERAL (SELECT * FROM mobility_vehicles mv WHERE mv.owner_id = auth.uid() AND mv.kind = t.kind AND mv.status = 'approved' AND mv.is_available
    AND mv.seats >= t.passengers ORDER BY mv.seen_at DESC NULLS LAST LIMIT 1) v ON true
  WHERE t.status = 'open' AND t.expires_at > now() AND t.rider_id <> auth.uid()
    AND (public.km_between(v.lat, v.lng, t.pickup_lat, t.pickup_lng) <= 15 OR v.lat IS NULL OR t.pickup_lat IS NULL)
  LIMIT 50
$$;
REVOKE ALL ON FUNCTION public.mobility_open_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobility_open_requests() TO authenticated;

-- Trip details: adds rider score, rider rating state, open SOS.
CREATE OR REPLACE FUNCTION public.get_mobility_trip(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v mobility_vehicles; v_role text;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  v_role := CASE WHEN t.rider_id = auth.uid() THEN 'rider' WHEN t.provider_id = auth.uid() THEN 'provider'
                 WHEN public.has_role(auth.uid(), 'admin') THEN 'admin' END;
  IF v_role IS NULL THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = t.vehicle_id;
  RETURN to_jsonb(t) - 'rider_id' - 'provider_id' - 'cancelled_by'
    - CASE WHEN v_role = 'rider' THEN 'rider_review' ELSE '' END || jsonb_build_object('role', v_role,
    'rider_name', public.first_name_of(t.rider_id),
    'rider_score', CASE WHEN v_role <> 'rider' THEN (SELECT jsonb_build_object('rating', round(r.rating, 1), 'count', r.ratings_count) FROM mobility_riders r WHERE r.user_id = t.rider_id) END,
    'provider', CASE WHEN t.provider_id IS NOT NULL THEN jsonb_build_object('name', public.first_name_of(t.provider_id),
      'photo_url', (SELECT photo_url FROM driver_profiles WHERE user_id = t.provider_id),
      'verified', EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = t.provider_id AND k.status = 'approved')) END,
    'vehicle', CASE WHEN v.id IS NOT NULL THEN public.mobility_vehicle_public(v, t.status NOT IN ('open','requested','cancelled','declined','expired') OR v_role <> 'rider') END,
    'provider_position', CASE WHEN t.status IN ('accepted','arrived','in_progress') AND t.provider_lat IS NOT NULL
      THEN jsonb_build_object('lat', t.provider_lat, 'lng', t.provider_lng, 'seen_at', t.provider_seen_at) END,
    'km_to_pickup', CASE WHEN t.status = 'accepted' THEN round(public.km_between(t.provider_lat, t.provider_lng, t.pickup_lat, t.pickup_lng)::numeric, 1) END,
    'sos_open', EXISTS (SELECT 1 FROM mobility_sos s WHERE s.trip_id = t.id AND s.user_id = auth.uid() AND s.status = 'open'),
    'messages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('mine', m.sender_id = auth.uid(), 'body', m.body, 'at', m.created_at) ORDER BY m.created_at), '[]'::jsonb)
      FROM (SELECT * FROM mobility_messages WHERE trip_id = t.id ORDER BY created_at DESC LIMIT 50) m));
END $$;
REVOKE ALL ON FUNCTION public.get_mobility_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mobility_trip(uuid) TO authenticated;

-- Extras for the provider page: documents, blocked dates, riders to rate, own rider status.
CREATE OR REPLACE FUNCTION public.my_mobility_extras()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'documents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'vehicle_id', d.vehicle_id, 'doc_type', d.doc_type, 'expires_at', d.expires_at,
        'status', CASE WHEN d.status = 'approved' AND d.expires_at < current_date THEN 'expired' ELSE d.status END, 'review_note', d.review_note) ORDER BY d.doc_type), '[]'::jsonb)
      FROM mobility_documents d WHERE d.owner_id = auth.uid()),
    'docs_state', (SELECT COALESCE(jsonb_object_agg(v.id, jsonb_build_object('state', public.mobility_docs_state(v.id), 'required', public.mobility_required_docs(v))), '{}'::jsonb)
      FROM mobility_vehicles v WHERE v.owner_id = auth.uid()),
    'blocks', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'vehicle_id', b.vehicle_id, 'start_date', b.start_date, 'end_date', b.end_date, 'reason', b.reason)
        ORDER BY b.start_date), '[]'::jsonb) FROM mobility_blocks b WHERE b.owner_id = auth.uid() AND b.end_date >= current_date),
    'to_rate', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'rider_name', public.first_name_of(t.rider_id),
        'completed_at', t.completed_at, 'pickup_address', t.pickup_address) ORDER BY t.completed_at DESC), '[]'::jsonb)
      FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('completed','disputed') AND t.rider_rating IS NULL
        AND t.completed_at > now() - interval '7 days'),
    'rider', (SELECT jsonb_build_object('rating', round(r.rating, 1), 'count', r.ratings_count, 'suspended_until', r.suspended_until)
      FROM mobility_riders r WHERE r.user_id = auth.uid()));
END $$;
REVOKE ALL ON FUNCTION public.my_mobility_extras() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_mobility_extras() TO authenticated;

-- Admin: SOS, documents to check, suspended accounts.
CREATE OR REPLACE FUNCTION public.admin_mobility_safety()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN jsonb_build_object(
    'sos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'trip_id', s.trip_id, 'code', t.code, 'kind', t.kind, 'status', t.status,
        'who', CASE WHEN s.user_id = t.rider_id THEN 'rider' ELSE 'driver' END, 'name', public.first_name_of(s.user_id),
        'rider', public.first_name_of(t.rider_id), 'driver', public.first_name_of(t.provider_id),
        'plate', (SELECT plate FROM mobility_vehicles WHERE id = t.vehicle_id),
        'lat', s.lat, 'lng', s.lng, 'live_lat', t.provider_lat, 'live_lng', t.provider_lng, 'live_at', t.provider_seen_at,
        'note', s.note, 'created_at', s.created_at, 'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address) ORDER BY s.created_at DESC), '[]'::jsonb)
      FROM mobility_sos s JOIN mobility_trips t ON t.id = s.trip_id WHERE s.status = 'open'),
    'documents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'vehicle_id', d.vehicle_id, 'doc_type', d.doc_type, 'file_path', d.file_path,
        'expires_at', d.expires_at, 'make', v.make, 'plate', v.plate, 'kind', v.kind, 'owner_name', public.first_name_of(d.owner_id), 'created_at', d.updated_at)
        ORDER BY d.updated_at), '[]'::jsonb)
      FROM mobility_documents d JOIN mobility_vehicles v ON v.id = d.vehicle_id WHERE d.status = 'pending'),
    'suspended_riders', (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'name', public.first_name_of(r.user_id), 'rating', round(r.rating, 1),
        'count', r.ratings_count, 'until', r.suspended_until)), '[]'::jsonb) FROM mobility_riders r WHERE r.suspended_until > now()),
    'expiring', (SELECT count(*) FROM mobility_documents d WHERE d.status = 'approved' AND d.expires_at <= current_date + 15));
END $$;
REVOKE ALL ON FUNCTION public.admin_mobility_safety() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_mobility_safety() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_lift_rider_suspension(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  UPDATE mobility_riders SET suspended_until = NULL, updated_at = now() WHERE user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_user, 'system', 'Transport réactivé', 'Vous pouvez de nouveau commander des courses et des locations.', jsonb_build_object('link', '/transport'));
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after) VALUES (auth.uid(), 'mobility_rider_unsuspended', 'mobility_riders', p_user::text, '{}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.admin_lift_rider_suspension(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_lift_rider_suspension(uuid) TO authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('miyashi-mobility-documents') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-mobility-documents');
    PERFORM cron.schedule('miyashi-mobility-documents', '17 5 * * *', 'SELECT public.check_mobility_documents()');
  END IF;
END $cron$;
