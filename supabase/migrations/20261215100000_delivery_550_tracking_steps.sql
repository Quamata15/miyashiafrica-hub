-- ============================================================================
-- Delivery prices and tracking (December 2026)
-- 1. Price per km: 550 F by moto (150 F for MIYASHI) is now the normal price, and also the cap.
--    Other vehicles in the same proportion. The out-of-town / night surcharges only apply again
--    if an admin raises the cap (delivery_tariffs.max_per_km).
-- 2. Tracking by steps, synchronised with the course: every status change is recorded
--    (created, accepted, picked up, near, delivered...). Once he has the parcel, the driver can
--    add minutes with a reason (traffic, rain, breakdown...): the deadline moves and the buyer /
--    sender is told why. Everything appears in the timeline of the buyer, seller, sender and on
--    the public parcel tracking page.
-- ============================================================================

-- ---------- 1. Prices ----------
UPDATE public.delivery_tariffs SET per_km = v.p, platform_per_km = v.s, max_per_km = v.p, max_platform_per_km = v.s, updated_at = now()
FROM (VALUES ('moto', 550, 150), ('tricycle', 990, 270), ('voiture', 1540, 420), ('camionnette', 1980, 540)) v(vehicle, p, s)
WHERE delivery_tariffs.vehicle = v.vehicle;

-- ---------- 2. Steps ----------
CREATE TABLE IF NOT EXISTS public.delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES public.delivery_requests(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created','accepted','picked_up','near','delay','delivered','cancelled','declined')),
  minutes int CHECK (minutes IS NULL OR minutes BETWEEN 1 AND 120),
  reason text,
  note text CHECK (note IS NULL OR length(note) <= 200),
  lat double precision, lng double precision,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_events_delivery_idx ON public.delivery_events (delivery_id, created_at);
ALTER TABLE public.delivery_events ENABLE ROW LEVEL SECURITY;   -- read through get_delivery_live / track_parcel only
REVOKE ALL ON public.delivery_events FROM anon, authenticated;

-- Existing courses: steps rebuilt from their timestamps.
INSERT INTO public.delivery_events (delivery_id, kind, created_at)
SELECT d.id, x.kind, x.at FROM public.delivery_requests d
CROSS JOIN LATERAL (VALUES ('created', d.created_at), ('accepted', d.accepted_at), ('picked_up', d.picked_up_at), ('delivered', d.delivered_at),
  (CASE WHEN d.status = 'declined' THEN 'declined' ELSE 'cancelled' END, d.cancelled_at)) x(kind, at)
WHERE x.at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.delivery_events e WHERE e.delivery_id = d.id);

CREATE OR REPLACE FUNCTION public.delivery_step_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_kind text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  v_kind := CASE NEW.status WHEN 'pending' THEN 'created' WHEN 'accepted' THEN 'accepted' WHEN 'picked_up' THEN 'picked_up'
    WHEN 'delivered' THEN 'delivered' WHEN 'cancelled' THEN 'cancelled' WHEN 'declined' THEN 'declined' END;
  IF v_kind IS NOT NULL THEN
    INSERT INTO delivery_events (delivery_id, kind, lat, lng, created_by)
    VALUES (NEW.id, v_kind, NEW.driver_lat, NEW.driver_lng, auth.uid());
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS delivery_step_event ON public.delivery_requests;
CREATE TRIGGER delivery_step_event AFTER INSERT OR UPDATE OF status ON public.delivery_requests
FOR EACH ROW EXECUTE FUNCTION public.delivery_step_event();

CREATE OR REPLACE FUNCTION public.delay_reason_label(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p WHEN 'traffic' THEN 'Embouteillage' WHEN 'rain' THEN 'Pluie' WHEN 'breakdown' THEN 'Panne ou crevaison'
    WHEN 'address' THEN 'Adresse difficile à trouver' WHEN 'recipient' THEN 'Destinataire injoignable ou absent'
    WHEN 'police' THEN 'Contrôle routier' WHEN 'fuel' THEN 'Plein de carburant' WHEN 'road' THEN 'Route coupée ou en travaux'
    ELSE 'Autre raison' END
$$;

-- Steps of a course, for its timeline (no internal ids, notes already masked).
CREATE OR REPLACE FUNCTION public.delivery_steps(p_delivery_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.created_at, 'minutes', e.minutes,
    'reason', CASE WHEN e.kind = 'delay' THEN public.delay_reason_label(e.reason) END, 'note', e.note) ORDER BY e.created_at), '[]'::jsonb)
  FROM delivery_events e WHERE e.delivery_id = p_delivery_id
$$;
REVOKE ALL ON FUNCTION public.delivery_steps(uuid) FROM PUBLIC, anon, authenticated;

-- The driver adds minutes, with a reason, once he has the parcel.
CREATE OR REPLACE FUNCTION public.add_delivery_delay(p_delivery_id uuid, p_minutes int, p_reason text, p_note text DEFAULT NULL,
  p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_note text; v_hits int; v_count int; v_total int; v_due timestamptz; v_ref text; v_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('delivery_delay:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  IF p_minutes NOT IN (5, 10, 15, 20, 30, 45, 60) THEN RAISE EXCEPTION 'Choisissez 5, 10, 15, 20, 30, 45 ou 60 minutes'; END IF;
  IF p_reason NOT IN ('traffic','rain','breakdown','address','recipient','police','fuel','road','other') THEN RAISE EXCEPTION 'Raison inconnue'; END IF;
  IF p_lat IS NOT NULL AND (p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Position invalide'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF d.status <> 'picked_up' THEN RAISE EXCEPTION 'Vous pouvez ajouter du temps une fois le colis récupéré'; END IF;
  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');
  IF v_note IS NOT NULL THEN
    SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(v_note, 200));
  END IF;
  IF p_reason = 'other' AND (v_note IS NULL OR length(v_note) < 5) THEN RAISE EXCEPTION 'Expliquez la raison en quelques mots'; END IF;
  SELECT count(*), COALESCE(sum(minutes), 0) INTO v_count, v_total FROM delivery_events WHERE delivery_id = d.id AND kind = 'delay';
  IF v_count >= 5 THEN RAISE EXCEPTION 'Cinq ajouts de temps au maximum par course : contactez le support'; END IF;
  IF v_total + p_minutes > 120 THEN RAISE EXCEPTION 'Deux heures de retard au maximum (encore % min possibles)', 120 - v_total; END IF;

  v_due := GREATEST(COALESCE(d.due_at, now()), now()) + make_interval(mins => p_minutes);
  UPDATE delivery_requests SET due_at = v_due WHERE id = d.id;
  INSERT INTO delivery_events (delivery_id, kind, minutes, reason, note, lat, lng, created_by)
  VALUES (d.id, 'delay', p_minutes, p_reason, v_note, COALESCE(p_lat, d.driver_lat), COALESCE(p_lng, d.driver_lng), auth.uid());

  v_ref := public.delivery_ref(d);
  SELECT sender_id INTO v_owner FROM parcels WHERE id = d.parcel_id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'delivery', 'Livraison retardée de ' || p_minutes || ' min',
    'Course ' || v_ref || ' : ' || public.delay_reason_label(p_reason) || COALESCE(' (' || v_note || ')', '') ||
    '. Nouvelle heure limite : ' || to_char(v_due AT TIME ZONE 'Africa/Lome', 'HH24:MI') || '.',
    jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id, 'parcel_id', d.parcel_id, 'due_at', v_due)
  FROM (SELECT DISTINCT unnest(ARRAY[d.buyer_id, d.seller_id, v_owner]) AS u) x WHERE u IS NOT NULL AND u <> auth.uid();
  RETURN jsonb_build_object('success', true, 'due_at', v_due, 'delays_total', v_total + p_minutes);
END $$;
REVOKE ALL ON FUNCTION public.add_delivery_delay(uuid, int, text, text, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_delivery_delay(uuid, int, text, text, double precision, double precision) TO authenticated;

-- Live view of a course: + steps, delays and progress.
CREATE OR REPLACE FUNCTION public.get_delivery_live(p_delivery_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_target jsonb; km double precision; km_drop double precision; v_delay int;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id;
  IF NOT FOUND OR NOT (auth.uid() = d.buyer_id OR auth.uid() = d.driver_id OR public.can_manage_seller(d.seller_id)
     OR EXISTS (SELECT 1 FROM parcels p WHERE p.id = d.parcel_id AND p.sender_id = auth.uid())) THEN
    RAISE EXCEPTION 'Course introuvable';
  END IF;
  v_target := CASE WHEN d.status = 'accepted' THEN d.pickup_location ELSE d.delivery_location END;
  km := public.km_between(d.driver_lat, d.driver_lng, (v_target->>'lat')::double precision, (v_target->>'lng')::double precision);
  km_drop := public.km_between(d.driver_lat, d.driver_lng, (d.delivery_location->>'lat')::double precision, (d.delivery_location->>'lng')::double precision);
  SELECT COALESCE(sum(minutes), 0) INTO v_delay FROM delivery_events WHERE delivery_id = d.id AND kind = 'delay';
  RETURN jsonb_build_object('delivery_id', d.id, 'ref', public.delivery_ref(d), 'status', d.status,
    'kind', CASE WHEN d.parcel_id IS NOT NULL THEN 'parcel' ELSE 'order' END,
    'phase', CASE d.status WHEN 'pending' THEN 'searching' WHEN 'accepted' THEN 'to_pickup' WHEN 'picked_up' THEN 'to_dropoff' ELSE d.status END,
    'driver', CASE WHEN d.driver_lat IS NOT NULL AND d.status IN ('accepted','picked_up') THEN jsonb_build_object('lat', d.driver_lat, 'lng', d.driver_lng, 'seen_at', d.driver_seen_at) END,
    'driver_info', CASE WHEN d.driver_id IS NOT NULL THEN public.driver_public(d.driver_id) END,
    'pickup', d.pickup_location, 'destination', d.delivery_location, 'target', v_target,
    'pickup_address', d.pickup_address, 'delivery_address', d.delivery_address,
    'distance_km', round(km::numeric, 1), 'eta_min', CASE WHEN km IS NOT NULL THEN GREATEST(2, ceil(km * 1.3 / 25 * 60)) END,
    'route_km', d.distance_km, 'km_travelled', round(d.km_travelled, 1),
    'progress', CASE WHEN d.status = 'delivered' THEN 100 WHEN d.status = 'picked_up' AND km_drop IS NOT NULL AND d.distance_km > 0
      THEN LEAST(99, GREATEST(0, round(100 * (1 - km_drop * 1.25 / d.distance_km)))) END,
    'delay_minutes', v_delay, 'steps', public.delivery_steps(d.id),
    'accepted_at', d.accepted_at, 'picked_up_at', d.picked_up_at, 'due_at', d.due_at, 'delivered_at', d.delivered_at,
    'vehicle', d.vehicle_type, 'pickup_cash', d.pickup_cash, 'cash_to_collect', d.cash_to_collect,
    'qr_token', CASE WHEN (auth.uid() = d.driver_id AND d.status IN ('picked_up','delivered')) OR public.can_manage_seller(d.seller_id) THEN
      COALESCE((SELECT qr_token FROM parcels WHERE id = d.parcel_id), (SELECT qr_token FROM shipping_labels WHERE order_id = d.order_id ORDER BY created_at DESC LIMIT 1)) END);
END $$;

-- Public parcel tracking: + steps (reasons of delays included) and progress.
CREATE OR REPLACE FUNCTION public.track_parcel(p_track text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p parcels; d delivery_requests; km double precision;
BEGIN
  SELECT * INTO p FROM parcels WHERE track_token = lower(btrim(COALESCE(p_track, '')));
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT * INTO d FROM delivery_requests WHERE parcel_id = p.id AND status NOT IN ('cancelled','declined') ORDER BY created_at DESC LIMIT 1;
  IF d.status = 'picked_up' THEN
    km := public.km_between(d.driver_lat, d.driver_lng, (d.delivery_location->>'lat')::double precision, (d.delivery_location->>'lng')::double precision);
  END IF;
  RETURN jsonb_build_object('found', true, 'ref', p.ref, 'description', p.description, 'status', p.status,
    'due_at', d.due_at, 'picked_up_at', d.picked_up_at, 'delivered_at', COALESCE(d.delivered_at, p.delivered_at),
    'cash_to_collect', CASE WHEN p.payer = 'cash_recipient' AND p.status NOT IN ('delivered','cancelled') THEN p.price END,
    'driver_info', CASE WHEN d.status IN ('accepted','picked_up') THEN public.driver_public(d.driver_id) - 'zone' - 'deliveries' END,
    'driver', CASE WHEN d.status = 'picked_up' AND d.driver_lat IS NOT NULL THEN jsonb_build_object('lat', d.driver_lat, 'lng', d.driver_lng, 'seen_at', d.driver_seen_at) END,
    'destination', CASE WHEN d.status = 'picked_up' THEN d.delivery_location END,
    'distance_km', round(km::numeric, 1), 'eta_min', CASE WHEN km IS NOT NULL THEN GREATEST(2, ceil(km * 1.3 / 25 * 60)) END,
    'progress', CASE WHEN d.status = 'delivered' OR p.status = 'delivered' THEN 100 WHEN km IS NOT NULL AND d.distance_km > 0
      THEN LEAST(99, GREATEST(0, round(100 * (1 - km * 1.25 / d.distance_km)))) END,
    'steps', CASE WHEN d.id IS NOT NULL THEN public.delivery_steps(d.id) ELSE '[]'::jsonb END);
END $$;

-- Driver position: + an automatic "almost there" step (once, under 500 m) and a message to the recipient.
CREATE OR REPLACE FUNCTION public.update_driver_location(p_delivery_id uuid, p_lat double precision, p_lng double precision)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_step double precision; v_left double precision; v_owner uuid;
BEGIN
  IF p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('driver_loc:' || auth.uid(), 240, 3600) THEN RETURN; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id AND driver_id = auth.uid() AND status IN ('accepted','picked_up') FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF d.status = 'picked_up' AND d.driver_lat IS NOT NULL THEN
    v_step := public.km_between(d.driver_lat, d.driver_lng, p_lat, p_lng);
    -- ignore GPS jitter (< 20 m) and jumps (> 5 km between two points)
    IF v_step IS NULL OR v_step < 0.02 OR v_step > 5 THEN v_step := 0; END IF;
  END IF;
  UPDATE delivery_requests SET driver_lat = p_lat, driver_lng = p_lng, driver_seen_at = now(),
    km_travelled = km_travelled + round(COALESCE(v_step, 0)::numeric, 3)
  WHERE id = d.id;
  IF d.status = 'picked_up' THEN
    v_left := public.km_between(p_lat, p_lng, (d.delivery_location->>'lat')::double precision, (d.delivery_location->>'lng')::double precision);
    IF v_left IS NOT NULL AND v_left < 0.5 AND NOT COALESCE((d.delivery_location->>'approx')::boolean, false)
       AND NOT EXISTS (SELECT 1 FROM delivery_events WHERE delivery_id = d.id AND kind = 'near') THEN
      INSERT INTO delivery_events (delivery_id, kind, lat, lng, created_by) VALUES (d.id, 'near', p_lat, p_lng, auth.uid());
      SELECT sender_id INTO v_owner FROM parcels WHERE id = d.parcel_id;
      INSERT INTO notifications (user_id, type, title, message, data)
      SELECT u, 'delivery', 'Le livreur arrive 🛵', 'Course ' || public.delivery_ref(d) || ' : le livreur est à moins de 500 m.',
        jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id, 'parcel_id', d.parcel_id)
      FROM (SELECT DISTINCT unnest(ARRAY[d.buyer_id, v_owner]) AS u) x WHERE u IS NOT NULL;
    END IF;
  END IF;
END $$;
