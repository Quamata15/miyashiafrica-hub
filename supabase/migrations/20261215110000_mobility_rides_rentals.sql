-- ============================================================================
-- MIYASHI Transport: moto-taxis (zemidjans), car rides, vehicle rental with or without driver
--
-- Who offers what
--   zem     moto-taxi. Free for everyone: no commission, paid in cash to the zemidjan.
--   car     taxi / car with driver for a ride: from A to B, or the whole course (car at your disposal, by the hour).
--   rental  vehicle rented by the hour (with driver) or by the day (with or without driver), in town or out of town,
--           by individuals, taxi owners or rental companies.
-- How MIYASHI earns (decision: commission rather than a monthly fee, so nobody pays before earning)
--   car rides 10 %, rentals 8 %; "Flotte Pro" option (25 000 F / month) lowers it to 4 % for fleets.
--   Every rate is a setting (admin → Transport).
-- Money: car rides are paid from the wallet (held when requested, paid to the driver at the end) or in cash
-- (the commission is then taken from the driver's wallet); rentals are paid from the wallet, with the deposit
-- held for vehicles without driver and given back when the vehicle is returned in good condition.
-- Safety: vehicles are checked by an admin before going online; the plate is shown to the customer once the trip
-- is accepted; no phone numbers: messages inside the trip, contacts masked; live position during the trip.
-- ============================================================================

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('mobility_zem_per_km', '100', 'Transport : prix indicatif zem (moto-taxi) au km, payé en espèces'),
  ('mobility_zem_min', '200', 'Transport : course zem minimum (FCFA)'),
  ('mobility_car_per_km', '350', 'Transport : course en voiture, prix au km'),
  ('mobility_car_min', '1500', 'Transport : course en voiture minimum (FCFA)'),
  ('mobility_car_hour', '3000', 'Transport : voiture avec chauffeur à disposition, prix de l''heure'),
  ('mobility_ride_commission_pct', '10', 'Transport : commission sur les courses en voiture (%)'),
  ('mobility_rental_commission_pct', '8', 'Transport : commission sur les locations (%)'),
  ('mobility_fleet_pro_price', '25000', 'Transport : option Flotte Pro, prix par mois (FCFA)'),
  ('mobility_fleet_pro_commission_pct', '4', 'Transport : commission avec Flotte Pro (%)'),
  ('mobility_out_of_city_pct', '30', 'Transport : majoration des locations hors ville (%)'),
  ('mobility_cancel_fee', '500', 'Transport : frais d''annulation d''une course en voiture déjà acceptée (FCFA, versés au chauffeur)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.mobility_num(p_key text, p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(NULLIF(public.setting(p_key) #>> '{}', '')::numeric, p_default)
$$;

-- ---------- Tables ----------
CREATE TABLE IF NOT EXISTS public.mobility_operators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  fleet_pro_until timestamptz,
  cancellations int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mobility_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('zem','car','rental')),
  operator text NOT NULL DEFAULT 'individual' CHECK (operator IN ('individual','company')),
  company_name text CHECK (company_name IS NULL OR length(company_name) <= 120),
  make text NOT NULL CHECK (length(make) BETWEEN 2 AND 40),
  model text CHECK (model IS NULL OR length(model) <= 40),
  color text CHECK (color IS NULL OR length(color) <= 30),
  year int CHECK (year IS NULL OR year BETWEEN 1980 AND 2100),
  seats int NOT NULL DEFAULT 4 CHECK (seats BETWEEN 1 AND 60),
  plate text NOT NULL CHECK (length(plate) BETWEEN 3 AND 20),
  photo_url text CHECK (photo_url IS NULL OR length(photo_url) <= 500),
  city text NOT NULL CHECK (length(city) BETWEEN 2 AND 80),
  country text NOT NULL DEFAULT 'TG' CHECK (length(country) = 2),
  with_driver boolean NOT NULL DEFAULT true,
  self_drive boolean NOT NULL DEFAULT false,
  price_per_hour numeric CHECK (price_per_hour IS NULL OR price_per_hour BETWEEN 500 AND 1000000),
  price_per_day numeric CHECK (price_per_day IS NULL OR price_per_day BETWEEN 1000 AND 5000000),
  price_per_day_driver numeric CHECK (price_per_day_driver IS NULL OR price_per_day_driver BETWEEN 1000 AND 5000000),
  deposit numeric NOT NULL DEFAULT 0 CHECK (deposit BETWEEN 0 AND 5000000),
  out_of_city boolean NOT NULL DEFAULT true,
  description text CHECK (description IS NULL OR length(description) <= 600),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  review_note text,
  is_available boolean NOT NULL DEFAULT false,
  lat double precision, lng double precision, seen_at timestamptz,
  rating numeric NOT NULL DEFAULT 0, ratings_count int NOT NULL DEFAULT 0, trips int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'rental' OR (with_driver AND NOT self_drive)),
  CHECK (with_driver OR self_drive),
  CHECK (kind <> 'rental' OR price_per_day IS NOT NULL OR price_per_day_driver IS NOT NULL OR price_per_hour IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS mobility_vehicles_search_idx ON public.mobility_vehicles (kind, status, city);
CREATE INDEX IF NOT EXISTS mobility_vehicles_owner_idx ON public.mobility_vehicles (owner_id);

CREATE TABLE IF NOT EXISTS public.mobility_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL DEFAULT upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  rider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('zem','car','rental')),
  service text NOT NULL CHECK (service IN ('point_to_point','full_course','rental')),
  scope text NOT NULL DEFAULT 'city' CHECK (scope IN ('city','out_of_city')),
  with_driver boolean NOT NULL DEFAULT true,
  vehicle_id uuid REFERENCES public.mobility_vehicles(id) ON DELETE SET NULL,
  provider_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  pickup_address text NOT NULL CHECK (length(pickup_address) BETWEEN 2 AND 300),
  pickup_lat double precision, pickup_lng double precision,
  dropoff_address text CHECK (dropoff_address IS NULL OR length(dropoff_address) <= 300),
  dropoff_lat double precision, dropoff_lng double precision,
  start_at timestamptz NOT NULL DEFAULT now(),
  end_at timestamptz,
  hours numeric, days int,
  passengers int NOT NULL DEFAULT 1 CHECK (passengers BETWEEN 1 AND 60),
  note text CHECK (note IS NULL OR length(note) <= 300),
  distance_km numeric,
  price numeric NOT NULL CHECK (price >= 0),
  commission numeric NOT NULL DEFAULT 0 CHECK (commission >= 0),
  commission_pct numeric NOT NULL DEFAULT 0,
  deposit numeric NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash','wallet')),
  amount_held numeric NOT NULL DEFAULT 0 CHECK (amount_held >= 0),
  deposit_held numeric NOT NULL DEFAULT 0 CHECK (deposit_held >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','requested','accepted','arrived','in_progress','completed','cancelled','expired','declined','disputed')),
  cancel_reason text, cancelled_by uuid,
  dispute_reason text, resolution text,
  accepted_at timestamptz, arrived_at timestamptz, started_at timestamptz, completed_at timestamptz, cancelled_at timestamptz,
  expires_at timestamptz,
  provider_lat double precision, provider_lng double precision, provider_seen_at timestamptz,
  rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  review text CHECK (review IS NULL OR length(review) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_trips_rider_idx ON public.mobility_trips (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mobility_trips_provider_idx ON public.mobility_trips (provider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mobility_trips_open_idx ON public.mobility_trips (kind, status) WHERE status IN ('open','requested');
CREATE INDEX IF NOT EXISTS mobility_trips_vehicle_idx ON public.mobility_trips (vehicle_id, start_at) WHERE vehicle_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mobility_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.mobility_trips(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_messages_trip_idx ON public.mobility_messages (trip_id, created_at);

-- Row level security: read your own rows; every change goes through the functions below.
ALTER TABLE public.mobility_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobility_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobility_operators, public.mobility_vehicles, public.mobility_trips, public.mobility_messages FROM anon, authenticated;
GRANT SELECT ON public.mobility_operators, public.mobility_vehicles, public.mobility_trips, public.mobility_messages TO authenticated;

DROP POLICY IF EXISTS "Own operator row" ON public.mobility_operators;
CREATE POLICY "Own operator row" ON public.mobility_operators FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own vehicles" ON public.mobility_vehicles;
CREATE POLICY "Own vehicles" ON public.mobility_vehicles FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Own trips" ON public.mobility_trips;
CREATE POLICY "Own trips" ON public.mobility_trips FOR SELECT TO authenticated
  USING (rider_id = (SELECT auth.uid()) OR provider_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Trip messages" ON public.mobility_messages;
CREATE POLICY "Trip messages" ON public.mobility_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.mobility_trips t WHERE t.id = trip_id
    AND (t.rider_id = (SELECT auth.uid()) OR t.provider_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'))));

-- ---------- Helpers ----------
CREATE OR REPLACE FUNCTION public.mobility_commission_pct(p_owner uuid, p_kind text)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_kind = 'zem' THEN 0
    WHEN EXISTS (SELECT 1 FROM mobility_operators o WHERE o.user_id = p_owner AND o.fleet_pro_until > now())
      THEN public.mobility_num('mobility_fleet_pro_commission_pct', 4)
    WHEN p_kind = 'car' THEN public.mobility_num('mobility_ride_commission_pct', 10)
    ELSE public.mobility_num('mobility_rental_commission_pct', 8) END
$$;
REVOKE ALL ON FUNCTION public.mobility_commission_pct(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobility_commission_pct(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mobility_vehicle_public(v mobility_vehicles, p_with_plate boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', v.id, 'kind', v.kind, 'operator', v.operator, 'company_name', v.company_name,
    'owner_name', public.first_name_of(v.owner_id), 'make', v.make, 'model', v.model, 'color', v.color, 'year', v.year, 'seats', v.seats,
    'photo_url', v.photo_url, 'city', v.city, 'country', v.country, 'with_driver', v.with_driver, 'self_drive', v.self_drive,
    'price_per_hour', v.price_per_hour, 'price_per_day', v.price_per_day, 'price_per_day_driver', v.price_per_day_driver,
    'deposit', v.deposit, 'out_of_city', v.out_of_city, 'description', v.description,
    'rating', round(v.rating, 1), 'ratings_count', v.ratings_count, 'trips', v.trips,
    'verified', EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = v.owner_id AND k.status = 'approved'),
    'plate', CASE WHEN p_with_plate THEN v.plate END)
$$;
REVOKE ALL ON FUNCTION public.mobility_vehicle_public(mobility_vehicles, boolean) FROM PUBLIC, anon, authenticated;

-- Price of a trip. p: kind, service, scope, with_driver, vehicle_id, pickup/dropoff address + lat/lng, start_at, end_at, hours.
CREATE OR REPLACE FUNCTION public.quote_mobility(p jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_kind text := p->>'kind'; v_service text := COALESCE(p->>'service', 'point_to_point'); v_scope text := COALESCE(p->>'scope', 'city');
  v_driver boolean := COALESCE((p->>'with_driver')::boolean, true);
  la1 double precision := NULLIF(p->>'pickup_lat','')::double precision; ln1 double precision := NULLIF(p->>'pickup_lng','')::double precision;
  la2 double precision := NULLIF(p->>'dropoff_lat','')::double precision; ln2 double precision := NULLIF(p->>'dropoff_lng','')::double precision;
  v_km numeric; v_raw double precision; v_price numeric := 0; v_deposit numeric := 0; v_hours numeric; v_days int;
  v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
  v mobility_vehicles; v_pct numeric; v_owner uuid;
BEGIN
  IF v_kind NOT IN ('zem','car','rental') THEN RAISE EXCEPTION 'Type de transport inconnu'; END IF;
  IF v_scope NOT IN ('city','out_of_city') THEN RAISE EXCEPTION 'Zone inconnue'; END IF;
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
    v_hours := ceil(extract(epoch FROM v_end - v_start) / 3600);
    IF v_driver AND v.price_per_hour IS NOT NULL AND v_hours < 8 THEN
      v_price := GREATEST(v_hours, 2) * v.price_per_hour;          -- a few hours with driver
    ELSE
      v_days := GREATEST(1, ceil(v_hours / 24.0)::int);
      v_price := v_days * COALESCE(CASE WHEN v_driver THEN v.price_per_day_driver ELSE v.price_per_day END,
                                   CASE WHEN v_driver THEN v.price_per_hour * 10 END);
      IF v_price IS NULL THEN RAISE EXCEPTION 'Prix non renseigné pour cette formule'; END IF;
    END IF;
    IF v_scope = 'out_of_city' THEN v_price := v_price * (1 + public.mobility_num('mobility_out_of_city_pct', 30) / 100); END IF;
    v_price := ceil(v_price / 100) * 100;
    v_deposit := CASE WHEN v_driver THEN 0 ELSE v.deposit END;
  END IF;
  v_pct := CASE WHEN v_kind = 'zem' THEN 0 WHEN v_owner IS NOT NULL THEN public.mobility_commission_pct(v_owner, v_kind)
                WHEN v_kind = 'car' THEN public.mobility_num('mobility_ride_commission_pct', 10) END;
  RETURN jsonb_build_object('kind', v_kind, 'service', v_service, 'distance_km', v_km, 'price', v_price, 'deposit', v_deposit,
    'hours', v_hours, 'days', v_days, 'commission_pct', v_pct, 'minutes', CASE WHEN v_km IS NOT NULL THEN GREATEST(3, ceil(v_km * 60 / 25)) END,
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2) END,
    'payment', CASE WHEN v_kind = 'zem' THEN 'cash' WHEN v_kind = 'rental' THEN 'wallet' ELSE 'cash_or_wallet' END);
END $$;
GRANT EXECUTE ON FUNCTION public.quote_mobility(jsonb) TO anon, authenticated;

-- Vehicles to rent (and taxis / zems around), public information only.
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
      AND (p_kind <> 'rental' OR p_start IS NULL OR p_end IS NULL OR NOT EXISTS (
        SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('requested','accepted','in_progress')
          AND tstzrange(t.start_at, COALESCE(t.end_at, t.start_at + interval '1 hour')) && tstzrange(p_start, p_end)))
      AND (p_kind = 'rental' OR (p_lat IS NULL OR public.km_between(p_lat, p_lng, v.lat, v.lng) <= 15))
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100)
  ) x
$$;
GRANT EXECUTE ON FUNCTION public.search_mobility(text, text, boolean, timestamptz, timestamptz, double precision, double precision, int) TO anon, authenticated;

-- ---------- Owners: vehicles ----------
CREATE OR REPLACE FUNCTION public.save_mobility_vehicle(p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles; v_id uuid := NULLIF(p->>'id','')::uuid; v_kind text := p->>'kind'; v_photo text := NULLIF(btrim(COALESCE(p->>'photo_url','')), '');
        v_desc text; v_hits int; v_resubmit boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_vehicle:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  IF v_kind NOT IN ('zem','car','rental') THEN RAISE EXCEPTION 'Type de véhicule inconnu'; END IF;
  IF v_photo IS NOT NULL AND v_photo NOT LIKE 'https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/product-media/' || auth.uid() || '/%' THEN
    RAISE EXCEPTION 'Photo invalide : envoyez-la depuis le formulaire';
  END IF;
  v_desc := NULLIF(btrim(COALESCE(p->>'description','')), '');
  IF v_desc IS NOT NULL THEN SELECT masked, hits INTO v_desc, v_hits FROM public.mask_contacts(left(v_desc, 600)); END IF;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM mobility_vehicles WHERE owner_id = auth.uid()) >= 50 THEN RAISE EXCEPTION '50 véhicules au maximum par compte'; END IF;
    INSERT INTO mobility_operators (user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
    INSERT INTO mobility_vehicles (owner_id, kind, operator, company_name, make, model, color, year, seats, plate, photo_url, city, country,
      with_driver, self_drive, price_per_hour, price_per_day, price_per_day_driver, deposit, out_of_city, description)
    VALUES (auth.uid(), v_kind, COALESCE(p->>'operator','individual'), NULLIF(btrim(COALESCE(p->>'company_name','')), ''),
      btrim(p->>'make'), NULLIF(btrim(COALESCE(p->>'model','')), ''), NULLIF(btrim(COALESCE(p->>'color','')), ''), NULLIF(p->>'year','')::int,
      COALESCE(NULLIF(p->>'seats','')::int, CASE WHEN v_kind = 'zem' THEN 1 ELSE 4 END), upper(btrim(p->>'plate')), v_photo,
      btrim(p->>'city'), upper(COALESCE(NULLIF(p->>'country',''), 'TG')),
      CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'with_driver')::boolean, true) ELSE true END,
      CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'self_drive')::boolean, false) ELSE false END,
      NULLIF(p->>'price_per_hour','')::numeric, NULLIF(p->>'price_per_day','')::numeric, NULLIF(p->>'price_per_day_driver','')::numeric,
      COALESCE(NULLIF(p->>'deposit','')::numeric, 0), COALESCE((p->>'out_of_city')::boolean, true), v_desc)
    RETURNING id INTO v_id;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'admin_alert', 'Véhicule à vérifier', 'Un nouveau véhicule (' || v_kind || ') attend votre validation.', jsonb_build_object('vehicle_id', v_id, 'link', '/admin?section=transport')
    FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
    RETURN v_id;
  END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = v_id AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF v.status = 'suspended' THEN RAISE EXCEPTION 'Véhicule suspendu : contactez le support'; END IF;
  -- changing what was checked (type, plate, photo) sends the vehicle back to the admin
  v_resubmit := v_kind <> v.kind OR upper(btrim(p->>'plate')) <> v.plate OR v_photo IS DISTINCT FROM v.photo_url;
  UPDATE mobility_vehicles SET kind = v_kind, operator = COALESCE(p->>'operator', operator), company_name = NULLIF(btrim(COALESCE(p->>'company_name','')), ''),
    make = btrim(p->>'make'), model = NULLIF(btrim(COALESCE(p->>'model','')), ''), color = NULLIF(btrim(COALESCE(p->>'color','')), ''),
    year = NULLIF(p->>'year','')::int, seats = COALESCE(NULLIF(p->>'seats','')::int, seats), plate = upper(btrim(p->>'plate')), photo_url = v_photo,
    city = btrim(p->>'city'), country = upper(COALESCE(NULLIF(p->>'country',''), country)),
    with_driver = CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'with_driver')::boolean, with_driver) ELSE true END,
    self_drive = CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'self_drive')::boolean, self_drive) ELSE false END,
    price_per_hour = NULLIF(p->>'price_per_hour','')::numeric, price_per_day = NULLIF(p->>'price_per_day','')::numeric,
    price_per_day_driver = NULLIF(p->>'price_per_day_driver','')::numeric, deposit = COALESCE(NULLIF(p->>'deposit','')::numeric, 0),
    out_of_city = COALESCE((p->>'out_of_city')::boolean, out_of_city), description = v_desc,
    status = CASE WHEN v_resubmit AND status IN ('approved','rejected') THEN 'pending' ELSE status END,
    is_available = CASE WHEN v_resubmit THEN false ELSE is_available END, updated_at = now()
  WHERE id = v.id;
  RETURN v.id;
END $$;
REVOKE ALL ON FUNCTION public.save_mobility_vehicle(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_mobility_vehicle(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_mobility_vehicle(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM mobility_trips WHERE vehicle_id = p_id AND status IN ('requested','accepted','arrived','in_progress','disputed')) THEN
    RAISE EXCEPTION 'Ce véhicule a une course ou une location en cours';
  END IF;
  DELETE FROM mobility_vehicles WHERE id = p_id AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.delete_mobility_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_mobility_vehicle(uuid) TO authenticated;

-- Online / offline, with the current position (zems and taxis are found around the customer).
CREATE OR REPLACE FUNCTION public.set_mobility_presence(p_vehicle uuid, p_available boolean, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles;
BEGIN
  IF p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('mobility_presence:' || auth.uid(), 240, 3600) THEN RETURN; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF p_available AND v.status <> 'approved' THEN RAISE EXCEPTION 'Votre véhicule doit d''abord être validé par MIYASHI'; END IF;
  -- one vehicle online at a time for the same driver (zem and car)
  IF p_available AND v.kind <> 'rental' THEN
    UPDATE mobility_vehicles SET is_available = false WHERE owner_id = auth.uid() AND id <> v.id AND kind <> 'rental';
  END IF;
  UPDATE mobility_vehicles SET is_available = p_available, lat = COALESCE(p_lat, lat), lng = COALESCE(p_lng, lng),
    seen_at = CASE WHEN p_lat IS NOT NULL OR p_available THEN now() ELSE seen_at END WHERE id = v.id;
END $$;
REVOKE ALL ON FUNCTION public.set_mobility_presence(uuid, boolean, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_mobility_presence(uuid, boolean, double precision, double precision) TO authenticated;

-- ---------- Customers: requests ----------
CREATE OR REPLACE FUNCTION public.request_mobility(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q jsonb; v mobility_vehicles; v_kind text := p->>'kind'; v_mode text; v_id uuid; v_price numeric; v_dep numeric; v_hold numeric;
        v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
        v_note text; v_hits int; v_pickup jsonb; v_drop jsonb; v_notified int := 0; v_service text; v_city int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_request:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  IF (SELECT count(*) FROM mobility_trips WHERE rider_id = auth.uid() AND status IN ('open','requested')) >= 3 THEN
    RAISE EXCEPTION 'Vous avez déjà 3 demandes en attente : annulez-en une';
  END IF;
  IF length(btrim(COALESCE(p->>'pickup_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez le point de départ'; END IF;
  IF v_start < now() - interval '10 minutes' OR v_start > now() + interval '180 days' THEN RAISE EXCEPTION 'Date de départ invalide'; END IF;
  v_service := CASE WHEN v_kind = 'rental' THEN 'rental' WHEN v_kind = 'car' AND p->>'service' = 'full_course' THEN 'full_course' ELSE 'point_to_point' END;
  IF v_service = 'point_to_point' AND length(btrim(COALESCE(p->>'dropoff_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez la destination'; END IF;
  q := public.quote_mobility(p || jsonb_build_object('service', v_service));
  v_price := (q->>'price')::numeric; v_dep := COALESCE((q->>'deposit')::numeric, 0);
  v_mode := CASE WHEN v_kind = 'zem' THEN 'cash' WHEN v_kind = 'rental' THEN 'wallet' ELSE COALESCE(NULLIF(p->>'payment_mode',''), 'wallet') END;
  IF v_mode NOT IN ('cash','wallet') THEN RAISE EXCEPTION 'Mode de paiement inconnu'; END IF;
  v_note := NULLIF(btrim(COALESCE(p->>'note','')), '');
  IF v_note IS NOT NULL THEN SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(v_note, 300)); END IF;
  v_pickup := q->'pickup'; v_drop := q->'dropoff';

  IF v_kind = 'rental' THEN
    SELECT * INTO v FROM mobility_vehicles WHERE id = (p->>'vehicle_id')::uuid FOR UPDATE;
    IF v.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas louer votre propre véhicule'; END IF;
    IF v_start < now() + interval '1 hour' AND COALESCE((p->>'with_driver')::boolean, true) = false THEN
      RAISE EXCEPTION 'Sans chauffeur, réservez au moins une heure à l''avance (remise des clés)';
    END IF;
    IF EXISTS (SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('requested','accepted','in_progress')
       AND tstzrange(t.start_at, t.end_at) && tstzrange(v_start, v_end)) THEN
      RAISE EXCEPTION 'Ce véhicule est déjà réservé sur ces dates';
    END IF;
  END IF;

  v_hold := CASE WHEN v_mode = 'wallet' THEN v_price + v_dep ELSE 0 END;
  IF v_hold > 0 THEN
    UPDATE wallets SET balance = balance - v_hold, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_hold;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires (rechargez votre portefeuille)', v_hold; END IF;
  END IF;

  INSERT INTO mobility_trips (rider_id, kind, service, scope, with_driver, vehicle_id, provider_id, pickup_address, pickup_lat, pickup_lng,
    dropoff_address, dropoff_lat, dropoff_lng, start_at, end_at, hours, days, passengers, note, distance_km, price, commission_pct,
    deposit, payment_mode, amount_held, deposit_held, status, expires_at)
  VALUES (auth.uid(), v_kind, v_service, COALESCE(p->>'scope','city'), CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'with_driver')::boolean, true) ELSE true END,
    v.id, v.owner_id, btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision,
    NULLIF(btrim(COALESCE(p->>'dropoff_address','')), ''), (v_drop->>'lat')::double precision, (v_drop->>'lng')::double precision,
    v_start, CASE WHEN v_kind = 'rental' THEN v_end WHEN v_service = 'full_course' THEN v_start + make_interval(hours => (q->>'hours')::int) END,
    (q->>'hours')::numeric, (q->>'days')::int, LEAST(GREATEST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 1), 60), v_note,
    (q->>'distance_km')::numeric, v_price, COALESCE((q->>'commission_pct')::numeric, 0), v_dep, v_mode,
    CASE WHEN v_mode = 'wallet' THEN v_price ELSE 0 END, CASE WHEN v_mode = 'wallet' THEN v_dep ELSE 0 END,
    CASE WHEN v_kind = 'rental' THEN 'requested' ELSE 'open' END,
    CASE WHEN v_kind = 'rental' THEN LEAST(v_start, now() + interval '24 hours') ELSE GREATEST(v_start, now()) + interval '15 minutes' END)
  RETURNING id INTO v_id;

  IF v_hold > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (auth.uid(), 'purchase', -v_hold, CASE WHEN v_kind = 'rental' THEN 'Location bloquée' || CASE WHEN v_dep > 0 THEN ' (dont caution ' || v_dep || ' F)' ELSE '' END
      ELSE 'Course en voiture bloquée' END, v_id, 'wallet', 'completed');
  END IF;

  IF v_kind = 'rental' THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (v.owner_id, 'order', 'Demande de location 🚗',
      v.make || COALESCE(' ' || v.model, '') || ' du ' || to_char(v_start AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' au ' ||
      to_char(v_end AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' — ' || v_price || ' FCFA. Acceptez ou refusez.',
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire'));
  ELSE
    -- drivers around (15 km, online in the last 30 min), otherwise in the same city
    v_city := public.geo_city_of(btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision);
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT DISTINCT ON (mv.owner_id) mv.owner_id, 'delivery_request', CASE WHEN v_kind = 'zem' THEN 'Client zem à proximité 🛵' ELSE 'Course en voiture 🚕' END,
      left(btrim(p->>'pickup_address'), 60) || COALESCE(' → ' || left(btrim(p->>'dropoff_address'), 60), '') || ' · ' || v_price || ' FCFA' ||
      CASE WHEN v_mode = 'cash' THEN ' en espèces' ELSE ' (payé par MIYASHI)' END,
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire')
    FROM mobility_vehicles mv
    WHERE mv.kind = v_kind AND mv.status = 'approved' AND mv.is_available AND mv.owner_id <> auth.uid() AND mv.seats >= LEAST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 60)
      AND ((mv.seen_at > now() - interval '30 minutes' AND public.km_between((v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision, mv.lat, mv.lng) <= 15)
           OR (mv.lat IS NULL AND v_city IS NOT NULL AND public.geo_city_of(mv.city, NULL, NULL) = v_city))
    LIMIT 100;
    GET DIAGNOSTICS v_notified = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('success', true, 'trip_id', v_id, 'price', v_price, 'deposit', v_dep, 'held', v_hold, 'drivers_notified', v_notified);
END $$;
REVOKE ALL ON FUNCTION public.request_mobility(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_mobility(jsonb) TO authenticated;

-- Give back what is held for a trip (price and/or deposit), optionally keeping part for the provider.
CREATE OR REPLACE FUNCTION public._mobility_refund(t mobility_trips, p_keep_for_provider numeric DEFAULT 0, p_label text DEFAULT 'Remboursement')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_keep numeric := LEAST(GREATEST(COALESCE(p_keep_for_provider, 0), 0), t.amount_held); v_back numeric;
BEGIN
  v_back := t.amount_held - v_keep + t.deposit_held;
  IF v_back > 0 THEN
    UPDATE wallets SET balance = balance + v_back, updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', v_back, p_label || ' ' || t.code, t.id, 'completed');
  END IF;
  IF v_keep > 0 AND t.provider_id IS NOT NULL THEN
    INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
    UPDATE wallets SET balance = balance + v_keep, total_earned = total_earned + v_keep, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'escrow_release', v_keep, 'Frais d''annulation ' || t.code, t.id, 'completed');
  END IF;
  UPDATE mobility_trips SET amount_held = 0, deposit_held = 0, updated_at = now() WHERE id = t.id;
END $$;
REVOKE ALL ON FUNCTION public._mobility_refund(mobility_trips, numeric, text) FROM PUBLIC, anon, authenticated;

-- Pay the provider at the end (price - commission); cash: the commission is taken from the provider's wallet.
CREATE OR REPLACE FUNCTION public._mobility_settle(t mobility_trips)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_comm numeric := round(t.price * t.commission_pct / 100);
BEGIN
  INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
  IF t.payment_mode = 'wallet' AND t.amount_held > 0 THEN
    UPDATE wallets SET balance = balance + (t.amount_held - v_comm), total_earned = total_earned + (t.amount_held - v_comm), updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'escrow_release', t.amount_held - v_comm, CASE WHEN t.kind = 'rental' THEN 'Location ' ELSE 'Course ' END || t.code ||
      CASE WHEN v_comm > 0 THEN ' (commission ' || v_comm || ' F déduite)' ELSE '' END, t.id, 'completed');
  ELSIF t.payment_mode = 'cash' AND v_comm > 0 THEN
    UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'commission', -v_comm, 'Commission course payée en espèces ' || t.code, t.id, 'completed');
  END IF;
  UPDATE mobility_trips SET commission = v_comm, amount_held = 0, updated_at = now() WHERE id = t.id;
  UPDATE mobility_vehicles SET trips = trips + 1 WHERE id = t.vehicle_id;
  RETURN v_comm;
END $$;
REVOKE ALL ON FUNCTION public._mobility_settle(mobility_trips) FROM PUBLIC, anon, authenticated;

-- Requests a driver can take now (zem / car around his online vehicle).
CREATE OR REPLACE FUNCTION public.mobility_open_requests()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'pickup_address', t.pickup_address,
      'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'hours', t.hours, 'passengers', t.passengers, 'note', t.note,
      'distance_km', t.distance_km, 'price', t.price, 'payment_mode', t.payment_mode, 'commission_pct', public.mobility_commission_pct(v.owner_id, t.kind),
      'rider_name', public.first_name_of(t.rider_id), 'vehicle_id', v.id,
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

-- Driver takes a ride, or owner accepts a rental.
CREATE OR REPLACE FUNCTION public.accept_mobility(p_trip uuid, p_vehicle uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v mobility_vehicles; v_pct numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_accept:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF t.kind = 'rental' THEN
    IF t.provider_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
    IF t.status <> 'requested' THEN RAISE EXCEPTION 'Cette demande n''attend plus de réponse'; END IF;
    UPDATE mobility_trips SET status = 'accepted', accepted_at = now(), updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', 'Location acceptée ✅',
      'Votre location ' || t.code || ' est confirmée pour le ' || to_char(t.start_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || '.',
      jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
    RETURN jsonb_build_object('success', true);
  END IF;
  IF t.status <> 'open' OR t.expires_at <= now() THEN RAISE EXCEPTION 'Course déjà prise ou expirée'; END IF;
  IF t.rider_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas prendre votre propre course'; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE owner_id = auth.uid() AND kind = t.kind AND status = 'approved'
    AND (p_vehicle IS NULL OR id = p_vehicle) ORDER BY is_available DESC, seen_at DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun véhicule validé de ce type sur votre compte'; END IF;
  IF EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = auth.uid() AND kind <> 'rental' AND status IN ('accepted','arrived','in_progress')) THEN
    RAISE EXCEPTION 'Terminez d''abord votre course en cours';
  END IF;
  v_pct := public.mobility_commission_pct(auth.uid(), t.kind);
  -- cash ride: the commission will be taken from the driver's wallet at the end, so it must be there
  IF t.payment_mode = 'cash' AND round(t.price * v_pct / 100) > COALESCE((SELECT balance FROM wallets WHERE user_id = auth.uid()), 0) THEN
    RAISE EXCEPTION 'Rechargez votre portefeuille d''au moins % FCFA pour prendre les courses payées en espèces (commission MIYASHI)', round(t.price * v_pct / 100);
  END IF;
  UPDATE mobility_trips SET status = 'accepted', provider_id = auth.uid(), vehicle_id = v.id, commission_pct = v_pct, accepted_at = now(),
    provider_lat = v.lat, provider_lng = v.lng, provider_seen_at = v.seen_at, updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'delivery', CASE WHEN t.kind = 'zem' THEN 'Votre zem arrive 🛵' ELSE 'Votre chauffeur arrive 🚕' END,
    public.first_name_of(auth.uid()) || ' · ' || v.make || COALESCE(' ' || v.model, '') || COALESCE(' ' || v.color, '') || ' · plaque ' || v.plate || '. Suivez-le en direct.',
    jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.accept_mobility(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_mobility(uuid, uuid) TO authenticated;

-- Steps by the provider: arrived, start, complete (rental: start = keys handed over, complete = vehicle returned).
CREATE OR REPLACE FUNCTION public.advance_mobility(p_trip uuid, p_action text, p_damage text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_comm numeric; v_damage text; v_hits int;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF p_action = 'arrived' AND t.status = 'accepted' AND t.kind <> 'rental' THEN
    UPDATE mobility_trips SET status = 'arrived', arrived_at = now(), updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'delivery', 'Votre transport est là 📍',
      'Course ' || t.code || ' : le chauffeur vous attend au point de départ.', jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
  ELSIF p_action = 'start' AND (t.status IN ('accepted','arrived')) THEN
    IF t.kind = 'rental' AND t.start_at > now() + interval '12 hours' THEN RAISE EXCEPTION 'La location commence le %', to_char(t.start_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'); END IF;
    UPDATE mobility_trips SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = t.id;
  ELSIF p_action = 'complete' AND t.status = 'in_progress' THEN
    IF t.kind = 'rental' AND t.deposit_held > 0 AND NULLIF(btrim(COALESCE(p_damage, '')), '') IS NOT NULL THEN
      -- damage reported: the rental is paid, the deposit stays held until an admin decides
      SELECT masked, hits INTO v_damage, v_hits FROM public.mask_contacts(left(btrim(p_damage), 500));
      v_comm := public._mobility_settle(t);
      UPDATE mobility_trips SET status = 'disputed', completed_at = now(), dispute_reason = 'Dégâts signalés par le loueur : ' || v_damage WHERE id = t.id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', 'Caution en attente',
        'Le loueur signale un problème sur le véhicule (' || left(v_damage, 120) || '). MIYASHI examine le dossier : votre caution reste bloquée en attendant.',
        jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
      RETURN jsonb_build_object('success', true, 'status', 'disputed');
    END IF;
    v_comm := public._mobility_settle(t);
    SELECT * INTO t FROM mobility_trips WHERE id = t.id;
    IF t.deposit_held > 0 THEN PERFORM public._mobility_refund(t, 0, 'Caution rendue'); END IF;
    UPDATE mobility_trips SET status = 'completed', completed_at = now(), updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', CASE WHEN t.kind = 'rental' THEN 'Location terminée' ELSE 'Course terminée' END,
      'Merci ! Notez votre ' || CASE WHEN t.kind = 'rental' THEN 'location' ELSE 'course' END || ' ' || t.code || ' pour aider les autres clients.',
      jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
    RETURN jsonb_build_object('success', true, 'status', 'completed', 'commission', v_comm);
  ELSE
    RAISE EXCEPTION 'Action impossible à cette étape';
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.advance_mobility(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_mobility(uuid, text, text) TO authenticated;

-- Cancel: the customer (free before acceptance), the provider (customer fully refunded), the rental owner (decline).
CREATE OR REPLACE FUNCTION public.cancel_mobility(p_trip uuid, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_keep numeric := 0; v_reason text := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 200); v_by_rider boolean;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND (rider_id = auth.uid() OR provider_id = auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF t.status NOT IN ('open','requested','accepted','arrived') THEN RAISE EXCEPTION 'Cette course ne peut plus être annulée'; END IF;
  v_by_rider := t.rider_id = auth.uid();
  IF v_by_rider THEN
    IF t.kind = 'car' AND t.status IN ('accepted','arrived') AND now() > t.accepted_at + interval '3 minutes' THEN
      v_keep := LEAST(public.mobility_num('mobility_cancel_fee', 500), t.amount_held);
    ELSIF t.kind = 'rental' AND t.status = 'accepted' AND t.start_at < now() + interval '24 hours' THEN
      v_keep := round(t.amount_held * 0.2);   -- less than 24 h before: 20 % for the owner
    END IF;
  ELSE
    UPDATE mobility_operators SET cancellations = cancellations + 1 WHERE user_id = auth.uid();
  END IF;
  PERFORM public._mobility_refund(t, v_keep, 'Annulation');
  UPDATE mobility_trips SET status = CASE WHEN NOT v_by_rider AND t.status = 'requested' THEN 'declined' ELSE 'cancelled' END,
    cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason, updated_at = now() WHERE id = t.id;
  IF t.provider_id IS NOT NULL OR NOT v_by_rider THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (CASE WHEN v_by_rider THEN t.provider_id ELSE t.rider_id END, 'order',
      CASE WHEN v_by_rider THEN 'Course annulée par le client' WHEN t.status = 'requested' THEN 'Location refusée' ELSE 'Course annulée par le chauffeur' END,
      t.code || COALESCE(' : ' || v_reason, '') || CASE WHEN NOT v_by_rider AND t.amount_held + t.deposit_held > 0 THEN '. Vous êtes remboursé.' ELSE '.' END,
      jsonb_build_object('trip_id', t.id));
  END IF;
  RETURN jsonb_build_object('success', true, 'fee', v_keep);
END $$;
REVOKE ALL ON FUNCTION public.cancel_mobility(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_mobility(uuid, text) TO authenticated;

-- Live position of the provider during the trip.
CREATE OR REPLACE FUNCTION public.update_mobility_location(p_trip uuid, p_lat double precision, p_lng double precision)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('mobility_loc:' || auth.uid(), 360, 3600) THEN RETURN; END IF;
  UPDATE mobility_trips SET provider_lat = p_lat, provider_lng = p_lng, provider_seen_at = now()
  WHERE id = p_trip AND provider_id = auth.uid() AND status IN ('accepted','arrived','in_progress');
  UPDATE mobility_vehicles SET lat = p_lat, lng = p_lng, seen_at = now()
  WHERE id = (SELECT vehicle_id FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.update_mobility_location(uuid, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_mobility_location(uuid, double precision, double precision) TO authenticated;

-- One trip, for the customer or the provider (plate only once accepted; no phone numbers).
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
  RETURN to_jsonb(t) - 'rider_id' - 'provider_id' - 'cancelled_by' || jsonb_build_object('role', v_role,
    'rider_name', public.first_name_of(t.rider_id),
    'provider', CASE WHEN t.provider_id IS NOT NULL THEN jsonb_build_object('name', public.first_name_of(t.provider_id),
      'photo_url', (SELECT photo_url FROM driver_profiles WHERE user_id = t.provider_id),
      'verified', EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = t.provider_id AND k.status = 'approved')) END,
    'vehicle', CASE WHEN v.id IS NOT NULL THEN public.mobility_vehicle_public(v, t.status NOT IN ('open','requested','cancelled','declined','expired') OR v_role <> 'rider') END,
    'provider_position', CASE WHEN t.status IN ('accepted','arrived','in_progress') AND t.provider_lat IS NOT NULL
      THEN jsonb_build_object('lat', t.provider_lat, 'lng', t.provider_lng, 'seen_at', t.provider_seen_at) END,
    'km_to_pickup', CASE WHEN t.status = 'accepted' THEN round(public.km_between(t.provider_lat, t.provider_lng, t.pickup_lat, t.pickup_lng)::numeric, 1) END,
    'messages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('mine', m.sender_id = auth.uid(), 'body', m.body, 'at', m.created_at) ORDER BY m.created_at), '[]'::jsonb)
      FROM (SELECT * FROM mobility_messages WHERE trip_id = t.id ORDER BY created_at DESC LIMIT 50) m));
END $$;
REVOKE ALL ON FUNCTION public.get_mobility_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mobility_trip(uuid) TO authenticated;

-- Short messages inside a trip ("je suis au portail bleu"), contacts masked.
CREATE OR REPLACE FUNCTION public.send_mobility_message(p_trip uuid, p_body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_body text; v_hits int;
BEGIN
  IF NOT public.hit_rate_limit('mobility_msg:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de messages, réessayez plus tard'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND (rider_id = auth.uid() OR provider_id = auth.uid());
  IF NOT FOUND OR t.provider_id IS NULL THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF t.status NOT IN ('requested','accepted','arrived','in_progress') THEN RAISE EXCEPTION 'La discussion est fermée pour cette course'; END IF;
  v_body := NULLIF(btrim(COALESCE(p_body, '')), '');
  IF v_body IS NULL THEN RAISE EXCEPTION 'Message vide'; END IF;
  SELECT masked, hits INTO v_body, v_hits FROM public.mask_contacts(left(v_body, 500));
  IF v_hits > 0 THEN PERFORM public._record_contact_violation(auth.uid(), 'mobility', CASE WHEN t.rider_id = auth.uid() THEN t.provider_id ELSE t.rider_id END, left(p_body, 200)); END IF;
  INSERT INTO mobility_messages (trip_id, sender_id, body) VALUES (t.id, auth.uid(), v_body);
  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (CASE WHEN t.rider_id = auth.uid() THEN t.provider_id ELSE t.rider_id END, 'message', 'Message · course ' || t.code, left(v_body, 140),
    jsonb_build_object('trip_id', t.id, 'link', CASE WHEN t.rider_id = auth.uid() THEN '/transport/conduire' ELSE '/transport/mes-trajets' END));
END $$;
REVOKE ALL ON FUNCTION public.send_mobility_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_mobility_message(uuid, text) TO authenticated;

-- Rating by the customer.
CREATE OR REPLACE FUNCTION public.rate_mobility(p_trip uuid, p_rating int, p_review text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_review text; v_hits int;
BEGIN
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Note de 1 à 5'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR t.status NOT IN ('completed','disputed') THEN RAISE EXCEPTION 'Notez une course terminée'; END IF;
  IF t.rating IS NOT NULL THEN RAISE EXCEPTION 'Déjà noté'; END IF;
  v_review := NULLIF(btrim(COALESCE(p_review, '')), '');
  IF v_review IS NOT NULL THEN SELECT masked, hits INTO v_review, v_hits FROM public.mask_contacts(left(v_review, 300)); END IF;
  UPDATE mobility_trips SET rating = p_rating, review = v_review, updated_at = now() WHERE id = t.id;
  UPDATE mobility_vehicles SET rating = (rating * ratings_count + p_rating) / (ratings_count + 1), ratings_count = ratings_count + 1 WHERE id = t.vehicle_id;
END $$;
REVOKE ALL ON FUNCTION public.rate_mobility(uuid, int, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_mobility(uuid, int, text) TO authenticated;

-- Customer reports a problem (after or during the trip): an admin decides.
CREATE OR REPLACE FUNCTION public.report_mobility(p_trip uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_reason text; v_hits int;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF t.status NOT IN ('accepted','arrived','in_progress','completed') OR (t.status = 'completed' AND t.completed_at < now() - interval '72 hours') THEN
    RAISE EXCEPTION 'Signalement impossible pour cette course (72 h après la fin au plus)';
  END IF;
  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');
  IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Décrivez le problème en quelques mots'; END IF;
  SELECT masked, hits INTO v_reason, v_hits FROM public.mask_contacts(left(v_reason, 500));
  UPDATE mobility_trips SET status = 'disputed', dispute_reason = 'Signalé par le client : ' || v_reason, updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'admin_alert', 'Litige transport ' || t.code, left(v_reason, 200), jsonb_build_object('trip_id', t.id, 'link', '/admin?section=transport')
  FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION public.report_mobility(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_mobility(uuid, text) TO authenticated;

-- Flotte Pro (optional): lower commission for fleets, paid from the wallet.
CREATE OR REPLACE FUNCTION public.subscribe_fleet_pro(p_months int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_price numeric; v_until timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_months NOT IN (1, 3, 6, 12) THEN RAISE EXCEPTION 'Durée : 1, 3, 6 ou 12 mois'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = auth.uid() AND kind <> 'zem' AND status = 'approved') THEN
    RAISE EXCEPTION 'Flotte Pro concerne les voitures et véhicules de location validés';
  END IF;
  v_price := public.mobility_num('mobility_fleet_pro_price', 25000) * p_months * CASE p_months WHEN 12 THEN 0.8 WHEN 6 THEN 0.9 ELSE 1 END;
  UPDATE wallets SET balance = balance - v_price, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_price;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires', v_price; END IF;
  INSERT INTO mobility_operators (user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  UPDATE mobility_operators SET fleet_pro_until = GREATEST(COALESCE(fleet_pro_until, now()), now()) + make_interval(months => p_months)
  WHERE user_id = auth.uid() RETURNING fleet_pro_until INTO v_until;
  INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (auth.uid(), 'subscription', -v_price, 'Flotte Pro ' || p_months || ' mois', 'completed');
  RETURN jsonb_build_object('success', true, 'until', v_until, 'price', v_price);
END $$;
REVOKE ALL ON FUNCTION public.subscribe_fleet_pro(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscribe_fleet_pro(int) TO authenticated;

-- Provider dashboard.
CREATE OR REPLACE FUNCTION public.my_mobility()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'vehicles', (SELECT COALESCE(jsonb_agg(to_jsonb(v) - 'owner_id' ORDER BY v.created_at), '[]'::jsonb) FROM mobility_vehicles v WHERE v.owner_id = auth.uid()),
    'jobs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'status', t.status,
        'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'end_at', t.end_at, 'price', t.price,
        'payment_mode', t.payment_mode, 'with_driver', t.with_driver, 'scope', t.scope, 'deposit', t.deposit, 'rider_name', public.first_name_of(t.rider_id),
        'pickup_lat', t.pickup_lat, 'pickup_lng', t.pickup_lng, 'dropoff_lat', t.dropoff_lat, 'dropoff_lng', t.dropoff_lng) ORDER BY t.start_at), '[]'::jsonb)
      FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('requested','accepted','arrived','in_progress')),
    'earned_month', (SELECT COALESCE(sum(t.price - t.commission), 0) FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('completed','disputed')
      AND t.completed_at >= date_trunc('month', now())),
    'trips_month', (SELECT count(*) FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('completed','disputed') AND t.completed_at >= date_trunc('month', now())),
    'fleet_pro_until', (SELECT fleet_pro_until FROM mobility_operators WHERE user_id = auth.uid()),
    'rates', jsonb_build_object('car', public.mobility_commission_pct(auth.uid(), 'car'), 'rental', public.mobility_commission_pct(auth.uid(), 'rental'),
      'fleet_pro_price', public.mobility_num('mobility_fleet_pro_price', 25000), 'fleet_pro_pct', public.mobility_num('mobility_fleet_pro_commission_pct', 4)));
END $$;
REVOKE ALL ON FUNCTION public.my_mobility() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_mobility() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_mobility_trips()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'status', t.status,
      'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'end_at', t.end_at,
      'price', t.price, 'deposit', t.deposit, 'payment_mode', t.payment_mode, 'rating', t.rating, 'created_at', t.created_at,
      'vehicle', (SELECT jsonb_build_object('make', v.make, 'model', v.model, 'photo_url', v.photo_url) FROM mobility_vehicles v WHERE v.id = t.vehicle_id))
    ORDER BY t.created_at DESC), '[]'::jsonb)
  FROM (SELECT * FROM mobility_trips WHERE rider_id = auth.uid() ORDER BY created_at DESC LIMIT 100) t
$$;
REVOKE ALL ON FUNCTION public.my_mobility_trips() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_mobility_trips() TO authenticated;

-- ---------- Admin ----------
CREATE OR REPLACE FUNCTION public.admin_review_vehicle(p_vehicle uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v mobility_vehicles;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF p_status NOT IN ('approved','rejected','suspended','pending') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE mobility_vehicles SET status = p_status, review_note = left(p_note, 300), is_available = CASE WHEN p_status = 'approved' THEN is_available ELSE false END, updated_at = now()
  WHERE id = p_vehicle RETURNING * INTO v;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v.owner_id, 'system',
    CASE p_status WHEN 'approved' THEN 'Véhicule validé ✅' WHEN 'rejected' THEN 'Véhicule refusé' WHEN 'suspended' THEN 'Véhicule suspendu' ELSE 'Véhicule à revoir' END,
    v.make || ' ' || v.plate || COALESCE(' : ' || left(p_note, 200), '') || CASE WHEN p_status = 'approved' THEN '. Passez « en ligne » pour recevoir des clients.' ELSE '' END,
    jsonb_build_object('vehicle_id', v.id, 'link', '/transport/conduire'));
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'mobility_vehicle_' || p_status, 'mobility_vehicles', v.id::text, jsonb_build_object('status', p_status, 'note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.admin_review_vehicle(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_vehicle(uuid, text, text) TO authenticated;

-- Dispute: refund part of the price and decide what happens to the deposit.
CREATE OR REPLACE FUNCTION public.admin_resolve_mobility(p_trip uuid, p_refund numeric DEFAULT 0, p_deposit_to_owner numeric DEFAULT 0, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_ref numeric; v_dep numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND OR t.status <> 'disputed' THEN RAISE EXCEPTION 'Aucun litige ouvert sur cette course'; END IF;
  v_dep := LEAST(GREATEST(COALESCE(p_deposit_to_owner, 0), 0), t.deposit_held);
  -- price already paid to the provider: a refund is taken back from the provider's wallet
  v_ref := LEAST(GREATEST(COALESCE(p_refund, 0), 0), CASE WHEN t.payment_mode = 'wallet' THEN t.price ELSE 0 END);
  IF v_ref > 0 AND t.provider_id IS NOT NULL THEN
    UPDATE wallets SET balance = balance - v_ref, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'refund', -v_ref, 'Litige ' || t.code || ' : remboursement client', t.id, 'completed');
    UPDATE wallets SET balance = balance + v_ref, updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', v_ref, 'Litige ' || t.code || ' : remboursement', t.id, 'completed');
  END IF;
  IF v_dep > 0 THEN
    INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
    UPDATE wallets SET balance = balance + v_dep, total_earned = total_earned + v_dep, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'escrow_release', v_dep, 'Caution retenue (dégâts) ' || t.code, t.id, 'completed');
  END IF;
  IF t.deposit_held - v_dep > 0 THEN
    UPDATE wallets SET balance = balance + (t.deposit_held - v_dep), updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', t.deposit_held - v_dep, 'Caution rendue ' || t.code, t.id, 'completed');
  END IF;
  UPDATE mobility_trips SET status = 'completed', deposit_held = 0, resolution = left(COALESCE(p_note, ''), 500) ||
    ' (remboursé ' || v_ref || ' F, caution au loueur ' || v_dep || ' F)', updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'system', 'Litige ' || t.code || ' tranché', COALESCE(left(p_note, 200), 'Décision de MIYASHI') || ' · remboursé : ' || v_ref || ' F, caution retenue : ' || v_dep || ' F.',
    jsonb_build_object('trip_id', t.id)
  FROM unnest(ARRAY[t.rider_id, t.provider_id]) u WHERE u IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.admin_resolve_mobility(uuid, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_mobility(uuid, numeric, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_mobility_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN jsonb_build_object(
    'pending_vehicles', (SELECT COALESCE(jsonb_agg(to_jsonb(v) || jsonb_build_object('owner_name', public.first_name_of(v.owner_id),
        'owner_kyc', EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = v.owner_id AND k.status = 'approved')) ORDER BY v.created_at), '[]'::jsonb)
      FROM mobility_vehicles v WHERE v.status = 'pending'),
    'disputes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'price', t.price, 'deposit_held', t.deposit_held,
        'payment_mode', t.payment_mode, 'dispute_reason', t.dispute_reason, 'rider', public.first_name_of(t.rider_id), 'provider', public.first_name_of(t.provider_id),
        'completed_at', t.completed_at) ORDER BY t.updated_at), '[]'::jsonb) FROM mobility_trips t WHERE t.status = 'disputed'),
    'stats', jsonb_build_object(
      'vehicles', (SELECT jsonb_object_agg(kind, n) FROM (SELECT kind, count(*) n FROM mobility_vehicles WHERE status = 'approved' GROUP BY kind) x),
      'online', (SELECT count(*) FROM mobility_vehicles WHERE is_available AND seen_at > now() - interval '30 minutes'),
      'trips_month', (SELECT count(*) FROM mobility_trips WHERE status IN ('completed','disputed') AND completed_at >= date_trunc('month', now())),
      'revenue_month', (SELECT COALESCE(sum(commission), 0) FROM mobility_trips WHERE completed_at >= date_trunc('month', now())),
      'open_now', (SELECT count(*) FROM mobility_trips WHERE status IN ('open','requested'))));
END $$;
REVOKE ALL ON FUNCTION public.admin_mobility_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_mobility_overview() TO authenticated;

-- ---------- Expiry (every 5 minutes) ----------
CREATE OR REPLACE FUNCTION public.expire_mobility()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; n int := 0;
BEGIN
  FOR t IN SELECT * FROM mobility_trips WHERE status IN ('open','requested') AND expires_at < now() FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._mobility_refund(t, 0, 'Demande expirée');
    UPDATE mobility_trips SET status = 'expired', updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order',
      CASE WHEN t.kind = 'rental' THEN 'Location sans réponse' ELSE 'Personne n''a pris la course' END,
      t.code || CASE WHEN t.amount_held + t.deposit_held > 0 THEN ' : vous êtes remboursé. ' ELSE ' : ' END || 'Réessayez ou choisissez un autre véhicule.',
      jsonb_build_object('trip_id', t.id, 'link', '/transport'));
    n := n + 1;
  END LOOP;
  -- vehicles that stopped sending their position are put offline
  UPDATE mobility_vehicles SET is_available = false WHERE is_available AND kind <> 'rental' AND seen_at < now() - interval '2 hours';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expire_mobility() FROM PUBLIC, anon, authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('miyashi-mobility-expiry') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-mobility-expiry');
    PERFORM cron.schedule('miyashi-mobility-expiry', '*/5 * * * *', 'SELECT public.expire_mobility()');
  END IF;
END $cron$;

-- Feature flag (admin → Fonctions) so the module can be switched off.
INSERT INTO public.feature_flags (key, enabled, description)
SELECT 'transport', true, 'Transport : zems, courses en voiture, location de véhicules'
WHERE to_regclass('public.feature_flags') IS NOT NULL
ON CONFLICT (key) DO NOTHING;
