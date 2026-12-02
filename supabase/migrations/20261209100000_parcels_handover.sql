-- Simple parcel shipments, hand-over by the driver's agent code, delivery countdown,
-- distance measured after pickup, live tracking from acceptance, mandatory driver photo.
--
-- Flow (orders and parcels alike):
--   1. a driver accepts the run          -> buyer and seller / sender can follow him live;
--   2. the seller / sender types or scans the driver's agent code (or the driver scans the parcel QR)
--                                        -> the driver receives the parcel QR, the countdown starts,
--                                           the kilometres are counted from here;
--   3. the driver delivers (photo + recipient's code) -> paid.

-- ---------------------------------------------------------------- driver photo and agent code
ALTER TABLE public.driver_profiles
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS agent_code text;

CREATE OR REPLACE FUNCTION public._random_code(p_len int)
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  FROM generate_series(1, p_len)
$$;

-- Existing badges keep their number: MYS-DRV-1A2B3C -> agent code 1A2B3C.
UPDATE public.driver_profiles dp SET agent_code = upper(substr(c.badge_number, 9))
FROM public.driver_contracts c
WHERE c.user_id = dp.user_id AND c.badge_number IS NOT NULL AND dp.agent_code IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.driver_profiles x WHERE x.agent_code = upper(substr(c.badge_number, 9)));
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT id FROM public.driver_profiles WHERE agent_code IS NULL LOOP
    LOOP
      BEGIN
        UPDATE public.driver_profiles SET agent_code = public._random_code(6) WHERE id = r.id; EXIT;
      EXCEPTION WHEN unique_violation THEN NULL; END;
    END LOOP;
  END LOOP;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS driver_profiles_agent_code_key ON public.driver_profiles (agent_code);

CREATE OR REPLACE FUNCTION public.set_driver_agent_code()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v text;
BEGIN
  IF NEW.agent_code IS NULL OR TG_OP = 'INSERT' THEN
    LOOP
      v := public._random_code(6);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM driver_profiles WHERE agent_code = v);
    END LOOP;
    NEW.agent_code := v;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS set_driver_agent_code ON public.driver_profiles;
CREATE TRIGGER set_driver_agent_code BEFORE INSERT ON public.driver_profiles FOR EACH ROW EXECUTE FUNCTION public.set_driver_agent_code();

-- A driver edits his zone, vehicle, availability and photo, never his counters, his balance or his code.
CREATE OR REPLACE FUNCTION public.guard_driver_profile()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated','anon') AND (
       NEW.agent_code IS DISTINCT FROM OLD.agent_code OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.commission_balance IS DISTINCT FROM OLD.commission_balance OR NEW.loyalty_points IS DISTINCT FROM OLD.loyalty_points
    OR NEW.total_deliveries IS DISTINCT FROM OLD.total_deliveries OR NEW.average_rating IS DISTINCT FROM OLD.average_rating
    OR NEW.badge IS DISTINCT FROM OLD.badge) THEN
    RAISE EXCEPTION 'Ces informations sont gérées par MIYASHI';
  END IF;
  IF NEW.photo_url IS DISTINCT FROM OLD.photo_url AND NEW.photo_url IS NOT NULL
     AND NEW.photo_url !~ '^https://[a-z0-9.-]+/storage/v1/object/public/avatars/' THEN
    RAISE EXCEPTION 'Photo invalide';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_driver_profile ON public.driver_profiles;
CREATE TRIGGER guard_driver_profile BEFORE UPDATE ON public.driver_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_driver_profile();

-- ---------------------------------------------------------------- parcels
CREATE TABLE IF NOT EXISTS public.parcels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE DEFAULT ('C' || public._random_code(7)),
  qr_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  track_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(12), 'hex'),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  description text NOT NULL CHECK (char_length(description) BETWEEN 2 AND 200),
  size text NOT NULL DEFAULT 'petit' CHECK (size IN ('enveloppe','petit','moyen','grand')),
  weight_kg numeric CHECK (weight_kg IS NULL OR weight_kg BETWEEN 0 AND 500),
  declared_value numeric NOT NULL DEFAULT 0 CHECK (declared_value >= 0),
  fragile boolean NOT NULL DEFAULT false,
  pickup_address text NOT NULL CHECK (char_length(pickup_address) BETWEEN 3 AND 300),
  pickup_lat double precision, pickup_lng double precision,
  pickup_instructions text CHECK (char_length(pickup_instructions) <= 300),
  recipient_name text CHECK (char_length(recipient_name) <= 120),
  recipient_phone text CHECK (char_length(recipient_phone) <= 30),
  dropoff_address text NOT NULL CHECK (char_length(dropoff_address) BETWEEN 3 AND 300),
  dropoff_lat double precision, dropoff_lng double precision,
  dropoff_instructions text CHECK (char_length(dropoff_instructions) <= 300),
  vehicle_type text NOT NULL DEFAULT 'moto' CHECK (vehicle_type IN ('moto','tricycle','voiture','camionnette')),
  payer text NOT NULL DEFAULT 'wallet' CHECK (payer IN ('wallet','cash_sender','cash_recipient')),
  distance_km numeric NOT NULL DEFAULT 0,
  price numeric NOT NULL DEFAULT 0,
  handover_code text NOT NULL DEFAULT lpad((floor(random() * 1000000))::int::text, 6, '0'),
  code_attempts int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','picked_up','delivered','cancelled')),
  delivered_at timestamptz, cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parcels_sender_idx ON public.parcels (sender_id, created_at DESC);
ALTER TABLE public.parcels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Senders see their parcels" ON public.parcels;
CREATE POLICY "Senders see their parcels" ON public.parcels FOR SELECT TO authenticated USING (sender_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Admins see parcels" ON public.parcels;
CREATE POLICY "Admins see parcels" ON public.parcels FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));
-- No insert / update / delete policy: everything goes through the functions below.
REVOKE INSERT, UPDATE, DELETE ON public.parcels FROM anon, authenticated;
DROP TRIGGER IF EXISTS update_parcels_updated_at ON public.parcels;
CREATE TRIGGER update_parcels_updated_at BEFORE UPDATE ON public.parcels FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------- delivery_requests: parcels, hand-over, countdown, distance
ALTER TABLE public.delivery_requests ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE public.delivery_requests
  ADD COLUMN IF NOT EXISTS parcel_id uuid REFERENCES public.parcels(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS handed_over_at timestamptz,
  ADD COLUMN IF NOT EXISTS handed_over_by uuid,
  ADD COLUMN IF NOT EXISTS handover_method text,
  ADD COLUMN IF NOT EXISTS due_at timestamptz,
  ADD COLUMN IF NOT EXISTS km_travelled numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pickup_cash numeric NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE public.delivery_requests ADD CONSTRAINT delivery_requests_order_or_parcel CHECK (num_nonnulls(order_id, parcel_id) = 1);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS delivery_requests_parcel_idx ON public.delivery_requests (parcel_id) WHERE parcel_id IS NOT NULL;

-- Every change of a course goes through the functions (accept, hand-over, proof...).
CREATE OR REPLACE FUNCTION public.guard_delivery_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated','anon') THEN
    RAISE EXCEPTION 'Utilisez les actions de l''application pour modifier une course';
  END IF;
  RETURN NEW;
END $$;

-- Orders: the pickup point is the shop, the destination the buyer's address (for the driver's GPS).
CREATE OR REPLACE FUNCTION public._order_delivery_points(p_order_id uuid, OUT pickup_address text, OUT pickup_location jsonb, OUT delivery_location jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; s shops; a addresses; la double precision; ln double precision;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = o.seller_id;
  pickup_address := COALESCE(NULLIF(s.store_pickup_address, ''), NULLIF(concat_ws(', ', s.name, s.city), ''));
  IF s.lat IS NOT NULL THEN pickup_location := jsonb_build_object('lat', s.lat, 'lng', s.lng);
  ELSE
    SELECT c.lat, c.lng INTO la, ln FROM public.city_point(COALESCE(s.city, (SELECT location FROM products WHERE id = o.product_id))) c;
    IF la IS NOT NULL THEN pickup_location := jsonb_build_object('lat', la, 'lng', ln, 'approx', true); END IF;
  END IF;
  IF o.address_id IS NOT NULL THEN SELECT * INTO a FROM addresses WHERE id = o.address_id; END IF;
  IF a.lat IS NOT NULL THEN delivery_location := jsonb_build_object('lat', a.lat, 'lng', a.lng);
  ELSE
    la := NULL; ln := NULL;
    SELECT c.lat, c.lng INTO la, ln FROM public.city_point(COALESCE(NULLIF(concat_ws(', ', a.district, a.city), ''), o.shipping_address)) c;
    IF la IS NOT NULL THEN delivery_location := jsonb_build_object('lat', la, 'lng', ln, 'approx', true); END IF;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public._order_delivery_points(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fill_delivery_points()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pt record;
BEGIN
  IF NEW.order_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO pt FROM public._order_delivery_points(NEW.order_id);
  NEW.pickup_address := COALESCE(NEW.pickup_address, pt.pickup_address);
  NEW.pickup_location := COALESCE(NEW.pickup_location, pt.pickup_location);
  NEW.delivery_location := COALESCE(NEW.delivery_location, pt.delivery_location);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fill_delivery_points ON public.delivery_requests;
CREATE TRIGGER fill_delivery_points BEFORE INSERT ON public.delivery_requests FOR EACH ROW EXECUTE FUNCTION public.fill_delivery_points();

-- Fill the courses still open.
UPDATE public.delivery_requests d SET pickup_address = COALESCE(d.pickup_address, pt.pickup_address),
  pickup_location = COALESCE(d.pickup_location, pt.pickup_location), delivery_location = COALESCE(d.delivery_location, pt.delivery_location)
FROM public.delivery_requests d2 CROSS JOIN LATERAL public._order_delivery_points(d2.order_id) pt
WHERE d2.id = d.id AND d.order_id IS NOT NULL AND d.status IN ('pending','accepted','picked_up');

-- ---------------------------------------------------------------- helpers
CREATE OR REPLACE FUNCTION public.delivery_ref(d delivery_requests)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN d.parcel_id IS NOT NULL THEN (SELECT ref FROM parcels WHERE id = d.parcel_id)
              ELSE upper(left(d.order_id::text, 8)) END
$$;
REVOKE EXECUTE ON FUNCTION public.delivery_ref(delivery_requests) FROM PUBLIC, anon, authenticated;

-- Time allowed after the hand-over: road distance at the vehicle's town speed, plus 15 minutes.
CREATE OR REPLACE FUNCTION public.delivery_minutes(p_km numeric, p_vehicle text)
RETURNS int LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT GREATEST(20, ceil(COALESCE(p_km, 5) * 60 / CASE p_vehicle WHEN 'tricycle' THEN 18 WHEN 'camionnette' THEN 20 ELSE 25 END)::int + 15)
$$;

CREATE OR REPLACE FUNCTION public.first_name_of(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT NULLIF(split_part(btrim(full_name), ' ', 1), '') FROM profiles WHERE user_id = p_user), 'Livreur')
$$;
REVOKE EXECUTE ON FUNCTION public.first_name_of(uuid) FROM PUBLIC, anon, authenticated;

-- "Compliant": contract signed with every commitment. "Verified": identity checked (KYC approved) and photo.
CREATE OR REPLACE FUNCTION public.driver_public(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'first_name', public.first_name_of(dp.user_id), 'photo_url', dp.photo_url, 'vehicle', dp.vehicle_type, 'zone', dp.zone,
    'rating', dp.average_rating, 'deliveries', dp.total_deliveries,
    'compliant', EXISTS (SELECT 1 FROM driver_contracts c WHERE c.user_id = dp.user_id AND c.oath_accepted AND c.no_contact_on_packages
                          AND c.loyalty_commitment AND c.honesty_commitment AND c.confidentiality_commitment),
    'verified', dp.photo_url IS NOT NULL AND EXISTS (SELECT 1 FROM kyc_documents k WHERE k.user_id = dp.user_id AND k.status = 'approved'),
    'active', public.has_role(dp.user_id, 'driver'))
  FROM driver_profiles dp WHERE dp.user_id = p_user
$$;
REVOKE EXECUTE ON FUNCTION public.driver_public(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- driver: photo, agent code, badge
CREATE OR REPLACE FUNCTION public.get_my_agent()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE dp driver_profiles;
BEGIN
  SELECT * INTO dp FROM driver_profiles WHERE user_id = auth.uid();
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN public.driver_public(dp.user_id) || jsonb_build_object('agent_code', dp.agent_code,
    'badge_number', (SELECT badge_number FROM driver_contracts WHERE user_id = dp.user_id ORDER BY signed_at DESC NULLS LAST LIMIT 1));
END $$;
GRANT EXECUTE ON FUNCTION public.get_my_agent() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_driver_photo(p_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_url IS NULL OR p_url !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/avatars/' || auth.uid()::text || '/') THEN
    RAISE EXCEPTION 'Envoyez une photo depuis l''application';
  END IF;
  UPDATE driver_profiles SET photo_url = p_url WHERE user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Terminez votre inscription de livreur'; END IF;
  RETURN jsonb_build_object('success', true);
END $$;
GRANT EXECUTE ON FUNCTION public.set_driver_photo(text) TO authenticated;

-- The badge needs the photo now.
CREATE OR REPLACE FUNCTION public.generate_driver_badge(p_contract_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_contract driver_contracts; v_code text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO v_contract FROM driver_contracts WHERE id = p_contract_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF NOT (v_contract.oath_accepted AND v_contract.no_contact_on_packages AND v_contract.loyalty_commitment
          AND v_contract.honesty_commitment AND v_contract.confidentiality_commitment) THEN
    RAISE EXCEPTION 'Acceptez tous les engagements du contrat';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = auth.uid() AND status = 'approved') THEN
    RAISE EXCEPTION 'Votre identité doit être vérifiée avant le badge';
  END IF;
  SELECT agent_code INTO v_code FROM driver_profiles WHERE user_id = auth.uid() AND photo_url IS NOT NULL;
  IF v_code IS NULL THEN RAISE EXCEPTION 'Ajoutez votre photo : elle est obligatoire sur le badge livreur'; END IF;
  IF v_contract.badge_number IS NOT NULL THEN RETURN v_contract.badge_number; END IF;
  UPDATE driver_contracts SET badge_number = 'MYS-DRV-' || v_code, badge_generated_at = now(), kyc_verified = true WHERE id = p_contract_id;
  RETURN 'MYS-DRV-' || v_code;
END $$;

-- Anyone can check a badge (QR on the badge -> /agent/<code>). The seller or sender who is waiting for
-- this driver also gets the parcels he can hand over to him.
CREATE OR REPLACE FUNCTION public.verify_agent(p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v text := upper(regexp_replace(COALESCE(p_code, ''), '^.*[/-]', '')); dp driver_profiles; v_list jsonb;
BEGIN
  SELECT * INTO dp FROM driver_profiles WHERE agent_code = v;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF auth.uid() IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('delivery_id', d.id, 'ref', public.delivery_ref(d),
      'kind', CASE WHEN d.parcel_id IS NOT NULL THEN 'parcel' ELSE 'order' END,
      'title', COALESCE((SELECT description FROM parcels WHERE id = d.parcel_id), (SELECT p.title FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = d.order_id)),
      'delivery_address', d.delivery_address, 'accepted_at', d.accepted_at) ORDER BY d.accepted_at), '[]'::jsonb)
    INTO v_list FROM delivery_requests d
    WHERE d.driver_id = dp.user_id AND d.status = 'accepted' AND public.can_manage_seller(d.seller_id);
  END IF;
  RETURN jsonb_build_object('found', true, 'code', dp.agent_code) || public.driver_public(dp.user_id)
         || jsonb_build_object('handovers', COALESCE(v_list, '[]'::jsonb));
END $$;
GRANT EXECUTE ON FUNCTION public.verify_agent(text) TO anon, authenticated;

-- ---------------------------------------------------------------- pickup (hand-over) = countdown starts
CREATE OR REPLACE FUNCTION public._pickup_delivery(p_id uuid, p_by uuid, p_method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_due timestamptz; v_token text; v_ref text; o orders; p parcels; v_who text;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_id FOR UPDATE;
  IF d.status = 'picked_up' THEN RETURN jsonb_build_object('success', true, 'already', true, 'due_at', d.due_at); END IF;
  IF d.status <> 'accepted' THEN RAISE EXCEPTION 'Cette course n''attend pas de remise'; END IF;
  v_due := now() + make_interval(mins => public.delivery_minutes(d.distance_km, d.vehicle_type));
  v_ref := public.delivery_ref(d);
  UPDATE delivery_requests SET status = 'picked_up', picked_up_at = now(), handed_over_at = now(), handed_over_by = p_by,
    handover_method = p_method, due_at = v_due, km_travelled = 0 WHERE id = d.id;

  IF d.order_id IS NOT NULL THEN
    SELECT * INTO o FROM orders WHERE id = d.order_id;
    UPDATE orders SET status = CASE WHEN status IN ('pending','confirmed','processing') THEN 'shipped' ELSE status END, delivery_status = 'in_transit'
    WHERE id = d.order_id AND status NOT IN ('completed','cancelled','refunded');
    -- The parcel QR: the seller's label, created now if he did not print one.
    SELECT qr_token INTO v_token FROM shipping_labels WHERE order_id = d.order_id ORDER BY created_at DESC LIMIT 1;
    IF v_token IS NULL THEN
      INSERT INTO shipping_labels (order_id, seller_id, buyer_id, pickup_address, delivery_address)
      VALUES (d.order_id, o.seller_id, o.buyer_id, d.pickup_address, d.delivery_address) RETURNING qr_token INTO v_token;
    END IF;
    UPDATE shipping_labels SET scanned_at = COALESCE(scanned_at, now()), label_status = 'scanned', delivery_request_id = d.id WHERE order_id = d.order_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.buyer_id, 'delivery', 'Colis en route 🛵',
      'Le livreur a votre commande #' || v_ref || '. Livraison prévue avant ' || to_char(v_due AT TIME ZONE 'Africa/Lome', 'HH24:MI') ||
      '. À la réception, scannez le QR du colis pour valider.', jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id, 'due_at', v_due));
    v_who := 'du vendeur';
  ELSE
    SELECT * INTO p FROM parcels WHERE id = d.parcel_id;
    v_token := p.qr_token;
    UPDATE parcels SET status = 'picked_up' WHERE id = p.id;
    IF p_by IS DISTINCT FROM p.sender_id THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (p.sender_id, 'delivery', 'Colis remis au livreur 🛵',
        'Votre colis ' || v_ref || ' est en route. Livraison prévue avant ' || to_char(v_due AT TIME ZONE 'Africa/Lome', 'HH24:MI') || '.',
        jsonb_build_object('delivery_id', d.id, 'parcel_id', p.id, 'due_at', v_due));
    END IF;
    v_who := 'de l''expéditeur';
  END IF;

  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.driver_id, 'delivery', 'QR du colis reçu 📦',
    'Colis ' || v_ref || ' remis. Compte à rebours lancé : livrez avant ' || to_char(v_due AT TIME ZONE 'Africa/Lome', 'HH24:MI') ||
    CASE WHEN d.pickup_cash > 0 THEN '. Encaissez ' || round(d.pickup_cash) || ' FCFA ' || v_who || '.' ELSE '.' END,
    jsonb_build_object('delivery_id', d.id, 'link', '/colis/' || v_token, 'due_at', v_due));
  RETURN jsonb_build_object('success', true, 'delivery_id', d.id, 'due_at', v_due, 'ref', v_ref, 'qr_token', v_token);
END $$;
REVOKE EXECUTE ON FUNCTION public._pickup_delivery(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- The seller (or the parcel's sender) types or scans the driver's agent code.
CREATE OR REPLACE FUNCTION public.handover_to_driver(p_delivery_id uuid, p_agent_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_code text := upper(regexp_replace(btrim(COALESCE(p_agent_code, '')), '^.*[/-]', ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('handover:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id;
  IF NOT FOUND OR NOT public.can_manage_seller(d.seller_id) THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF d.status = 'picked_up' THEN RETURN jsonb_build_object('success', true, 'already', true, 'due_at', d.due_at); END IF;
  IF d.status <> 'accepted' OR d.driver_id IS NULL THEN RAISE EXCEPTION 'Aucun livreur n''a encore accepté cette course'; END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = d.driver_id AND agent_code = v_code) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ce code ne correspond pas au livreur qui a accepté la course. Ne lui remettez pas le colis.');
  END IF;
  RETURN public._pickup_delivery(d.id, auth.uid(), 'agent_code');
END $$;
GRANT EXECUTE ON FUNCTION public.handover_to_driver(uuid, text) TO authenticated;

-- Fallback: the driver scans the parcel QR (or confirms) himself.
CREATE OR REPLACE FUNCTION public.start_delivery(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_id;
  IF NOT FOUND OR d.driver_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF d.status = 'picked_up' THEN RETURN jsonb_build_object('success', true, 'already', true, 'due_at', d.due_at); END IF;
  IF d.status <> 'accepted' THEN RAISE EXCEPTION 'Acceptez d''abord la course'; END IF;
  RETURN public._pickup_delivery(d.id, auth.uid(), 'driver');
END $$;

-- ---------------------------------------------------------------- accept: photo required, parcels
CREATE OR REPLACE FUNCTION public.accept_delivery(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_owed numeric; v_ref text; v_name text;
BEGIN
  PERFORM public.require_space('driver');
  IF NOT public.hit_rate_limit('accept_delivery:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR d.status <> 'pending' OR (d.driver_id IS NOT NULL AND d.driver_id <> auth.uid()) THEN RAISE EXCEPTION 'Cette course n''est plus disponible'; END IF;
  IF d.buyer_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas livrer votre propre envoi'; END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Terminez votre inscription de livreur pour accepter une course';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid() AND photo_url IS NOT NULL) THEN
    RAISE EXCEPTION 'Ajoutez votre photo de livreur (obligatoire) avant d''accepter une course';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid() AND (is_available OR auth.uid() = d.seller_id)) THEN
    RAISE EXCEPTION 'Passez en mode disponible pour accepter une course';
  END IF;
  IF (d.cash_to_collect > 0 OR d.pickup_cash > 0) AND auth.uid() <> d.seller_id THEN
    SELECT COALESCE(commission_balance, 0) INTO v_owed FROM driver_profiles WHERE user_id = auth.uid();
    IF v_owed > 150000 THEN RAISE EXCEPTION 'Reversez d''abord l''argent déjà encaissé (% FCFA) avant une nouvelle course en espèces', round(v_owed); END IF;
  END IF;
  UPDATE delivery_requests SET driver_id = auth.uid(), status = 'accepted', accepted_at = now() WHERE id = p_id;
  v_ref := public.delivery_ref(d); v_name := public.first_name_of(auth.uid());

  IF d.parcel_id IS NOT NULL THEN
    UPDATE parcels SET status = 'accepted' WHERE id = d.parcel_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.seller_id, 'delivery', 'Livreur trouvé 🛵',
      v_name || ' vient chercher votre colis ' || v_ref || '. Suivez-le en direct ; à son arrivée, saisissez ou scannez son code agent pour lui remettre le colis.',
      jsonb_build_object('delivery_id', d.id, 'parcel_id', d.parcel_id, 'link', '/expeditions'));
  ELSE
    UPDATE orders SET status = CASE WHEN status IN ('pending','confirmed') THEN 'processing' ELSE status END, delivery_status = 'assigned'
    WHERE id = d.order_id AND status NOT IN ('completed','cancelled','refunded');
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.buyer_id, 'delivery', 'Livreur trouvé',
      v_name || ' a accepté votre livraison : suivez-le en direct' ||
      CASE WHEN d.cash_to_collect > 0 THEN '. Vous payez ' || round(d.cash_to_collect) || ' FCFA à la remise, contre votre code.' ELSE '.' END,
      jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id));
    IF d.seller_id <> auth.uid() THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.seller_id, 'delivery', 'Livreur en route 🛵',
        v_name || ' vient chercher la commande #' || v_ref || '. À son arrivée, saisissez ou scannez son code agent pour lui remettre le colis.',
        jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id));
    END IF;
  END IF;
  RETURN jsonb_build_object('success', true, 'delivery_id', d.id);
END $$;

-- ---------------------------------------------------------------- GPS: kilometres counted after the pickup only
CREATE OR REPLACE FUNCTION public.update_driver_location(p_delivery_id uuid, p_lat double precision, p_lng double precision)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_step double precision;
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
END $$;

-- ---------------------------------------------------------------- live tracking, from acceptance
CREATE OR REPLACE FUNCTION public.get_delivery_live(p_delivery_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_target jsonb; km double precision; v_left int;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id;
  IF NOT FOUND OR NOT (auth.uid() = d.buyer_id OR auth.uid() = d.driver_id OR public.can_manage_seller(d.seller_id)) THEN
    RAISE EXCEPTION 'Course introuvable';
  END IF;
  v_target := CASE WHEN d.status = 'accepted' THEN d.pickup_location ELSE d.delivery_location END;
  km := public.km_between(d.driver_lat, d.driver_lng, (v_target->>'lat')::double precision, (v_target->>'lng')::double precision);
  RETURN jsonb_build_object('delivery_id', d.id, 'ref', public.delivery_ref(d), 'status', d.status,
    'kind', CASE WHEN d.parcel_id IS NOT NULL THEN 'parcel' ELSE 'order' END,
    'phase', CASE d.status WHEN 'pending' THEN 'searching' WHEN 'accepted' THEN 'to_pickup' WHEN 'picked_up' THEN 'to_dropoff' ELSE d.status END,
    'driver', CASE WHEN d.driver_lat IS NOT NULL AND d.status IN ('accepted','picked_up') THEN jsonb_build_object('lat', d.driver_lat, 'lng', d.driver_lng, 'seen_at', d.driver_seen_at) END,
    'driver_info', CASE WHEN d.driver_id IS NOT NULL THEN public.driver_public(d.driver_id) END,
    'pickup', d.pickup_location, 'destination', d.delivery_location, 'target', v_target,
    'pickup_address', d.pickup_address, 'delivery_address', d.delivery_address,
    'distance_km', round(km::numeric, 1), 'eta_min', CASE WHEN km IS NOT NULL THEN GREATEST(2, ceil(km * 1.3 / 25 * 60)) END,
    'route_km', d.distance_km, 'km_travelled', round(d.km_travelled, 1),
    'accepted_at', d.accepted_at, 'picked_up_at', d.picked_up_at, 'due_at', d.due_at, 'delivered_at', d.delivered_at,
    'vehicle', d.vehicle_type, 'pickup_cash', d.pickup_cash, 'cash_to_collect', d.cash_to_collect,
    -- the parcel QR, for the driver once he has the parcel (and for the seller / sender)
    'qr_token', CASE WHEN (auth.uid() = d.driver_id AND d.status IN ('picked_up','delivered')) OR public.can_manage_seller(d.seller_id) THEN
      COALESCE((SELECT qr_token FROM parcels WHERE id = d.parcel_id), (SELECT qr_token FROM shipping_labels WHERE order_id = d.order_id ORDER BY created_at DESC LIMIT 1)) END);
END $$;
GRANT EXECUTE ON FUNCTION public.get_delivery_live(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_delivery_tracking(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; v_id uuid;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id;
  IF NOT FOUND OR NOT (auth.uid() = o.buyer_id OR public.can_manage_seller(o.seller_id)) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT id INTO v_id FROM delivery_requests WHERE order_id = o.id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  IF v_id IS NULL THEN RETURN jsonb_build_object('status', 'no_driver'); END IF;
  RETURN public.get_delivery_live(v_id);
END $$;

-- Recipient of a parcel: share link /suivi/<track_token>, no personal data, driver shown only while on the way.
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
    'distance_km', round(km::numeric, 1), 'eta_min', CASE WHEN km IS NOT NULL THEN GREATEST(2, ceil(km * 1.3 / 25 * 60)) END);
END $$;
GRANT EXECUTE ON FUNCTION public.track_parcel(text) TO anon, authenticated;

-- ---------------------------------------------------------------- parcels: quote, create, cancel
CREATE OR REPLACE FUNCTION public.quote_parcel(p_pickup_address text, p_dropoff_address text, p_vehicle text DEFAULT 'moto',
  p_pickup_lat double precision DEFAULT NULL, p_pickup_lng double precision DEFAULT NULL,
  p_dropoff_lat double precision DEFAULT NULL, p_dropoff_lng double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE la1 double precision := p_pickup_lat; ln1 double precision := p_pickup_lng; la2 double precision := p_dropoff_lat; ln2 double precision := p_dropoff_lng;
        v_km numeric; v_exact boolean; v_night boolean; pr record;
BEGIN
  IF p_vehicle NOT IN ('moto','tricycle','voiture','camionnette') THEN RAISE EXCEPTION 'Véhicule inconnu'; END IF;
  v_exact := la1 IS NOT NULL AND la2 IS NOT NULL;
  IF la1 IS NULL THEN SELECT c.lat, c.lng INTO la1, ln1 FROM public.city_point(p_pickup_address) c; END IF;
  IF la2 IS NULL THEN SELECT c.lat, c.lng INTO la2, ln2 FROM public.city_point(p_dropoff_address) c; END IF;
  v_km := round((public.km_between(la1, ln1, la2, ln2) * CASE WHEN v_exact THEN 1.25 ELSE 1.3 END)::numeric, 1);
  v_km := LEAST(GREATEST(COALESCE(v_km, 5), 1), 300);
  v_night := extract(hour FROM now() AT TIME ZONE 'UTC') >= 19 OR extract(hour FROM now() AT TIME ZONE 'UTC') < 6;
  SELECT * INTO pr FROM public.calculate_delivery_price(v_km, v_night, p_vehicle);
  RETURN jsonb_build_object('distance_km', v_km, 'price', round(pr.total), 'commission', round(pr.commission), 'night', v_night,
    'exact', v_exact, 'minutes', public.delivery_minutes(v_km, p_vehicle),
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1, 'approx', p_pickup_lat IS NULL) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2, 'approx', p_dropoff_lat IS NULL) END);
END $$;
GRANT EXECUTE ON FUNCTION public.quote_parcel(text, text, text, double precision, double precision, double precision, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_parcel(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); q jsonb; v_id uuid; v_ref text; v_code text; v_track text; v_did uuid;
        v_vehicle text := COALESCE(NULLIF(p->>'vehicle_type', ''), 'moto'); v_payer text := COALESCE(NULLIF(p->>'payer', ''), 'wallet');
        v_price numeric; v_held boolean := false; v_phone text := regexp_replace(COALESCE(p->>'recipient_phone', ''), '[^0-9+]', '', 'g');
BEGIN
  IF v_uid IS NULL OR COALESCE((SELECT is_anonymous FROM auth.users WHERE id = v_uid), false) THEN RAISE EXCEPTION 'Créez un compte pour expédier un colis'; END IF;
  IF NOT public.hit_rate_limit('create_parcel:' || v_uid, 20, 3600) THEN RAISE EXCEPTION 'Trop d''envois, réessayez plus tard'; END IF;
  IF char_length(btrim(COALESCE(p->>'description', ''))) < 2 THEN RAISE EXCEPTION 'Décrivez le contenu du colis'; END IF;
  IF char_length(btrim(COALESCE(p->>'pickup_address', ''))) < 3 OR char_length(btrim(COALESCE(p->>'dropoff_address', ''))) < 3 THEN
    RAISE EXCEPTION 'Indiquez l''adresse de retrait et l''adresse de livraison';
  END IF;
  IF char_length(btrim(COALESCE(p->>'recipient_name', ''))) < 2 OR char_length(v_phone) < 8 THEN
    RAISE EXCEPTION 'Indiquez le nom et le téléphone du destinataire';
  END IF;
  IF v_payer NOT IN ('wallet','cash_sender','cash_recipient') THEN RAISE EXCEPTION 'Mode de paiement inconnu'; END IF;

  q := public.quote_parcel(p->>'pickup_address', p->>'dropoff_address', v_vehicle,
    (p->>'pickup_lat')::double precision, (p->>'pickup_lng')::double precision, (p->>'dropoff_lat')::double precision, (p->>'dropoff_lng')::double precision);
  v_price := (q->>'price')::numeric;

  IF v_payer = 'wallet' THEN
    UPDATE wallets SET balance = balance - v_price, updated_at = now() WHERE user_id = v_uid AND balance >= v_price;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant (% FCFA) : rechargez votre portefeuille ou payez en espèces', v_price; END IF;
    v_held := true;
  END IF;

  INSERT INTO parcels (sender_id, description, size, weight_kg, declared_value, fragile, pickup_address, pickup_lat, pickup_lng, pickup_instructions,
    recipient_name, recipient_phone, dropoff_address, dropoff_lat, dropoff_lng, dropoff_instructions, vehicle_type, payer, distance_km, price)
  VALUES (v_uid, btrim(p->>'description'), COALESCE(NULLIF(p->>'size', ''), 'petit'), NULLIF(p->>'weight_kg', '')::numeric,
    COALESCE(NULLIF(p->>'declared_value', '')::numeric, 0), COALESCE((p->>'fragile')::boolean, false),
    btrim(p->>'pickup_address'), (q->'pickup'->>'lat')::double precision, (q->'pickup'->>'lng')::double precision, NULLIF(btrim(p->>'pickup_instructions'), ''),
    btrim(p->>'recipient_name'), v_phone,
    btrim(p->>'dropoff_address'), (q->'dropoff'->>'lat')::double precision, (q->'dropoff'->>'lng')::double precision, NULLIF(btrim(p->>'dropoff_instructions'), ''),
    v_vehicle, v_payer, (q->>'distance_km')::numeric, v_price)
  RETURNING id, ref, handover_code, track_token INTO v_id, v_ref, v_code, v_track;

  IF v_held THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (v_uid, 'purchase', -v_price, 'Expédition colis ' || v_ref, v_id, 'wallet', 'completed');
  END IF;

  INSERT INTO delivery_requests (parcel_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, pickup_address, delivery_address, pickup_location, delivery_location,
    cash_to_collect, pickup_cash, fee_held)
  SELECT v_id, NULL, v_uid, v_uid, 'pending', v_vehicle, (q->>'distance_km')::numeric, pr.base_price, (q->>'commission')::numeric,
    (q->>'night')::boolean, pr.surcharge, v_price, btrim(p->>'pickup_address'), btrim(p->>'dropoff_address'), q->'pickup', q->'dropoff',
    CASE WHEN v_payer = 'cash_recipient' THEN v_price ELSE 0 END, CASE WHEN v_payer = 'cash_sender' THEN v_price ELSE 0 END, v_held
  FROM public.calculate_delivery_price((q->>'distance_km')::numeric, (q->>'night')::boolean, v_vehicle) pr
  RETURNING id INTO v_did;

  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT dp.user_id, 'delivery_request', 'Nouveau colis à livrer 📦',
    'Colis ' || (q->>'distance_km') || ' km · ' || round(v_price) || ' FCFA' ||
    CASE v_payer WHEN 'cash_sender' THEN ' (espèces au retrait)' WHEN 'cash_recipient' THEN ' (espèces à la livraison)' ELSE '' END,
    jsonb_build_object('delivery_id', v_did, 'parcel_id', v_id)
  FROM driver_profiles dp WHERE dp.is_available AND dp.photo_url IS NOT NULL AND dp.user_id <> v_uid LIMIT 200;

  RETURN jsonb_build_object('success', true, 'parcel_id', v_id, 'ref', v_ref, 'delivery_id', v_did, 'price', v_price,
    'distance_km', q->'distance_km', 'handover_code', v_code, 'track_token', v_track);
END $$;
GRANT EXECUTE ON FUNCTION public.create_parcel(jsonb) TO authenticated;

-- Refunds on cancel / decline (orders or parcels).
CREATE OR REPLACE FUNCTION public._release_delivery(d delivery_requests, p_status text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE delivery_requests SET status = p_status, declined_reason = p_reason, cancelled_at = now(), fee_held = false WHERE id = d.id;
  IF d.fee_held AND d.total_delivery_price > 0 THEN
    UPDATE wallets SET balance = balance + d.total_delivery_price, updated_at = now() WHERE user_id = d.buyer_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (d.buyer_id, 'refund', d.total_delivery_price, 'Livraison remboursée ' || public.delivery_ref(d), COALESCE(d.order_id, d.parcel_id), 'completed');
  END IF;
  IF d.parcel_id IS NOT NULL THEN
    UPDATE parcels SET status = 'cancelled', cancelled_at = now() WHERE id = d.parcel_id AND status NOT IN ('delivered','cancelled');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_parcel(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p parcels; d delivery_requests;
BEGIN
  SELECT * INTO p FROM parcels WHERE id = p_id AND sender_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colis introuvable'; END IF;
  IF p.status = 'cancelled' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'Un livreur a déjà accepté : contactez le support pour annuler'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE parcel_id = p.id AND status = 'pending' FOR UPDATE;
  IF FOUND THEN PERFORM public._release_delivery(d, 'cancelled', 'Annulé par l''expéditeur');
  ELSE UPDATE parcels SET status = 'cancelled', cancelled_at = now() WHERE id = p.id; END IF;
  RETURN jsonb_build_object('success', true);
END $$;
GRANT EXECUTE ON FUNCTION public.cancel_parcel(uuid) TO authenticated;

-- ---------------------------------------------------------------- delivery proof: parcels use the recipient's code
CREATE OR REPLACE FUNCTION public.submit_delivery_proof(p_delivery_id uuid, p_photo_path text, p_signature_path text DEFAULT NULL,
  p_code text DEFAULT NULL, p_recipient text DEFAULT NULL, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_verified boolean := false; v_has_code boolean; v_res jsonb; p parcels; v_net numeric; v_late boolean;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery_id FOR UPDATE;
  IF NOT FOUND OR d.driver_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Livraison introuvable'; END IF;
  IF d.status NOT IN ('accepted','picked_up') THEN RAISE EXCEPTION 'Livraison déjà clôturée'; END IF;
  IF p_photo_path IS NULL OR split_part(p_photo_path, '/', 1) <> d.id::text THEN RAISE EXCEPTION 'Photo de preuve requise'; END IF;

  IF d.parcel_id IS NOT NULL THEN
    IF d.status <> 'picked_up' THEN RAISE EXCEPTION 'Le colis ne vous a pas encore été remis'; END IF;
    SELECT * INTO p FROM parcels WHERE id = d.parcel_id FOR UPDATE;
    IF p.code_attempts >= 5 THEN RAISE EXCEPTION 'Trop d''essais : contactez le support'; END IF;
    IF p.handover_code <> btrim(COALESCE(p_code, '')) THEN
      UPDATE parcels SET code_attempts = code_attempts + 1 WHERE id = p.id;
      RETURN jsonb_build_object('success', false, 'error', 'Code du destinataire incorrect', 'attempts_left', 4 - p.code_attempts);
    END IF;
    v_late := d.due_at IS NOT NULL AND now() > d.due_at;
    UPDATE delivery_requests SET status = 'delivered', delivered_at = now(), proof_photo_path = p_photo_path, proof_signature_path = p_signature_path,
      proof_recipient_name = left(COALESCE(p_recipient, p.recipient_name), 120), proof_code_verified = true, fee_held = false,
      proof_location = CASE WHEN p_lat IS NOT NULL THEN jsonb_build_object('lat', p_lat, 'lng', p_lng) END
    WHERE id = d.id;
    UPDATE parcels SET status = 'delivered', delivered_at = now() WHERE id = p.id;
    v_net := COALESCE(d.total_delivery_price, 0) - COALESCE(d.commission, 0);
    IF d.fee_held THEN
      INSERT INTO wallets (user_id, balance, total_earned) VALUES (d.driver_id, v_net, v_net)
      ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + v_net, total_earned = wallets.total_earned + v_net, updated_at = now();
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (d.driver_id, 'escrow_release', v_net, 'Livraison colis ' || p.ref, p.id, 'completed');
    ELSE
      -- paid in cash: the driver keeps his share and owes MIYASHI the commission
      UPDATE driver_profiles SET commission_balance = COALESCE(commission_balance, 0) + COALESCE(d.commission, 0) WHERE user_id = d.driver_id;
    END IF;
    UPDATE driver_profiles SET total_deliveries = COALESCE(total_deliveries, 0) + 1 WHERE user_id = d.driver_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (p.sender_id, 'delivery', 'Colis livré ✅',
      'Votre colis ' || p.ref || ' a été remis au destinataire' || CASE WHEN v_late THEN ' (en retard sur le délai prévu).' ELSE ', dans les temps.' END,
      jsonb_build_object('parcel_id', p.id, 'delivery_id', d.id));
    RETURN jsonb_build_object('success', true, 'code_verified', true, 'late', v_late);
  END IF;

  v_has_code := EXISTS (SELECT 1 FROM order_codes WHERE order_id = d.order_id AND used_at IS NULL);
  IF v_has_code THEN
    IF p_code IS NULL THEN RAISE EXCEPTION 'Demandez le code de remise au client'; END IF;
    v_res := public.confirm_handover(d.order_id, p_code);
    IF NOT (v_res->>'success')::boolean THEN RETURN v_res; END IF;
    v_verified := true;
  END IF;
  UPDATE delivery_requests SET status = 'delivered', delivered_at = now(), proof_photo_path = p_photo_path,
    proof_signature_path = p_signature_path, proof_recipient_name = left(p_recipient, 120), proof_code_verified = v_verified,
    proof_location = CASE WHEN p_lat IS NOT NULL THEN jsonb_build_object('lat', p_lat, 'lng', p_lng) END
  WHERE id = d.id;
  UPDATE orders SET status = CASE WHEN status IN ('completed','cancelled') THEN status ELSE 'shipped' END,
    delivery_status = 'delivered', actual_delivery = COALESCE(actual_delivery, now()) WHERE id = d.order_id;
  RETURN jsonb_build_object('success', true, 'code_verified', v_verified, 'late', d.due_at IS NOT NULL AND now() > d.due_at);
END $$;

-- ---------------------------------------------------------------- the parcel QR also works for simple parcels
CREATE OR REPLACE FUNCTION public.scan_parcel(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l shipping_labels; o orders; d delivery_requests; pc parcels; v_uid uuid := auth.uid(); v_shop text; v_title text;
        v_base jsonb; v_dispute uuid; v_code text; v_tok text := lower(btrim(COALESCE(p_token, '')));
BEGIN
  -- Simple parcel?
  SELECT * INTO pc FROM parcels WHERE qr_token = v_tok;
  IF FOUND THEN
    SELECT * INTO d FROM delivery_requests WHERE parcel_id = pc.id AND status NOT IN ('cancelled','declined') ORDER BY created_at DESC LIMIT 1;
    v_base := jsonb_build_object('found', true, 'kind', 'parcel', 'ref', pc.ref, 'title', pc.description, 'shop', NULL, 'quantity', 1,
      'status', pc.status, 'delivery_status', COALESCE(d.status, pc.status), 'scanned_at', d.handed_over_at,
      'delivered_at', COALESCE(d.delivered_at, pc.delivered_at), 'due_at', d.due_at, 'fragile', pc.fragile);
    IF v_uid IS NULL THEN RETURN v_base || jsonb_build_object('role', 'guest'); END IF;
    IF d.id IS NOT NULL AND d.driver_id = v_uid THEN
      IF d.status = 'accepted' THEN PERFORM public._pickup_delivery(d.id, v_uid, 'qr'); SELECT * INTO d FROM delivery_requests WHERE id = d.id; END IF;
      RETURN v_base || jsonb_build_object('role', 'driver', 'delivery_status', d.status, 'delivery_id', d.id, 'due_at', d.due_at,
        'pickup_address', pc.pickup_address, 'delivery_address', pc.dropoff_address,
        'pickup_instructions', pc.pickup_instructions, 'delivery_instructions', pc.dropoff_instructions,
        'pickup', d.pickup_location, 'destination', d.delivery_location,
        -- the recipient's name and phone only once the driver has the parcel, until it is delivered
        'recipient_name', CASE WHEN d.status = 'picked_up' THEN pc.recipient_name END,
        'recipient_phone', CASE WHEN d.status = 'picked_up' THEN pc.recipient_phone END,
        'cash_to_collect', NULLIF(d.cash_to_collect, 0), 'pickup_cash', NULLIF(d.pickup_cash, 0));
    END IF;
    IF v_uid = pc.sender_id THEN
      RETURN v_base || jsonb_build_object('role', 'sender', 'parcel_id', pc.id, 'delivery_id', d.id, 'track_token', pc.track_token);
    END IF;
    RETURN v_base || jsonb_build_object('role', 'other');
  END IF;

  SELECT * INTO l FROM shipping_labels WHERE qr_token = v_tok;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT * INTO o FROM orders WHERE id = l.order_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT name INTO v_shop FROM shops WHERE owner_id = o.seller_id;
  SELECT title INTO v_title FROM products WHERE id = o.product_id;
  SELECT * INTO d FROM delivery_requests WHERE order_id = o.id AND status NOT IN ('cancelled','declined') ORDER BY created_at DESC LIMIT 1;

  v_base := jsonb_build_object('found', true, 'kind', 'order', 'ref', upper(left(o.id::text, 8)), 'shop', v_shop, 'title', v_title,
    'quantity', o.quantity, 'status', o.status, 'delivery_status', COALESCE(d.status, o.delivery_status),
    'scanned_at', l.scanned_at, 'delivered_at', COALESCE(d.delivered_at, o.actual_delivery), 'due_at', d.due_at);

  IF v_uid IS NULL THEN RETURN v_base || jsonb_build_object('role', 'guest'); END IF;

  IF d.id IS NOT NULL AND d.driver_id = v_uid THEN
    IF d.status = 'accepted' THEN PERFORM public._pickup_delivery(d.id, v_uid, 'qr'); SELECT * INTO d FROM delivery_requests WHERE id = d.id; END IF;
    RETURN v_base || jsonb_build_object('role', 'driver', 'delivery_status', d.status, 'delivery_id', d.id, 'due_at', d.due_at,
      'pickup_address', COALESCE(l.pickup_address, d.pickup_address), 'delivery_address', COALESCE(d.delivery_address, l.delivery_address),
      'pickup_instructions', l.pickup_instructions, 'delivery_instructions', l.delivery_instructions,
      'pickup', d.pickup_location, 'destination', d.delivery_location,
      'cash_to_collect', CASE WHEN o.payment_mode = 'cod' THEN COALESCE(d.cash_to_collect, o.total_price + COALESCE(d.total_delivery_price, 0)) ELSE NULLIF(d.cash_to_collect, 0) END);
  END IF;

  IF v_uid = o.buyer_id THEN
    SELECT id INTO v_dispute FROM disputes WHERE order_id = o.id AND status NOT IN ('resolved','closed','rejected') LIMIT 1;
    IF o.payment_mode = 'cod' THEN SELECT code INTO v_code FROM order_codes WHERE order_id = o.id AND used_at IS NULL; END IF;
    RETURN v_base || jsonb_build_object('role', 'buyer', 'order_id', o.id, 'payment_mode', o.payment_mode, 'delivery_id', d.id,
      'can_confirm', o.payment_mode <> 'cod' AND o.payment_status = 'paid' AND o.status IN ('pending','confirmed','processing','shipped'),
      'can_dispute', v_dispute IS NULL AND o.status NOT IN ('cancelled','refunded')
                     AND NOT (o.status = 'pending' AND o.payment_status <> 'paid')
                     AND NOT (o.status = 'completed' AND o.updated_at < now() - interval '14 days'),
      'dispute_id', v_dispute, 'handover_code', v_code);
  END IF;

  IF public.can_manage_seller(o.seller_id) THEN
    RETURN v_base || jsonb_build_object('role', 'seller', 'order_id', o.id, 'delivery_id', d.id);
  END IF;

  RETURN v_base || jsonb_build_object('role', 'other');
END $$;
REVOKE EXECUTE ON FUNCTION public.scan_parcel(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_parcel(text) TO anon, authenticated;

-- ---------------------------------------------------------------- privacy: the recipient's contact is erased 30 days after the end
CREATE OR REPLACE FUNCTION public.purge_parcel_contacts()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE parcels SET recipient_name = NULL, recipient_phone = NULL, pickup_instructions = NULL, dropoff_instructions = NULL
  WHERE status IN ('delivered','cancelled') AND COALESCE(delivered_at, cancelled_at, updated_at) < now() - interval '30 days'
    AND (recipient_phone IS NOT NULL OR recipient_name IS NOT NULL);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_parcel_contacts() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  PERFORM cron.unschedule('miyashi-parcel-retention');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN
  PERFORM cron.schedule('miyashi-parcel-retention', '53 3 * * *', 'SELECT public.purge_parcel_contacts()');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- ---------------------------------------------------------------- Lomé districts (approximate centres)
-- Without them, two addresses in Lomé fell on the same point and a parcel was priced 1 km.
INSERT INTO public.geo_cities (name, country, lat, lng)
SELECT v.name, 'TG', v.lat, v.lng FROM (VALUES
  ('Bè', 6.1370, 1.2380), ('Agoè', 6.2150, 1.2050), ('Agoè-Nyivé', 6.2150, 1.2050), ('Tokoin', 6.1500, 1.2150),
  ('Adidogomé', 6.1650, 1.1600), ('Nyékonakpoè', 6.1300, 1.2050), ('Hédzranawoé', 6.1650, 1.2400), ('Kégué', 6.1750, 1.2500),
  ('Agbalépédo', 6.1950, 1.2000), ('Totsi', 6.1800, 1.1900), ('Djidjolé', 6.1500, 1.1900), ('Avédji', 6.1900, 1.1850),
  ('Akodessewa', 6.1400, 1.2650), ('Adakpamé', 6.1500, 1.2700), ('Kodjoviakopé', 6.1250, 1.2050), ('Baguida', 6.1600, 1.3250),
  ('Légbassito', 6.2400, 1.1400), ('Sagbado', 6.2350, 1.1750), ('Zanguéra', 6.2150, 1.1500), ('Amoutivé', 6.1350, 1.2250),
  ('Hanoukopé', 6.1330, 1.2150), ('Adewui', 6.1600, 1.2050), ('Bè-Kpota', 6.1550, 1.2450), ('Aflao Gakli', 6.1750, 1.2050)
) v(name, lat, lng)
WHERE NOT EXISTS (SELECT 1 FROM public.geo_cities g WHERE lower(public.f_unaccent(g.name)) = lower(public.f_unaccent(v.name)));

-- Two addresses that still fall on the same point (same town, unknown district): count a typical town trip, not 1 km.
CREATE OR REPLACE FUNCTION public.quote_parcel(p_pickup_address text, p_dropoff_address text, p_vehicle text DEFAULT 'moto',
  p_pickup_lat double precision DEFAULT NULL, p_pickup_lng double precision DEFAULT NULL,
  p_dropoff_lat double precision DEFAULT NULL, p_dropoff_lng double precision DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE la1 double precision := p_pickup_lat; ln1 double precision := p_pickup_lng; la2 double precision := p_dropoff_lat; ln2 double precision := p_dropoff_lng;
        v_km numeric; v_exact boolean; v_night boolean; pr record; v_raw double precision;
BEGIN
  IF p_vehicle NOT IN ('moto','tricycle','voiture','camionnette') THEN RAISE EXCEPTION 'Véhicule inconnu'; END IF;
  v_exact := la1 IS NOT NULL AND la2 IS NOT NULL;
  IF la1 IS NULL THEN SELECT c.lat, c.lng INTO la1, ln1 FROM public.city_point(p_pickup_address) c; END IF;
  IF la2 IS NULL THEN SELECT c.lat, c.lng INTO la2, ln2 FROM public.city_point(p_dropoff_address) c; END IF;
  v_raw := public.km_between(la1, ln1, la2, ln2);
  IF v_raw IS NULL OR (NOT v_exact AND v_raw < 0.5 AND lower(btrim(p_pickup_address)) <> lower(btrim(p_dropoff_address))) THEN
    v_km := 5;
  ELSE
    v_km := round((v_raw * CASE WHEN v_exact THEN 1.25 ELSE 1.3 END)::numeric, 1);
  END IF;
  v_km := LEAST(GREATEST(v_km, 1), 300);
  v_night := extract(hour FROM now() AT TIME ZONE 'UTC') >= 19 OR extract(hour FROM now() AT TIME ZONE 'UTC') < 6;
  SELECT * INTO pr FROM public.calculate_delivery_price(v_km, v_night, p_vehicle);
  RETURN jsonb_build_object('distance_km', v_km, 'price', round(pr.total), 'commission', round(pr.commission), 'night', v_night,
    'exact', v_exact, 'minutes', public.delivery_minutes(v_km, p_vehicle),
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1, 'approx', p_pickup_lat IS NULL) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2, 'approx', p_dropoff_lat IS NULL) END);
END $$;
