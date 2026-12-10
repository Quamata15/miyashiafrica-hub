-- Transport spaces: a driver space, a space for individuals (passengers and owners renting out their vehicle)
-- and a space for rental companies (agency page, fleet, drivers, maintenance, check-in / check-out reports).
-- Everything is paid in the app, never in cash. Writes go through SECURITY DEFINER functions only.

-- 1. Tables ----------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mobility_agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  slug text NOT NULL UNIQUE,
  logo_url text, cover_url text,
  city text NOT NULL, country text NOT NULL DEFAULT 'TG',
  address text, description text, opening_hours text, license_number text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  review_note text,
  default_driver_share numeric NOT NULL DEFAULT 30 CHECK (default_driver_share BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mobility_agencies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agency owner or admin reads" ON public.mobility_agencies;
CREATE POLICY "agency owner or admin reads" ON public.mobility_agencies FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.mobility_agency_drivers (
  agency_id uuid NOT NULL REFERENCES public.mobility_agencies ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.mobility_vehicles ON DELETE SET NULL,
  share_pct numeric NOT NULL DEFAULT 30 CHECK (share_pct BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  joined_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz,
  PRIMARY KEY (agency_id, driver_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS mobility_agency_drivers_one_agency ON public.mobility_agency_drivers (driver_id) WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS mobility_agency_drivers_one_vehicle ON public.mobility_agency_drivers (vehicle_id) WHERE status = 'active' AND vehicle_id IS NOT NULL;
ALTER TABLE public.mobility_agency_drivers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agency driver rows" ON public.mobility_agency_drivers;
CREATE POLICY "agency driver rows" ON public.mobility_agency_drivers FOR SELECT TO authenticated
  USING (driver_id = (SELECT auth.uid()) OR (SELECT public.is_admin())
    OR EXISTS (SELECT 1 FROM public.mobility_agencies a WHERE a.id = agency_id AND a.owner_id = (SELECT auth.uid())));

CREATE TABLE IF NOT EXISTS public.mobility_agency_invites (
  code text PRIMARY KEY,
  agency_id uuid NOT NULL REFERENCES public.mobility_agencies ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  used_by uuid REFERENCES auth.users ON DELETE SET NULL, used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_agency_invites_agency ON public.mobility_agency_invites (agency_id);
ALTER TABLE public.mobility_agency_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "agency invites owner" ON public.mobility_agency_invites;
CREATE POLICY "agency invites owner" ON public.mobility_agency_invites FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.mobility_agencies a WHERE a.id = agency_id AND a.owner_id = (SELECT auth.uid())));

CREATE TABLE IF NOT EXISTS public.mobility_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.mobility_vehicles ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('vidange','pneus','freins','revision','reparation','assurance','visite','autre')),
  done_on date NOT NULL, km integer CHECK (km >= 0), cost numeric NOT NULL DEFAULT 0 CHECK (cost >= 0),
  note text, next_due_on date, next_due_km integer CHECK (next_due_km >= 0), reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_maintenance_vehicle ON public.mobility_maintenance (vehicle_id, done_on DESC);
CREATE INDEX IF NOT EXISTS mobility_maintenance_owner ON public.mobility_maintenance (owner_id);
CREATE INDEX IF NOT EXISTS mobility_maintenance_due ON public.mobility_maintenance (next_due_on) WHERE next_due_on IS NOT NULL;
ALTER TABLE public.mobility_maintenance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "maintenance owner" ON public.mobility_maintenance;
CREATE POLICY "maintenance owner" ON public.mobility_maintenance FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

ALTER TABLE public.mobility_trips ADD COLUMN IF NOT EXISTS driver_id uuid REFERENCES auth.users ON DELETE SET NULL;
ALTER TABLE public.mobility_trips ADD COLUMN IF NOT EXISTS fleet_share numeric NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS mobility_trips_driver ON public.mobility_trips (driver_id) WHERE driver_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mobility_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.mobility_trips ON DELETE CASCADE,
  phase text NOT NULL CHECK (phase IN ('pickup','return')),
  made_by uuid REFERENCES auth.users ON DELETE SET NULL,
  km integer CHECK (km >= 0), fuel_pct integer CHECK (fuel_pct BETWEEN 0 AND 100),
  photos text[] NOT NULL DEFAULT '{}', damages text,
  rider_ok boolean, rider_note text, rider_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, phase)
);
ALTER TABLE public.mobility_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection parties" ON public.mobility_inspections;
CREATE POLICY "inspection parties" ON public.mobility_inspections FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.mobility_trips t WHERE t.id = trip_id
    AND (SELECT auth.uid()) IN (t.rider_id, t.provider_id, t.driver_id)));

CREATE TABLE IF NOT EXISTS public.mobility_places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
  address text NOT NULL CHECK (char_length(address) BETWEEN 2 AND 200),
  lat double precision CHECK (lat BETWEEN -90 AND 90), lng double precision CHECK (lng BETWEEN -180 AND 180),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, label)
);
ALTER TABLE public.mobility_places ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own places" ON public.mobility_places;
CREATE POLICY "own places" ON public.mobility_places FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Money moved between an agency and its drivers nets to zero in the ledger.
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
    WHEN 'fleet_share' THEN 'transfer:fleet'
    ELSE 'adjustment' END
$function$;

-- 2. Helpers ---------------------------------------------------------------------------------------------
-- Is this storage URL one of ours, uploaded by the caller?
CREATE OR REPLACE FUNCTION public._own_upload(p_url text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT p_url IS NULL OR p_url = '' OR p_url ~ ('^https://[a-z0-9.-]+/storage/v1/object/public/[a-z0-9_-]+/' || auth.uid()::text || '/')
$function$;

-- The active agency link of a driver, if any.
CREATE OR REPLACE FUNCTION public._agency_driver(p_driver uuid)
 RETURNS public.mobility_agency_drivers LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT * FROM mobility_agency_drivers WHERE driver_id = p_driver AND status = 'active' LIMIT 1
$function$;

-- Vehicles a user may drive: his own, or the agency vehicle assigned to him.
CREATE OR REPLACE FUNCTION public._may_drive(p_vehicle uuid, p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.id = p_vehicle AND v.owner_id = p_user)
      OR EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = p_vehicle AND d.driver_id = p_user AND d.status = 'active')
$function$;

-- Split of a settled trip between an agency and its driver (in the app, recorded in the ledger).
CREATE OR REPLACE FUNCTION public._mobility_fleet_split(t public.mobility_trips, p_net numeric)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid; v_share numeric; v_amt numeric; v_from uuid; v_to uuid; v_label text;
BEGIN
  IF COALESCE(p_net, 0) <= 0 OR t.vehicle_id IS NULL THEN RETURN 0; END IF;
  SELECT owner_id INTO v_owner FROM mobility_vehicles WHERE id = t.vehicle_id;
  IF t.kind <> 'rental' AND v_owner IS DISTINCT FROM t.provider_id THEN
    -- an agency driver did the ride: he keeps his share, the rest goes to the agency
    SELECT d.share_pct INTO v_share FROM mobility_agency_drivers d JOIN mobility_agencies a ON a.id = d.agency_id
      WHERE a.owner_id = v_owner AND d.driver_id = t.provider_id ORDER BY (d.status = 'active') DESC LIMIT 1;
    IF NOT FOUND THEN RETURN 0; END IF;
    v_amt := round(p_net * (100 - v_share) / 100); v_from := t.provider_id; v_to := v_owner;
    v_label := 'Part agence ' || t.code;
  ELSIF t.kind = 'rental' AND t.driver_id IS NOT NULL AND t.driver_id IS DISTINCT FROM t.provider_id THEN
    -- rental with driver: the agency pays its driver his share
    SELECT d.share_pct INTO v_share FROM mobility_agency_drivers d JOIN mobility_agencies a ON a.id = d.agency_id
      WHERE a.owner_id = t.provider_id AND d.driver_id = t.driver_id ORDER BY (d.status = 'active') DESC LIMIT 1;
    IF NOT FOUND THEN RETURN 0; END IF;
    v_amt := round(p_net * v_share / 100); v_from := t.provider_id; v_to := t.driver_id;
    v_label := 'Part chauffeur ' || t.code;
  ELSE
    RETURN 0;
  END IF;
  IF COALESCE(v_amt, 0) <= 0 THEN RETURN 0; END IF;
  INSERT INTO wallets (user_id) VALUES (v_to) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance - v_amt, total_earned = GREATEST(total_earned - v_amt, 0), updated_at = now() WHERE user_id = v_from;
  UPDATE wallets SET balance = balance + v_amt, total_earned = total_earned + v_amt, updated_at = now() WHERE user_id = v_to;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status) VALUES
    (v_from, 'fleet_share', -v_amt, v_label, t.id, 'completed'),
    (v_to, 'fleet_share', v_amt, v_label, t.id, 'completed');
  UPDATE mobility_trips SET fleet_share = v_amt WHERE id = t.id;
  RETURN v_amt;
END $function$;

-- 3. Settlement, acceptance, presence and requests now know agency drivers ------------------------------
CREATE OR REPLACE FUNCTION public._mobility_settle(t mobility_trips)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_comm numeric := round(t.price * t.commission_pct / 100); v_inv uuid; v_label text; v_in numeric := 0; v_net numeric := 0;
BEGIN
  INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
  v_label := CASE WHEN t.kind = 'rental' THEN 'Location ' ELSE 'Course ' END || t.code;
  IF COALESCE(t.promo_discount, 0) = 0 AND t.payment_mode IN ('wallet','cash') THEN
    IF t.payment_mode = 'wallet' AND t.amount_held > 0 THEN
      UPDATE wallets SET balance = balance + (t.amount_held - v_comm), total_earned = total_earned + (t.amount_held - v_comm), updated_at = now() WHERE user_id = t.provider_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'escrow_release', t.amount_held - v_comm, v_label || CASE WHEN v_comm > 0 THEN ' (commission ' || v_comm || ' F déduite)' ELSE '' END, t.id, 'completed');
      v_net := t.amount_held - v_comm;
    ELSIF t.payment_mode = 'cash' AND v_comm > 0 THEN
      UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = t.provider_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'commission', -v_comm, 'Commission course payée en espèces ' || t.code, t.id, 'completed');
    END IF;
  ELSE
    IF t.payment_mode = 'wallet' AND t.amount_held > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'escrow_release', t.amount_held, v_label || ' (payé par le client)', t.id, 'completed');
      v_in := v_in + t.amount_held;
    END IF;
    IF t.payment_mode = 'company' AND t.company_id IS NOT NULL THEN
      INSERT INTO company_invoices (company_id, period) VALUES (t.company_id, date_trunc('month', now() AT TIME ZONE 'Africa/Lome')::date)
      ON CONFLICT (company_id, period) DO NOTHING;
      SELECT id INTO v_inv FROM company_invoices WHERE company_id = t.company_id AND period = date_trunc('month', now() AT TIME ZONE 'Africa/Lome')::date;
      INSERT INTO company_charges (company_id, invoice_id, user_id, trip_id, amount, description)
      VALUES (t.company_id, v_inv, t.rider_id, t.id, t.price, v_label || ' · ' || left(t.pickup_address, 60) || COALESCE(' → ' || left(t.dropoff_address, 60), ''));
      UPDATE company_invoices SET amount = amount + t.price WHERE id = v_inv;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'company_billing', t.price, v_label || ' (facturé à l''entreprise)', t.id, 'completed');
      v_in := v_in + t.price;
    END IF;
    IF COALESCE(t.promo_discount, 0) > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'promo_credit', t.promo_discount, v_label || ' : réduction client offerte par MIYASHI', t.id, 'completed');
      v_in := v_in + t.promo_discount;
    END IF;
    IF v_comm > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'commission', -v_comm, 'Commission MIYASHI ' || t.code, t.id, 'completed');
    END IF;
    UPDATE wallets SET balance = balance + v_in - v_comm, total_earned = total_earned + GREATEST(v_in - v_comm, 0), updated_at = now() WHERE user_id = t.provider_id;
    v_net := v_in - v_comm;
  END IF;
  UPDATE mobility_trips SET commission = v_comm, amount_held = 0, updated_at = now() WHERE id = t.id;
  UPDATE mobility_vehicles SET trips = trips + 1 WHERE id = t.vehicle_id;
  PERFORM public._mobility_fleet_split(t, v_net);
  RETURN v_comm;
END $function$;

CREATE OR REPLACE FUNCTION public.accept_mobility(p_trip uuid, p_vehicle uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
  -- own vehicle, or the agency vehicle assigned to this driver
  SELECT * INTO v FROM mobility_vehicles mv WHERE mv.kind = t.kind AND mv.status = 'approved'
    AND (p_vehicle IS NULL OR mv.id = p_vehicle) AND public._may_drive(mv.id, auth.uid())
    AND NOT EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = mv.id AND d.status = 'active' AND d.driver_id <> auth.uid())
    ORDER BY mv.is_available DESC, mv.seen_at DESC NULLS LAST LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun véhicule validé de ce type sur votre compte'; END IF;
  IF EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = auth.uid() AND kind <> 'rental' AND status IN ('accepted','arrived','in_progress')) THEN
    RAISE EXCEPTION 'Terminez d''abord votre course en cours';
  END IF;
  IF t.payment_mode = 'cash' THEN RAISE EXCEPTION 'CASH_DISABLED: les courses se paient dans l''app'; END IF;
  v_pct := public.mobility_commission_pct(v.owner_id, t.kind);
  UPDATE mobility_trips SET status = 'accepted', provider_id = auth.uid(), vehicle_id = v.id, commission_pct = v_pct, accepted_at = now(),
    driver_id = auth.uid(), provider_lat = v.lat, provider_lng = v.lng, provider_seen_at = v.seen_at, updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'delivery', CASE WHEN t.kind = 'zem' THEN 'Votre zem arrive 🛵' ELSE 'Votre chauffeur arrive 🚕' END,
    public.first_name_of(auth.uid()) || ' · ' || v.make || COALESCE(' ' || v.model, '') || COALESCE(' ' || v.color, '') || ' · plaque ' || v.plate || '. Suivez-le en direct.',
    jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.set_mobility_presence(p_vehicle uuid, p_available boolean, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v mobility_vehicles;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('mobility_presence:' || auth.uid(), 240, 3600) THEN RETURN; END IF;
  SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND public._may_drive(id, auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  -- the owner cannot drive a vehicle he has handed to one of his drivers
  IF v.owner_id = auth.uid() AND EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = v.id AND d.status = 'active' AND d.driver_id <> auth.uid()) AND p_available THEN
    RAISE EXCEPTION 'Ce véhicule est confié à un de vos chauffeurs';
  END IF;
  IF p_available AND v.status <> 'approved' THEN RAISE EXCEPTION 'Votre véhicule doit d''abord être validé par MIYASHI'; END IF;
  IF p_available AND public.mobility_docs_state(v.id) = 'expired' THEN RAISE EXCEPTION 'Un document du véhicule est expiré : envoyez la nouvelle version pour repasser en ligne'; END IF;
  IF p_available AND v.kind <> 'rental' THEN
    -- one vehicle on the road per person: the caller's other vehicles go offline (never his drivers' ones)
    UPDATE mobility_vehicles mv SET is_available = false WHERE mv.id <> v.id AND mv.kind <> 'rental' AND mv.is_available
      AND ((mv.owner_id = auth.uid() AND NOT EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = mv.id AND d.status = 'active' AND d.driver_id <> auth.uid()))
        OR EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = mv.id AND d.status = 'active' AND d.driver_id = auth.uid()));
  END IF;
  UPDATE mobility_vehicles SET is_available = p_available, lat = COALESCE(p_lat, lat), lng = COALESCE(p_lng, lng),
    seen_at = CASE WHEN p_lat IS NOT NULL OR p_available THEN now() ELSE seen_at END WHERE id = v.id;
END $function$;

CREATE OR REPLACE FUNCTION public.mobility_open_requests()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'pickup_address', t.pickup_address,
      'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'hours', t.hours, 'passengers', t.passengers, 'note', t.note,
      'distance_km', t.distance_km, 'price', t.price, 'payment_mode', t.payment_mode, 'commission_pct', public.mobility_commission_pct(v.owner_id, t.kind),
      'rider_name', public.first_name_of(t.rider_id), 'vehicle_id', v.id,
      'rider_rating', (SELECT round(r.rating, 1) FROM mobility_riders r WHERE r.user_id = t.rider_id AND r.ratings_count > 0),
      'rider_ratings', COALESCE((SELECT r.ratings_count FROM mobility_riders r WHERE r.user_id = t.rider_id), 0),
      'km_to_pickup', round(public.km_between(v.lat, v.lng, t.pickup_lat, t.pickup_lng)::numeric, 1)) ORDER BY t.created_at DESC), '[]'::jsonb)
  FROM mobility_trips t
  JOIN LATERAL (SELECT * FROM mobility_vehicles mv WHERE public._may_drive(mv.id, auth.uid()) AND mv.kind = t.kind AND mv.status = 'approved' AND mv.is_available
    AND mv.seats >= t.passengers
    AND NOT EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.vehicle_id = mv.id AND d.status = 'active' AND d.driver_id <> auth.uid())
    ORDER BY mv.seen_at DESC NULLS LAST LIMIT 1) v ON true
  WHERE auth.uid() IS NOT NULL AND t.status = 'open' AND t.expires_at > now() AND t.rider_id <> auth.uid()
    AND (public.km_between(v.lat, v.lng, t.pickup_lat, t.pickup_lng) <= 15 OR v.lat IS NULL OR t.pickup_lat IS NULL)
  LIMIT 50
$function$;

-- The driving page also lists the agency vehicle assigned to the driver.
CREATE OR REPLACE FUNCTION public.my_mobility()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'vehicles', (SELECT COALESCE(jsonb_agg(x.j ORDER BY x.created_at), '[]'::jsonb) FROM (
        SELECT to_jsonb(v) - 'owner_id' || jsonb_build_object('assigned_from', NULL,
          'driver_name', (SELECT public.first_name_of(d.driver_id) FROM mobility_agency_drivers d WHERE d.vehicle_id = v.id AND d.status = 'active' AND d.driver_id <> auth.uid())) AS j, v.created_at
        FROM mobility_vehicles v WHERE v.owner_id = auth.uid()
        UNION ALL
        SELECT to_jsonb(v) - 'owner_id' - 'review_note' || jsonb_build_object('assigned_from', a.name), v.created_at
        FROM mobility_agency_drivers d JOIN mobility_vehicles v ON v.id = d.vehicle_id JOIN mobility_agencies a ON a.id = d.agency_id
        WHERE d.driver_id = auth.uid() AND d.status = 'active' AND v.owner_id <> auth.uid()) x),
    'jobs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'status', t.status,
        'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address, 'start_at', t.start_at, 'end_at', t.end_at, 'price', t.price,
        'payment_mode', t.payment_mode, 'with_driver', t.with_driver, 'scope', t.scope, 'deposit', t.deposit, 'rider_name', public.first_name_of(t.rider_id),
        'pickup_lat', t.pickup_lat, 'pickup_lng', t.pickup_lng, 'dropoff_lat', t.dropoff_lat, 'dropoff_lng', t.dropoff_lng) ORDER BY t.start_at), '[]'::jsonb)
      FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('requested','accepted','arrived','in_progress')),
    'earned_month', (SELECT COALESCE(sum(t.price - t.commission - CASE WHEN t.kind <> 'rental' THEN t.fleet_share ELSE 0 END), 0) FROM mobility_trips t
      WHERE t.provider_id = auth.uid() AND t.status IN ('completed','disputed') AND t.completed_at >= date_trunc('month', now())),
    'trips_month', (SELECT count(*) FROM mobility_trips t WHERE t.provider_id = auth.uid() AND t.status IN ('completed','disputed') AND t.completed_at >= date_trunc('month', now())),
    'fleet_pro_until', (SELECT fleet_pro_until FROM mobility_operators WHERE user_id = auth.uid()),
    'rates', jsonb_build_object('car', public.mobility_commission_pct(auth.uid(), 'car'), 'rental', public.mobility_commission_pct(auth.uid(), 'rental'),
      'fleet_pro_price', public.mobility_num('mobility_fleet_pro_price', 25000), 'fleet_pro_pct', public.mobility_num('mobility_fleet_pro_commission_pct', 4)));
END $function$;

-- 4. Agency ----------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_mobility_agency(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies; v_name text := btrim(COALESCE(p->>'name', '')); v_desc text; v_hits int; v_slug text; v_share numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('agency_save:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Nom de l''agence : 2 à 80 caractères'; END IF;
  IF char_length(btrim(COALESCE(p->>'city', ''))) < 2 THEN RAISE EXCEPTION 'Indiquez la ville de l''agence'; END IF;
  IF NOT (public._own_upload(p->>'logo_url') AND public._own_upload(p->>'cover_url')) THEN RAISE EXCEPTION 'Envoyez les images depuis l''application'; END IF;
  v_share := COALESCE(NULLIF(p->>'default_driver_share', '')::numeric, 30);
  IF v_share NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Part chauffeur : entre 0 et 100 %%'; END IF;
  -- no phone numbers, e-mails or links in public texts: everything happens in the app
  SELECT masked, hits INTO v_desc, v_hits FROM public.mask_contacts(left(btrim(COALESCE(p->>'description', '')), 1500));
  SELECT * INTO a FROM mobility_agencies WHERE owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    v_slug := trim(both '-' from regexp_replace(lower(translate(v_name, 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC')), '[^a-z0-9]+', '-', 'g'));
    IF v_slug = '' OR EXISTS (SELECT 1 FROM mobility_agencies WHERE slug = v_slug) THEN v_slug := left(v_slug || '-' || substr(md5(random()::text), 1, 5), 70); END IF;
    INSERT INTO mobility_agencies (owner_id, name, slug, logo_url, cover_url, city, country, address, description, opening_hours, license_number, default_driver_share)
    VALUES (auth.uid(), v_name, v_slug, NULLIF(p->>'logo_url', ''), NULLIF(p->>'cover_url', ''), btrim(p->>'city'), COALESCE(NULLIF(p->>'country', ''), 'TG'),
      left(NULLIF(btrim(p->>'address'), ''), 200), NULLIF(v_desc, ''), left(NULLIF(btrim(p->>'opening_hours'), ''), 120), left(NULLIF(btrim(p->>'license_number'), ''), 60), v_share)
    RETURNING * INTO a;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'system', 'Nouvelle agence de location', v_name || ' (' || btrim(p->>'city') || ') attend sa vérification.', jsonb_build_object('link', '/admin?tab=transport')
    FROM user_roles ur WHERE ur.role = 'admin';
  ELSE
    UPDATE mobility_agencies SET name = v_name, logo_url = NULLIF(p->>'logo_url', ''), cover_url = NULLIF(p->>'cover_url', ''), city = btrim(p->>'city'),
      country = COALESCE(NULLIF(p->>'country', ''), country), address = left(NULLIF(btrim(p->>'address'), ''), 200), description = NULLIF(v_desc, ''),
      opening_hours = left(NULLIF(btrim(p->>'opening_hours'), ''), 120), license_number = left(NULLIF(btrim(p->>'license_number'), ''), 60),
      default_driver_share = v_share,
      -- a renamed agency or a new licence number is checked again
      status = CASE WHEN a.status = 'approved' AND (a.name IS DISTINCT FROM v_name OR a.license_number IS DISTINCT FROM left(NULLIF(btrim(p->>'license_number'), ''), 60)) THEN 'pending' ELSE a.status END,
      updated_at = now()
    WHERE id = a.id RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('success', true, 'id', a.id, 'slug', a.slug, 'status', a.status, 'masked', COALESCE(v_hits, 0) > 0);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_review_agency(p_agency uuid, p_status text, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies;
BEGIN
  IF NOT public.is_staff('transport') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_status NOT IN ('approved','rejected','suspended','pending') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE mobility_agencies SET status = p_status, review_note = left(p_note, 500), updated_at = now() WHERE id = p_agency RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agence introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.owner_id, 'system',
    CASE p_status WHEN 'approved' THEN 'Agence validée ✅' WHEN 'rejected' THEN 'Agence refusée' WHEN 'suspended' THEN 'Agence suspendue' ELSE 'Agence en vérification' END,
    a.name || COALESCE(' : ' || left(p_note, 200), ''), jsonb_build_object('link', '/transport/entreprise'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_mobility_agencies()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_staff('transport') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'slug', a.slug, 'city', a.city, 'country', a.country,
      'license_number', a.license_number, 'status', a.status, 'review_note', a.review_note, 'created_at', a.created_at,
      'owner_name', public.first_name_of(a.owner_id),
      'vehicles', (SELECT count(*) FROM mobility_vehicles v WHERE v.owner_id = a.owner_id),
      'drivers', (SELECT count(*) FROM mobility_agency_drivers d WHERE d.agency_id = a.id AND d.status = 'active'))
    ORDER BY (a.status = 'pending') DESC, a.created_at DESC), '[]'::jsonb) FROM mobility_agencies a);
END $function$;

CREATE OR REPLACE FUNCTION public.agency_create_invite()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies; v_code text;
BEGIN
  SELECT * INTO a FROM mobility_agencies WHERE owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Créez d''abord votre agence'; END IF;
  IF a.status <> 'approved' THEN RAISE EXCEPTION 'Votre agence doit être validée par MIYASHI avant d''inviter des chauffeurs'; END IF;
  IF NOT public.hit_rate_limit('agency_invite:' || auth.uid(), 30, 86400) THEN RAISE EXCEPTION 'Trop d''invitations aujourd''hui'; END IF;
  v_code := upper(substr(translate(md5(random()::text || clock_timestamp()::text || auth.uid()::text), '01', ''), 1, 8));
  INSERT INTO mobility_agency_invites (code, agency_id, created_by) VALUES (v_code, a.id, auth.uid());
  RETURN jsonb_build_object('code', v_code, 'expires_at', now() + interval '7 days');
END $function$;

CREATE OR REPLACE FUNCTION public.join_agency(p_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i mobility_agency_invites; a mobility_agencies;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('agency_join:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO i FROM mobility_agency_invites WHERE code = upper(btrim(COALESCE(p_code, ''))) FOR UPDATE;
  IF NOT FOUND OR i.used_at IS NOT NULL OR i.expires_at < now() THEN RAISE EXCEPTION 'Code d''invitation invalide ou expiré'; END IF;
  SELECT * INTO a FROM mobility_agencies WHERE id = i.agency_id;
  IF a.status <> 'approved' THEN RAISE EXCEPTION 'Cette agence n''est pas active'; END IF;
  IF a.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous êtes déjà le responsable de cette agence'; END IF;
  IF EXISTS (SELECT 1 FROM mobility_agency_drivers WHERE driver_id = auth.uid() AND status = 'active') THEN
    RAISE EXCEPTION 'Vous conduisez déjà pour une agence : quittez-la d''abord';
  END IF;
  INSERT INTO mobility_agency_drivers (agency_id, driver_id, share_pct, status, joined_at, removed_at, vehicle_id)
  VALUES (a.id, auth.uid(), a.default_driver_share, 'active', now(), NULL, NULL)
  ON CONFLICT (agency_id, driver_id) DO UPDATE SET status = 'active', joined_at = now(), removed_at = NULL, vehicle_id = NULL, share_pct = EXCLUDED.share_pct;
  UPDATE mobility_agency_invites SET used_by = auth.uid(), used_at = now() WHERE code = i.code;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.owner_id, 'system', 'Nouveau chauffeur 👋',
    public.first_name_of(auth.uid()) || ' a rejoint ' || a.name || '. Confiez-lui un véhicule depuis votre espace.', jsonb_build_object('link', '/transport/entreprise'));
  RETURN jsonb_build_object('success', true, 'agency', a.name, 'share_pct', a.default_driver_share);
END $function$;

CREATE OR REPLACE FUNCTION public.agency_update_driver(p_driver uuid, p_vehicle uuid, p_share numeric)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies; d mobility_agency_drivers; v mobility_vehicles;
BEGIN
  SELECT * INTO a FROM mobility_agencies WHERE owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Agence introuvable'; END IF;
  SELECT * INTO d FROM mobility_agency_drivers WHERE agency_id = a.id AND driver_id = p_driver AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chauffeur introuvable dans votre agence'; END IF;
  IF p_share IS NULL OR p_share NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Part chauffeur : entre 0 et 100 %%'; END IF;
  IF p_vehicle IS NOT NULL THEN
    SELECT * INTO v FROM mobility_vehicles WHERE id = p_vehicle AND owner_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule introuvable dans votre flotte'; END IF;
    IF v.kind = 'rental' AND NOT v.with_driver THEN RAISE EXCEPTION 'Ce véhicule se loue sans chauffeur'; END IF;
    IF EXISTS (SELECT 1 FROM mobility_agency_drivers x WHERE x.vehicle_id = p_vehicle AND x.status = 'active' AND x.driver_id <> p_driver) THEN
      RAISE EXCEPTION 'Ce véhicule est déjà confié à un autre chauffeur';
    END IF;
  END IF;
  IF d.vehicle_id IS DISTINCT FROM p_vehicle AND EXISTS (SELECT 1 FROM mobility_trips t WHERE t.provider_id = p_driver AND t.vehicle_id = d.vehicle_id
       AND t.status IN ('accepted','arrived','in_progress')) THEN
    RAISE EXCEPTION 'Le chauffeur a une course en cours avec ce véhicule';
  END IF;
  IF d.vehicle_id IS NOT NULL AND d.vehicle_id IS DISTINCT FROM p_vehicle THEN UPDATE mobility_vehicles SET is_available = false WHERE id = d.vehicle_id AND kind <> 'rental'; END IF;
  UPDATE mobility_agency_drivers SET vehicle_id = p_vehicle, share_pct = p_share WHERE agency_id = a.id AND driver_id = p_driver;
  IF p_vehicle IS NOT NULL AND d.vehicle_id IS DISTINCT FROM p_vehicle THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_driver, 'system', 'Véhicule confié 🚗',
      a.name || ' vous confie ' || v.make || COALESCE(' ' || v.model, '') || '. Passez en ligne depuis votre espace chauffeur.', jsonb_build_object('link', '/transport/chauffeur'));
  END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.agency_remove_driver(p_driver uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies; d mobility_agency_drivers; v_self boolean := (p_driver IS NULL);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF v_self THEN
    -- the driver leaves his agency
    SELECT * INTO d FROM mobility_agency_drivers WHERE driver_id = auth.uid() AND status = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vous ne conduisez pour aucune agence'; END IF;
    SELECT * INTO a FROM mobility_agencies WHERE id = d.agency_id;
  ELSE
    SELECT * INTO a FROM mobility_agencies WHERE owner_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'Agence introuvable'; END IF;
    SELECT * INTO d FROM mobility_agency_drivers WHERE agency_id = a.id AND driver_id = p_driver AND status = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chauffeur introuvable dans votre agence'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM mobility_trips t WHERE t.provider_id = d.driver_id AND t.vehicle_id IN (SELECT id FROM mobility_vehicles WHERE owner_id = a.owner_id)
       AND t.status IN ('accepted','arrived','in_progress'))
     OR EXISTS (SELECT 1 FROM mobility_trips t WHERE t.driver_id = d.driver_id AND t.provider_id = a.owner_id AND t.status IN ('requested','accepted','in_progress')) THEN
    RAISE EXCEPTION 'Une course ou une location est en cours : terminez-la d''abord';
  END IF;
  IF d.vehicle_id IS NOT NULL THEN UPDATE mobility_vehicles SET is_available = false WHERE id = d.vehicle_id AND kind <> 'rental'; END IF;
  UPDATE mobility_agency_drivers SET status = 'removed', removed_at = now(), vehicle_id = NULL WHERE agency_id = a.id AND driver_id = d.driver_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (CASE WHEN v_self THEN a.owner_id ELSE d.driver_id END, 'system',
    CASE WHEN v_self THEN 'Un chauffeur a quitté l''agence' ELSE 'Fin de collaboration' END,
    CASE WHEN v_self THEN public.first_name_of(d.driver_id) || ' ne conduit plus pour ' || a.name || '.' ELSE a.name || ' a mis fin à votre collaboration.' END,
    jsonb_build_object('link', CASE WHEN v_self THEN '/transport/entreprise' ELSE '/transport/chauffeur' END));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.assign_rental_driver(p_trip uuid, p_driver uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t mobility_trips; a mobility_agencies;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR t.kind <> 'rental' THEN RAISE EXCEPTION 'Location introuvable'; END IF;
  IF NOT t.with_driver THEN RAISE EXCEPTION 'Cette location est sans chauffeur'; END IF;
  IF t.status NOT IN ('requested','accepted','in_progress') THEN RAISE EXCEPTION 'Location terminée'; END IF;
  SELECT * INTO a FROM mobility_agencies WHERE owner_id = auth.uid();
  IF p_driver IS NOT NULL AND p_driver <> auth.uid() AND NOT EXISTS (SELECT 1 FROM mobility_agency_drivers d WHERE d.agency_id = a.id AND d.driver_id = p_driver AND d.status = 'active') THEN
    RAISE EXCEPTION 'Ce chauffeur ne fait pas partie de votre agence';
  END IF;
  -- the same driver cannot be on two rentals at the same time
  IF p_driver IS NOT NULL AND EXISTS (SELECT 1 FROM mobility_trips x WHERE x.driver_id = p_driver AND x.id <> t.id AND x.kind = 'rental'
       AND x.status IN ('requested','accepted','in_progress') AND tstzrange(x.start_at, COALESCE(x.end_at, x.start_at + interval '1 day')) && tstzrange(t.start_at, COALESCE(t.end_at, t.start_at + interval '1 day'))) THEN
    RAISE EXCEPTION 'Ce chauffeur a déjà une location sur ces dates';
  END IF;
  UPDATE mobility_trips SET driver_id = p_driver, updated_at = now() WHERE id = t.id;
  IF p_driver IS NOT NULL AND p_driver <> auth.uid() THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_driver, 'system', 'Nouvelle mission de location',
      'Location ' || t.code || ' le ' || to_char(t.start_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || ' · ' || left(t.pickup_address, 80), jsonb_build_object('link', '/transport/chauffeur'));
  END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

-- 5. Maintenance -----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_mobility_maintenance(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_note text; v_hits int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mobility_vehicles WHERE id = (p->>'vehicle_id')::uuid AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Véhicule introuvable'; END IF;
  IF NOT public.hit_rate_limit('maintenance:' || auth.uid(), 120, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(btrim(COALESCE(p->>'note', '')), 500));
  IF NULLIF(p->>'id', '') IS NULL THEN
    INSERT INTO mobility_maintenance (vehicle_id, owner_id, kind, done_on, km, cost, note, next_due_on, next_due_km)
    VALUES ((p->>'vehicle_id')::uuid, auth.uid(), p->>'kind', COALESCE(NULLIF(p->>'done_on', '')::date, current_date), NULLIF(p->>'km', '')::int,
      COALESCE(NULLIF(p->>'cost', '')::numeric, 0), NULLIF(v_note, ''), NULLIF(p->>'next_due_on', '')::date, NULLIF(p->>'next_due_km', '')::int)
    RETURNING id INTO v_id;
  ELSE
    UPDATE mobility_maintenance SET kind = p->>'kind', done_on = COALESCE(NULLIF(p->>'done_on', '')::date, done_on), km = NULLIF(p->>'km', '')::int,
      cost = COALESCE(NULLIF(p->>'cost', '')::numeric, 0), note = NULLIF(v_note, ''), next_due_on = NULLIF(p->>'next_due_on', '')::date,
      next_due_km = NULLIF(p->>'next_due_km', '')::int, reminded_at = NULL
    WHERE id = (p->>'id')::uuid AND owner_id = auth.uid() RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Entretien introuvable'; END IF;
  END IF;
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $function$;

CREATE OR REPLACE FUNCTION public.delete_mobility_maintenance(p_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM mobility_maintenance WHERE id = p_id AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Entretien introuvable'; END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

-- Daily: remind owners of a maintenance due within 7 days (once per entry).
CREATE OR REPLACE FUNCTION public.remind_mobility_maintenance()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE n int;
BEGIN
  WITH due AS (
    UPDATE mobility_maintenance m SET reminded_at = now() FROM mobility_vehicles v
    WHERE v.id = m.vehicle_id AND m.next_due_on IS NOT NULL AND m.next_due_on <= current_date + 7 AND m.reminded_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM mobility_maintenance x WHERE x.vehicle_id = m.vehicle_id AND x.kind = m.kind AND x.done_on > m.done_on)
    RETURNING m.owner_id, m.kind, m.next_due_on, v.make, v.model)
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT owner_id, 'system', 'Entretien à prévoir 🔧', initcap(kind) || ' · ' || make || COALESCE(' ' || model, '') || ' avant le ' || to_char(next_due_on, 'DD/MM'),
    jsonb_build_object('link', '/transport/entreprise')
  FROM due;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;

-- 6. Check-in / check-out reports for rentals -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_mobility_inspection(p_trip uuid, p_phase text, p_km integer, p_fuel integer, p_photos text[], p_damages text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t mobility_trips; v_dmg text; v_hits int; u text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND OR t.kind <> 'rental' OR NOT (auth.uid() = t.provider_id OR auth.uid() IS NOT DISTINCT FROM t.driver_id) OR t.provider_id IS NULL THEN
    RAISE EXCEPTION 'Location introuvable';
  END IF;
  IF p_phase NOT IN ('pickup','return') THEN RAISE EXCEPTION 'Étape inconnue'; END IF;
  IF p_phase = 'pickup' AND t.status NOT IN ('accepted','in_progress') THEN RAISE EXCEPTION 'L''état des lieux de départ se fait à la remise du véhicule'; END IF;
  IF p_phase = 'return' AND t.status <> 'in_progress' THEN RAISE EXCEPTION 'L''état des lieux de retour se fait pendant la location'; END IF;
  IF p_fuel IS NOT NULL AND p_fuel NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Carburant : entre 0 et 100 %%'; END IF;
  IF p_km IS NOT NULL AND p_km < 0 THEN RAISE EXCEPTION 'Kilométrage invalide'; END IF;
  IF COALESCE(array_length(p_photos, 1), 0) > 8 THEN RAISE EXCEPTION '8 photos au maximum'; END IF;
  FOREACH u IN ARRAY COALESCE(p_photos, '{}') LOOP
    IF NOT public._own_upload(u) THEN RAISE EXCEPTION 'Envoyez les photos depuis l''application'; END IF;
  END LOOP;
  IF p_phase = 'return' AND p_km IS NOT NULL AND p_km < COALESCE((SELECT km FROM mobility_inspections WHERE trip_id = t.id AND phase = 'pickup'), 0) THEN
    RAISE EXCEPTION 'Le kilométrage de retour est inférieur à celui du départ';
  END IF;
  IF EXISTS (SELECT 1 FROM mobility_inspections WHERE trip_id = t.id AND phase = p_phase AND rider_ok IS NOT NULL) THEN
    RAISE EXCEPTION 'Le client a déjà signé cet état des lieux';
  END IF;
  SELECT masked, hits INTO v_dmg, v_hits FROM public.mask_contacts(left(btrim(COALESCE(p_damages, '')), 800));
  INSERT INTO mobility_inspections (trip_id, phase, made_by, km, fuel_pct, photos, damages)
  VALUES (t.id, p_phase, auth.uid(), p_km, p_fuel, COALESCE(p_photos, '{}'), NULLIF(v_dmg, ''))
  ON CONFLICT (trip_id, phase) DO UPDATE SET made_by = EXCLUDED.made_by, km = EXCLUDED.km, fuel_pct = EXCLUDED.fuel_pct, photos = EXCLUDED.photos,
    damages = EXCLUDED.damages, updated_at = now();
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', 'État des lieux à signer',
    'Location ' || t.code || ' : vérifiez l''état des lieux ' || CASE WHEN p_phase = 'pickup' THEN 'de départ' ELSE 'de retour' END || ' et signez-le dans l''app.',
    jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets?trajet=' || t.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.sign_mobility_inspection(p_trip uuid, p_phase text, p_ok boolean, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t mobility_trips; v_note text; v_hits int;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND rider_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Location introuvable'; END IF;
  IF p_ok IS NULL THEN RAISE EXCEPTION 'Répondez oui ou non'; END IF;
  IF NOT p_ok AND char_length(btrim(COALESCE(p_note, ''))) < 5 THEN RAISE EXCEPTION 'Expliquez ce qui ne correspond pas'; END IF;
  SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(btrim(COALESCE(p_note, '')), 500));
  UPDATE mobility_inspections SET rider_ok = p_ok, rider_note = NULLIF(v_note, ''), rider_at = now(), updated_at = now()
  WHERE trip_id = t.id AND phase = p_phase AND rider_ok IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun état des lieux à signer'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.provider_id, 'order',
    CASE WHEN p_ok THEN 'État des lieux signé ✅' ELSE 'État des lieux contesté' END,
    'Location ' || t.code || CASE WHEN p_ok THEN ' : le client confirme.' ELSE ' : ' || left(v_note, 160) END, jsonb_build_object('trip_id', t.id, 'link', '/transport/conduire'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.mobility_trip_inspections(p_trip uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t mobility_trips;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip;
  IF NOT FOUND OR NOT (auth.uid() IN (t.rider_id, t.provider_id) OR auth.uid() IS NOT DISTINCT FROM t.driver_id OR public.is_admin()) THEN
    RAISE EXCEPTION 'Location introuvable';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('phase', i.phase, 'km', i.km, 'fuel_pct', i.fuel_pct, 'photos', i.photos, 'damages', i.damages,
    'rider_ok', i.rider_ok, 'rider_note', i.rider_note, 'rider_at', i.rider_at, 'updated_at', i.updated_at) ORDER BY i.phase DESC), '[]'::jsonb)
    FROM mobility_inspections i WHERE i.trip_id = t.id);
END $function$;

-- 7. Favourite places ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_mobility_place(p_label text, p_address text, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF char_length(btrim(COALESCE(p_label, ''))) NOT BETWEEN 1 AND 40 OR char_length(btrim(COALESCE(p_address, ''))) NOT BETWEEN 2 AND 200 THEN
    RAISE EXCEPTION 'Nom (40 caractères max) et adresse requis';
  END IF;
  IF (SELECT count(*) FROM mobility_places WHERE user_id = auth.uid() AND label <> btrim(p_label)) >= 10 THEN RAISE EXCEPTION '10 adresses favorites au maximum'; END IF;
  INSERT INTO mobility_places (user_id, label, address, lat, lng) VALUES (auth.uid(), btrim(p_label), btrim(p_address), p_lat, p_lng)
  ON CONFLICT (user_id, label) DO UPDATE SET address = EXCLUDED.address, lat = EXCLUDED.lat, lng = EXCLUDED.lng
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $function$;

CREATE OR REPLACE FUNCTION public.delete_mobility_place(p_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM mobility_places WHERE id = p_id AND user_id = auth.uid();
  RETURN jsonb_build_object('success', FOUND);
END $function$;

-- 8. The three spaces ------------------------------------------------------------------------------------
-- Driver: earnings, activity, vehicle, agency, missions, busy areas.
CREATE OR REPLACE FUNCTION public.mobility_driver_space()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); d mobility_agency_drivers; a mobility_agencies; v_tz text := 'Africa/Lome';
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO d FROM mobility_agency_drivers WHERE driver_id = me AND status = 'active';
  IF FOUND THEN SELECT * INTO a FROM mobility_agencies WHERE id = d.agency_id; END IF;
  RETURN jsonb_build_object(
    'earnings', (SELECT jsonb_build_object(
        'today', COALESCE(sum(amount) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz), 0),
        'week', COALESCE(sum(amount) FILTER (WHERE created_at >= date_trunc('week', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz), 0),
        'month', COALESCE(sum(amount) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz), 0))
      FROM wallet_transactions w WHERE w.user_id = me AND w.status = 'completed'
        AND w.reference_id IN (SELECT id FROM mobility_trips WHERE provider_id = me OR driver_id = me)
        AND w.type IN ('escrow_release','company_billing','promo_credit','commission','fleet_share')),
    'by_day', (SELECT COALESCE(jsonb_agg(jsonb_build_object('day', g.day::date, 'amount', COALESCE(x.amount, 0)) ORDER BY g.day), '[]'::jsonb)
      FROM generate_series((now() AT TIME ZONE v_tz)::date - 13, (now() AT TIME ZONE v_tz)::date, interval '1 day') g(day)
      LEFT JOIN (SELECT (w.created_at AT TIME ZONE v_tz)::date AS day, sum(w.amount) AS amount FROM wallet_transactions w
        WHERE w.user_id = me AND w.status = 'completed' AND w.created_at >= now() - interval '15 days'
          AND w.type IN ('escrow_release','company_billing','promo_credit','commission','fleet_share')
          AND w.reference_id IN (SELECT id FROM mobility_trips WHERE provider_id = me OR driver_id = me)
        GROUP BY 1) x ON x.day = g.day::date),
    'stats', (SELECT jsonb_build_object(
        'trips_total', count(*) FILTER (WHERE status IN ('completed','disputed')),
        'trips_month', count(*) FILTER (WHERE status IN ('completed','disputed') AND completed_at >= date_trunc('month', now())),
        'cancelled_by_me', count(*) FILTER (WHERE status = 'cancelled' AND cancelled_by = me AND created_at >= now() - interval '30 days'),
        'accepted_30d', count(*) FILTER (WHERE accepted_at >= now() - interval '30 days'),
        'rating', round(avg(rating) FILTER (WHERE rating IS NOT NULL), 2), 'ratings', count(rating),
        'km_month', round(COALESCE(sum(distance_km) FILTER (WHERE status = 'completed' AND completed_at >= date_trunc('month', now())), 0)::numeric, 1))
      FROM mobility_trips WHERE provider_id = me AND kind <> 'rental'),
    'reviews', (SELECT COALESCE(jsonb_agg(jsonb_build_object('rating', r.rating, 'review', r.review, 'at', r.completed_at)), '[]'::jsonb) FROM
      (SELECT rating, review, completed_at FROM mobility_trips WHERE provider_id = me AND rating IS NOT NULL ORDER BY completed_at DESC LIMIT 5) r),
    'online', EXISTS (SELECT 1 FROM mobility_vehicles v WHERE public._may_drive(v.id, me) AND v.is_available AND v.kind <> 'rental'),
    'vehicles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'name', concat_ws(' ', v.make, v.model, v.color), 'plate', v.plate,
        'status', v.status, 'is_available', v.is_available, 'docs', public.mobility_docs_state(v.id), 'from_agency', v.owner_id <> me)), '[]'::jsonb)
      FROM mobility_vehicles v WHERE public._may_drive(v.id, me)),
    'active_trip', (SELECT t.id FROM mobility_trips t WHERE t.provider_id = me AND t.kind <> 'rental' AND t.status IN ('accepted','arrived','in_progress') LIMIT 1),
    'open_requests', (SELECT jsonb_array_length(public.mobility_open_requests())),
    'missions', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'status', t.status, 'start_at', t.start_at, 'end_at', t.end_at,
        'pickup_address', t.pickup_address, 'dropoff_address', t.dropoff_address, 'rider_name', public.first_name_of(t.rider_id),
        'vehicle', (SELECT concat_ws(' ', v.make, v.model) FROM mobility_vehicles v WHERE v.id = t.vehicle_id)) ORDER BY t.start_at), '[]'::jsonb)
      FROM mobility_trips t WHERE t.driver_id = me AND t.provider_id <> me AND t.status IN ('requested','accepted','in_progress')),
    'hot_areas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('area', h.area, 'requests', h.n) ORDER BY h.n DESC), '[]'::jsonb) FROM (
        SELECT split_part(pickup_address, ',', 1) AS area, count(*) AS n FROM mobility_trips
        WHERE kind <> 'rental' AND created_at >= now() - interval '24 hours' GROUP BY 1 HAVING count(*) >= 2 ORDER BY 2 DESC LIMIT 5) h),
    'agency', CASE WHEN a.id IS NULL THEN NULL ELSE jsonb_build_object('name', a.name, 'slug', a.slug, 'city', a.city, 'share_pct', d.share_pct,
      'vehicle', (SELECT concat_ws(' ', v.make, v.model, v.plate) FROM mobility_vehicles v WHERE v.id = d.vehicle_id), 'joined_at', d.joined_at) END,
    'balance', (SELECT balance FROM wallets WHERE user_id = me));
END $function$;

-- Individual: trips, spending, favourite places, deposits held, the vehicle he rents out (if any).
CREATE OR REPLACE FUNCTION public.mobility_rider_space()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'upcoming', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'service', t.service, 'status', t.status,
        'with_driver', t.with_driver, 'scope', t.scope, 'start_at', t.start_at, 'end_at', t.end_at, 'pickup_address', t.pickup_address,
        'dropoff_address', t.dropoff_address, 'price', t.price, 'deposit_held', t.deposit_held,
        'to_sign', EXISTS (SELECT 1 FROM mobility_inspections i WHERE i.trip_id = t.id AND i.rider_ok IS NULL)) ORDER BY t.start_at), '[]'::jsonb)
      FROM mobility_trips t WHERE t.rider_id = me AND t.status IN ('open','requested','accepted','arrived','in_progress','disputed')),
    'spent', (SELECT jsonb_build_object(
        'month', COALESCE(sum(price - COALESCE(promo_discount, 0)) FILTER (WHERE completed_at >= date_trunc('month', now())), 0),
        'year', COALESCE(sum(price - COALESCE(promo_discount, 0)) FILTER (WHERE completed_at >= date_trunc('year', now())), 0),
        'saved_promo', COALESCE(sum(promo_discount) FILTER (WHERE completed_at >= date_trunc('year', now())), 0),
        'trips', count(*), 'zem', count(*) FILTER (WHERE kind = 'zem'), 'car', count(*) FILTER (WHERE kind = 'car'), 'rental', count(*) FILTER (WHERE kind = 'rental'))
      FROM mobility_trips WHERE rider_id = me AND status IN ('completed','disputed')),
    'deposits_held', (SELECT COALESCE(sum(deposit_held), 0) FROM mobility_trips WHERE rider_id = me AND deposit_held > 0),
    'places', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'label', p.label, 'address', p.address, 'lat', p.lat, 'lng', p.lng) ORDER BY p.label), '[]'::jsonb)
      FROM mobility_places p WHERE p.user_id = me),
    'favourite_routes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', r.kind, 'pickup', r.pickup_address, 'dropoff', r.dropoff_address, 'times', r.n) ORDER BY r.n DESC), '[]'::jsonb)
      FROM (SELECT kind, pickup_address, dropoff_address, count(*) AS n FROM mobility_trips WHERE rider_id = me AND kind <> 'rental' AND dropoff_address IS NOT NULL
        AND status = 'completed' GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 4) r),
    'to_rate', (SELECT count(*) FROM mobility_trips WHERE rider_id = me AND status = 'completed' AND rating IS NULL AND completed_at >= now() - interval '14 days'),
    'rider', (SELECT jsonb_build_object('rating', round(rating, 1), 'count', ratings_count, 'suspended_until', suspended_until) FROM mobility_riders WHERE user_id = me),
    'company', (SELECT jsonb_build_object('name', c.name, 'role', m.role, 'monthly_cap', m.monthly_cap) FROM company_members m JOIN companies c ON c.id = m.company_id
      WHERE m.user_id = me AND m.active LIMIT 1),
    'owned', (SELECT jsonb_build_object('vehicles', count(*), 'approved', count(*) FILTER (WHERE v.status = 'approved'),
        'earned_month', (SELECT COALESCE(sum(t.price - t.commission), 0) FROM mobility_trips t WHERE t.provider_id = me AND t.kind = 'rental'
          AND t.status IN ('completed','disputed') AND t.completed_at >= date_trunc('month', now())),
        'requests', (SELECT count(*) FROM mobility_trips t WHERE t.provider_id = me AND t.status = 'requested'))
      FROM mobility_vehicles v WHERE v.owner_id = me),
    'balance', (SELECT balance FROM wallets WHERE user_id = me));
END $function$;

-- Rental company / fleet owner: agency, vehicles with revenue and occupancy, drivers, bookings, maintenance.
CREATE OR REPLACE FUNCTION public.mobility_fleet_space()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); a mobility_agencies;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO a FROM mobility_agencies WHERE owner_id = me;
  RETURN jsonb_build_object(
    'agency', CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) - 'owner_id' END,
    'vehicles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'name', concat_ws(' ', v.make, v.model, v.color), 'plate', v.plate,
        'photo_url', v.photo_url, 'status', v.status, 'is_available', v.is_available, 'with_driver', v.with_driver, 'self_drive', v.self_drive,
        'price_per_day', v.price_per_day, 'price_per_day_driver', v.price_per_day_driver, 'price_per_hour', v.price_per_hour, 'deposit', v.deposit,
        'rating', v.rating, 'ratings_count', v.ratings_count, 'trips', v.trips, 'docs', public.mobility_docs_state(v.id),
        'driver', (SELECT jsonb_build_object('id', d.driver_id, 'name', public.first_name_of(d.driver_id)) FROM mobility_agency_drivers d WHERE d.vehicle_id = v.id AND d.status = 'active'),
        'revenue_month', (SELECT COALESCE(sum(t.price - t.commission), 0) FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('completed','disputed')
          AND t.completed_at >= date_trunc('month', now())),
        'booked_days_30', (SELECT COALESCE(sum(GREATEST(1, ceil(extract(epoch FROM (LEAST(COALESCE(t.end_at, t.start_at + interval '1 day'), now() + interval '30 days')
              - GREATEST(t.start_at, now()))) / 86400))), 0)
          FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.kind = 'rental' AND t.status IN ('accepted','in_progress')
            AND COALESCE(t.end_at, t.start_at + interval '1 day') > now() AND t.start_at < now() + interval '30 days'),
        'maintenance_cost_year', (SELECT COALESCE(sum(m.cost), 0) FROM mobility_maintenance m WHERE m.vehicle_id = v.id AND m.done_on >= date_trunc('year', now())::date))
        ORDER BY v.created_at), '[]'::jsonb) FROM mobility_vehicles v WHERE v.owner_id = me),
    'drivers', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.driver_id, 'name', public.first_name_of(d.driver_id), 'share_pct', d.share_pct,
        'vehicle_id', d.vehicle_id, 'joined_at', d.joined_at,
        'trips_month', (SELECT count(*) FROM mobility_trips t WHERE (t.provider_id = d.driver_id OR t.driver_id = d.driver_id)
          AND t.vehicle_id IN (SELECT id FROM mobility_vehicles WHERE owner_id = me) AND t.status IN ('completed','disputed') AND t.completed_at >= date_trunc('month', now())),
        'rating', (SELECT round(avg(t.rating), 1) FROM mobility_trips t WHERE t.provider_id = d.driver_id AND t.rating IS NOT NULL
          AND t.vehicle_id IN (SELECT id FROM mobility_vehicles WHERE owner_id = me)),
        'online', EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.id = d.vehicle_id AND v.is_available)) ORDER BY d.joined_at), '[]'::jsonb)
      FROM mobility_agency_drivers d WHERE d.agency_id = a.id AND d.status = 'active'),
    'invites', (SELECT COALESCE(jsonb_agg(jsonb_build_object('code', i.code, 'expires_at', i.expires_at) ORDER BY i.created_at DESC), '[]'::jsonb)
      FROM mobility_agency_invites i WHERE i.agency_id = a.id AND i.used_at IS NULL AND i.expires_at > now()),
    'bookings', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'kind', t.kind, 'status', t.status, 'start_at', t.start_at, 'end_at', t.end_at,
        'with_driver', t.with_driver, 'scope', t.scope, 'price', t.price, 'deposit', t.deposit, 'rider_name', public.first_name_of(t.rider_id),
        'vehicle_id', t.vehicle_id, 'driver_id', t.driver_id, 'driver_name', CASE WHEN t.driver_id IS NULL THEN NULL ELSE public.first_name_of(t.driver_id) END,
        'pickup_done', EXISTS (SELECT 1 FROM mobility_inspections i WHERE i.trip_id = t.id AND i.phase = 'pickup'),
        'return_done', EXISTS (SELECT 1 FROM mobility_inspections i WHERE i.trip_id = t.id AND i.phase = 'return')) ORDER BY t.start_at), '[]'::jsonb)
      FROM mobility_trips t WHERE t.provider_id = me AND t.kind = 'rental' AND t.status IN ('requested','accepted','in_progress','disputed')),
    'revenue_months', (SELECT COALESCE(jsonb_agg(jsonb_build_object('month', to_char(g.m, 'YYYY-MM'), 'revenue', COALESCE(x.revenue, 0), 'trips', COALESCE(x.trips, 0),
        'maintenance', COALESCE(mt.cost, 0)) ORDER BY g.m), '[]'::jsonb)
      FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') g(m)
      LEFT JOIN (SELECT date_trunc('month', t.completed_at) AS m, sum(t.price - t.commission) AS revenue, count(*) AS trips FROM mobility_trips t
        WHERE t.vehicle_id IN (SELECT id FROM mobility_vehicles WHERE owner_id = me) AND t.status IN ('completed','disputed') AND t.completed_at >= now() - interval '6 months'
        GROUP BY 1) x ON x.m = g.m
      LEFT JOIN (SELECT date_trunc('month', done_on::timestamptz) AS m, sum(cost) AS cost FROM mobility_maintenance WHERE owner_id = me GROUP BY 1) mt ON mt.m = g.m),
    'maintenance', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'vehicle_id', m.vehicle_id, 'kind', m.kind, 'done_on', m.done_on, 'km', m.km, 'cost', m.cost,
        'note', m.note, 'next_due_on', m.next_due_on, 'next_due_km', m.next_due_km) ORDER BY m.done_on DESC), '[]'::jsonb)
      FROM (SELECT * FROM mobility_maintenance WHERE owner_id = me ORDER BY done_on DESC LIMIT 100) m),
    'due_soon', (SELECT COALESCE(jsonb_agg(jsonb_build_object('vehicle_id', m.vehicle_id, 'kind', m.kind, 'next_due_on', m.next_due_on)), '[]'::jsonb)
      FROM mobility_maintenance m WHERE m.owner_id = me AND m.next_due_on IS NOT NULL AND m.next_due_on <= current_date + 14
        AND NOT EXISTS (SELECT 1 FROM mobility_maintenance x WHERE x.vehicle_id = m.vehicle_id AND x.kind = m.kind AND x.done_on > m.done_on)),
    'fleet_pro_until', (SELECT fleet_pro_until FROM mobility_operators WHERE user_id = me),
    'balance', (SELECT balance FROM wallets WHERE user_id = me));
END $function$;

-- Public agency page: no address details beyond the city, no phone, booking only in the app.
CREATE OR REPLACE FUNCTION public.mobility_agency_public(p_slug text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a mobility_agencies;
BEGIN
  SELECT * INTO a FROM mobility_agencies WHERE slug = p_slug AND status = 'approved';
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  RETURN jsonb_build_object('found', true, 'name', a.name, 'slug', a.slug, 'logo_url', a.logo_url, 'cover_url', a.cover_url, 'city', a.city, 'country', a.country,
    'description', a.description, 'opening_hours', a.opening_hours, 'since', a.created_at,
    'drivers', (SELECT count(*) FROM mobility_agency_drivers d WHERE d.agency_id = a.id AND d.status = 'active'),
    'rating', (SELECT round(avg(t.rating), 1) FROM mobility_trips t JOIN mobility_vehicles v ON v.id = t.vehicle_id WHERE v.owner_id = a.owner_id AND t.rating IS NOT NULL),
    'ratings', (SELECT count(*) FROM mobility_trips t JOIN mobility_vehicles v ON v.id = t.vehicle_id WHERE v.owner_id = a.owner_id AND t.rating IS NOT NULL),
    'vehicles', (SELECT COALESCE(jsonb_agg(public.mobility_vehicle_public(v, false) ORDER BY v.kind, v.price_per_day NULLS LAST), '[]'::jsonb)
      FROM mobility_vehicles v WHERE v.owner_id = a.owner_id AND v.status = 'approved'));
END $function$;

-- 9. Grants: nothing for anonymous visitors except the public agency page; internal helpers for nobody --
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public._own_upload(text)', 'public._agency_driver(uuid)', 'public._may_drive(uuid, uuid)',
    'public._mobility_fleet_split(public.mobility_trips, numeric)', 'public._mobility_settle(public.mobility_trips)', 'public.remind_mobility_maintenance()'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.save_mobility_agency(jsonb)', 'public.admin_review_agency(uuid, text, text)', 'public.admin_mobility_agencies()',
    'public.agency_create_invite()', 'public.join_agency(text)', 'public.agency_update_driver(uuid, uuid, numeric)', 'public.agency_remove_driver(uuid)',
    'public.assign_rental_driver(uuid, uuid)', 'public.save_mobility_maintenance(jsonb)', 'public.delete_mobility_maintenance(uuid)',
    'public.save_mobility_inspection(uuid, text, integer, integer, text[], text)', 'public.sign_mobility_inspection(uuid, text, boolean, text)',
    'public.mobility_trip_inspections(uuid)', 'public.save_mobility_place(text, text, double precision, double precision)', 'public.delete_mobility_place(uuid)',
    'public.mobility_driver_space()', 'public.mobility_rider_space()', 'public.mobility_fleet_space()',
    'public.accept_mobility(uuid, uuid)', 'public.set_mobility_presence(uuid, boolean, double precision, double precision)', 'public.mobility_open_requests()', 'public.my_mobility()'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO authenticated';
  END LOOP;
  REVOKE EXECUTE ON FUNCTION public.mobility_agency_public(text) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION public.mobility_agency_public(text) TO anon, authenticated;
END $$;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'miyashi-mobility-maintenance';
SELECT cron.schedule('miyashi-mobility-maintenance', '23 6 * * *', 'SELECT public.remind_mobility_maintenance()');
