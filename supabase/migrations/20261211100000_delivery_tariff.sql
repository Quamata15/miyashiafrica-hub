-- Delivery tariff: per km by vehicle (moto 250 F/km in town, of which 50 F for MIYASHI), doubled when
-- the trip leaves the city; editable by admins. Products get a delivery format and weight, and the
-- platform suggests the right vehicle for a purchase (weight, volume, length, quantity).

-- 1. Tariffs by vehicle, with what each vehicle can carry
CREATE TABLE IF NOT EXISTS public.delivery_tariffs (
  vehicle text PRIMARY KEY CHECK (vehicle IN ('moto','tricycle','voiture','camionnette')),
  label text NOT NULL,
  per_km numeric NOT NULL CHECK (per_km > 0 AND per_km <= 100000),
  platform_per_km numeric NOT NULL CHECK (platform_per_km >= 0),
  max_kg numeric NOT NULL CHECK (max_kg > 0),
  max_liters numeric NOT NULL CHECK (max_liters > 0),
  max_length_cm numeric NOT NULL CHECK (max_length_cm > 0),
  sort int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (platform_per_km < per_km)
);
ALTER TABLE public.delivery_tariffs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tariffs readable by all" ON public.delivery_tariffs;
CREATE POLICY "Tariffs readable by all" ON public.delivery_tariffs FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins edit tariffs" ON public.delivery_tariffs;
CREATE POLICY "Admins edit tariffs" ON public.delivery_tariffs FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.delivery_tariffs TO anon, authenticated;
GRANT UPDATE ON public.delivery_tariffs TO authenticated;

INSERT INTO public.delivery_tariffs (vehicle, label, per_km, platform_per_km, max_kg, max_liters, max_length_cm, sort) VALUES
  ('moto',        'Moto',        250,  50,   25,   80,  80, 1),
  ('tricycle',    'Tricycle',    450,  90,  500, 2000, 200, 2),
  ('voiture',     'Voiture',     700, 140,  200,  800, 150, 3),
  ('camionnette', 'Camionnette', 900, 180, 1500, 8000, 350, 4)
ON CONFLICT (vehicle) DO NOTHING;

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('delivery_out_of_city_multiplier', '2', 'Livraison qui sort de la ville : prix au km multiplié par'),
  ('delivery_night_surcharge_pct', '0', 'Majoration de nuit (19 h - 6 h), en %')
ON CONFLICT (key) DO NOTHING;

-- 2. The price of a trip
DROP FUNCTION IF EXISTS public.calculate_delivery_price(numeric, boolean);
CREATE OR REPLACE FUNCTION public.delivery_tariff(p_km numeric, p_vehicle text, p_out_of_city boolean DEFAULT false, p_night boolean DEFAULT false)
RETURNS TABLE(base_price numeric, commission numeric, surcharge numeric, total numeric, per_km numeric, multiplier numeric)
LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE t delivery_tariffs; v_mult numeric := 1; v_night numeric := 0;
BEGIN
  IF p_km IS NULL OR p_km < 0 OR p_km > 10000 THEN RAISE EXCEPTION 'Distance invalide'; END IF;
  SELECT * INTO t FROM delivery_tariffs WHERE vehicle = COALESCE(p_vehicle, 'moto');
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule inconnu : %', p_vehicle; END IF;
  IF p_out_of_city THEN v_mult := GREATEST(1, COALESCE((public.setting('delivery_out_of_city_multiplier') #>> '{}')::numeric, 2)); END IF;
  IF p_night THEN v_night := GREATEST(0, COALESCE((public.setting('delivery_night_surcharge_pct') #>> '{}')::numeric, 0)); END IF;
  base_price := p_km * t.per_km * v_mult;
  surcharge := base_price * v_night / 100;
  total := base_price + surcharge;
  commission := total * t.platform_per_km / t.per_km;   -- MIYASHI keeps the same share of every franc
  per_km := t.per_km * v_mult;
  multiplier := v_mult;
  RETURN NEXT;
END $$;

-- Kept for older callers: a trip inside the city.
CREATE OR REPLACE FUNCTION public.calculate_delivery_price(p_distance_km numeric, p_is_night boolean DEFAULT false, p_vehicle_type text DEFAULT 'moto')
RETURNS TABLE(base_price numeric, commission numeric, surcharge numeric, total numeric)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT t.base_price, t.commission, t.surcharge, t.total FROM public.delivery_tariff(p_distance_km, p_vehicle_type, false, p_is_night) t
$$;

-- 3. In town or out of town
-- The city of a place: a known city named in the text, otherwise the nearest known city within 25 km of the GPS point.
CREATE OR REPLACE FUNCTION public.geo_city_of(p_text text, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
RETURNS int LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE part text; v_id int;
BEGIN
  IF COALESCE(btrim(p_text), '') <> '' THEN
    FOREACH part IN ARRAY string_to_array(p_text, ',') LOOP
      SELECT c.id INTO v_id FROM geo_cities c WHERE c.key = lower(public.f_unaccent(btrim(part))) LIMIT 1;
      IF v_id IS NOT NULL THEN RETURN v_id; END IF;
    END LOOP;
    SELECT c.id INTO v_id FROM geo_cities c
    WHERE position(' ' || c.key || ' ' IN ' ' || regexp_replace(lower(public.f_unaccent(p_text)), '[^a-z0-9''-]+', ' ', 'g') || ' ') > 0
    ORDER BY length(c.key) DESC LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;
  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
    SELECT c.id INTO v_id FROM geo_cities c
    WHERE public.km_between(p_lat, p_lng, c.lat, c.lng) <= 25
    ORDER BY public.km_between(p_lat, p_lng, c.lat, c.lng) LIMIT 1;
  END IF;
  RETURN v_id;
END $$;

-- Two places are in the same city when they name the same city or neighbourhood, or two places of the
-- same agglomeration (centres within 18 km, same country: Bè, Agoè and Baguida are all Lomé).
-- When a city is unknown, the trip leaves the city if the two points are more than 20 km apart.
CREATE OR REPLACE FUNCTION public.delivery_out_of_city(t1 text, la1 double precision, ln1 double precision, t2 text, la2 double precision, ln2 double precision)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE c1 geo_cities; c2 geo_cities; d double precision;
BEGIN
  SELECT * INTO c1 FROM geo_cities WHERE id = public.geo_city_of(t1, la1, ln1);
  SELECT * INTO c2 FROM geo_cities WHERE id = public.geo_city_of(t2, la2, ln2);
  IF c1.id IS NOT NULL AND c2.id IS NOT NULL THEN
    RETURN NOT (c1.id = c2.id OR (c1.country = c2.country AND public.km_between(c1.lat, c1.lng, c2.lat, c2.lng) <= 18));
  END IF;
  d := public.km_between(la1, ln1, la2, ln2);
  RETURN COALESCE(d > 20, false);
END $$;

-- An order: from the shop (or the seller's city) to the delivery address.
CREATE OR REPLACE FUNCTION public.order_out_of_city(p_order_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o orders; s shops; a addresses;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = o.seller_id;
  IF o.address_id IS NOT NULL THEN SELECT * INTO a FROM addresses WHERE id = o.address_id; END IF;
  RETURN public.delivery_out_of_city(
    COALESCE(s.city, (SELECT location FROM products WHERE id = o.product_id), (SELECT location FROM profiles WHERE user_id = o.seller_id)), s.lat, s.lng,
    COALESCE(concat_ws(', ', a.district, a.city), o.shipping_address), a.lat, a.lng);
END $$;
REVOKE EXECUTE ON FUNCTION public.order_out_of_city(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_out_of_city(uuid) TO authenticated;

-- 4. Products: delivery format and weight
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS ship_size text CHECK (ship_size IN ('enveloppe','petit','moyen','grand','encombrant'));
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS weight_kg numeric CHECK (weight_kg > 0 AND weight_kg <= 5000);

-- Format of a product: the seller's choice, otherwise a typical one for its category.
CREATE OR REPLACE FUNCTION public.ship_size_of(p_size text, p_category uuid)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(p_size, CASE (SELECT c.name FROM categories c WHERE c.id = p_category)
    WHEN 'Maison & Déco' THEN 'moyen' WHEN 'Artisanat' THEN 'moyen' WHEN 'Agriculture' THEN 'moyen'
    WHEN 'Véhicules & Pièces' THEN 'grand' ELSE 'petit' END)
$$;

-- Weight (kg), volume (litres) and longest side (cm) of one unit of each format.
CREATE OR REPLACE FUNCTION public.ship_size_specs(p_size text, OUT kg numeric, OUT liters numeric, OUT length_cm numeric)
LANGUAGE sql IMMUTABLE AS $$
  SELECT v.kg, v.l, v.cm FROM (VALUES ('enveloppe', 0.2, 1, 35), ('petit', 1.5, 10, 40), ('moyen', 6, 40, 60),
    ('grand', 20, 150, 120), ('encombrant', 60, 700, 200)) v(s, kg, l, cm) WHERE v.s = COALESCE(p_size, 'petit')
$$;

-- 5. The vehicle a purchase needs: the cheapest one that carries the total weight and volume and the
-- longest item. p_items: [{"product_id": "...", "quantity": 2}, ...]
CREATE OR REPLACE FUNCTION public.suggest_delivery_vehicle(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE it jsonb; p products; q int; sp record; v_kg numeric := 0; v_l numeric := 0; v_len numeric := 0; v_n int := 0; t delivery_tariffs; v_fits boolean := true;
BEGIN
  FOR it IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO p FROM products WHERE id = (it->>'product_id')::uuid;
    CONTINUE WHEN NOT FOUND;
    q := LEAST(GREATEST(COALESCE((it->>'quantity')::int, 1), 1), 10000);
    SELECT * INTO sp FROM public.ship_size_specs(public.ship_size_of(p.ship_size, p.category_id));
    v_kg := v_kg + COALESCE(p.weight_kg, sp.kg) * q;
    v_l := v_l + sp.liters * q;
    v_len := GREATEST(v_len, sp.length_cm);
    v_n := v_n + q;
  END LOOP;
  SELECT * INTO t FROM delivery_tariffs WHERE v_kg <= max_kg AND v_l <= max_liters AND v_len <= max_length_cm ORDER BY per_km, sort LIMIT 1;
  IF NOT FOUND THEN
    v_fits := false;
    SELECT * INTO t FROM delivery_tariffs ORDER BY max_kg DESC, max_liters DESC LIMIT 1;
  END IF;
  RETURN jsonb_build_object('vehicle', COALESCE(t.vehicle, 'moto'), 'label', t.label, 'kg', round(v_kg, 1), 'liters', round(v_l), 'items', v_n,
    'fits', v_fits,
    'reason', CASE WHEN v_n = 0 THEN 'Petit colis'
      ELSE v_n || ' article' || CASE WHEN v_n > 1 THEN 's' ELSE '' END || ', environ ' || replace(trim_scale(round(v_kg, 1))::text, '.', ',') || ' kg et ' || round(v_l) || ' L'
        || CASE WHEN NOT v_fits THEN ' : plusieurs voyages peuvent être nécessaires' ELSE '' END END);
END $$;
GRANT EXECUTE ON FUNCTION public.suggest_delivery_vehicle(jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.suggest_order_vehicle(p_order_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.suggest_delivery_vehicle(jsonb_build_array(jsonb_build_object('product_id', o.product_id, 'quantity', o.quantity)))
  FROM orders o WHERE o.id = p_order_id AND (auth.role() = 'service_role' OR auth.uid() IN (o.buyer_id, o.seller_id) OR public.has_role(auth.uid(), 'admin'))
$$;
REVOKE EXECUTE ON FUNCTION public.suggest_order_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suggest_order_vehicle(uuid) TO authenticated;

-- 6. Quotes
-- Purchase: shop -> buyer's address. Suggests the vehicle from the items and prices every vehicle.
DROP FUNCTION IF EXISTS public.quote_delivery(uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.quote_delivery(p_seller_id uuid, p_address_id uuid, p_vehicle text DEFAULT NULL, p_items jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s shops; a addresses; la1 double precision; ln1 double precision; la2 double precision; ln2 double precision; d double precision;
  km numeric; pr record; v_gps boolean; v_out boolean; v_night boolean; v_sug jsonb; v_vehicle text; v_from text; v_opts jsonb;
BEGIN
  SELECT * INTO a FROM addresses WHERE id = p_address_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Adresse introuvable'; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = p_seller_id;
  v_from := COALESCE(s.city, (SELECT location FROM profiles WHERE user_id = p_seller_id));
  la1 := s.lat; ln1 := s.lng;
  IF la1 IS NULL THEN SELECT c.lat, c.lng INTO la1, ln1 FROM public.city_point(v_from) c; END IF;
  la2 := a.lat; ln2 := a.lng;
  IF la2 IS NULL THEN SELECT c.lat, c.lng INTO la2, ln2 FROM public.city_point(concat_ws(', ', a.district, a.city)) c; END IF;
  v_gps := s.lat IS NOT NULL AND a.lat IS NOT NULL;
  d := public.km_between(la1, ln1, la2, ln2);
  km := CASE WHEN d IS NULL THEN 5 ELSE GREATEST(2, round((d * CASE WHEN v_gps THEN 1.25 ELSE 1.3 END)::numeric, 1)) END;
  v_out := public.delivery_out_of_city(v_from, s.lat, s.lng, concat_ws(', ', a.district, a.city), a.lat, a.lng);
  v_night := extract(hour FROM now() AT TIME ZONE 'UTC') >= 19 OR extract(hour FROM now() AT TIME ZONE 'UTC') < 6;
  v_sug := CASE WHEN p_items IS NOT NULL THEN public.suggest_delivery_vehicle(p_items) END;
  v_vehicle := COALESCE(NULLIF(p_vehicle, ''), v_sug->>'vehicle', 'moto');
  SELECT * INTO pr FROM public.delivery_tariff(km, v_vehicle, v_out, v_night);
  SELECT jsonb_agg(jsonb_build_object('vehicle', t.vehicle, 'label', t.label, 'price', round(x.total), 'per_km', x.per_km) ORDER BY t.sort)
    INTO v_opts FROM delivery_tariffs t CROSS JOIN LATERAL public.delivery_tariff(km, t.vehicle, v_out, v_night) x;
  RETURN jsonb_build_object('distance_km', km, 'price', round(pr.total), 'precise', v_gps, 'vehicle', v_vehicle,
    'per_km', pr.per_km, 'out_of_city', v_out, 'suggestion', v_sug, 'options', v_opts);
END $$;
GRANT EXECUTE ON FUNCTION public.quote_delivery(uuid, uuid, text, jsonb) TO authenticated;

-- Parcel: same tariff, out of town when the two addresses are in different cities.
CREATE OR REPLACE FUNCTION public.quote_parcel(p_pickup_address text, p_dropoff_address text, p_vehicle text DEFAULT 'moto'::text, p_pickup_lat double precision DEFAULT NULL::double precision, p_pickup_lng double precision DEFAULT NULL::double precision, p_dropoff_lat double precision DEFAULT NULL::double precision, p_dropoff_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE la1 double precision := p_pickup_lat; ln1 double precision := p_pickup_lng; la2 double precision := p_dropoff_lat; ln2 double precision := p_dropoff_lng;
        v_km numeric; v_exact boolean; v_night boolean; pr record; v_raw double precision; v_out boolean;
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
  v_out := public.delivery_out_of_city(p_pickup_address, p_pickup_lat, p_pickup_lng, p_dropoff_address, p_dropoff_lat, p_dropoff_lng);
  v_night := extract(hour FROM now() AT TIME ZONE 'UTC') >= 19 OR extract(hour FROM now() AT TIME ZONE 'UTC') < 6;
  SELECT * INTO pr FROM public.delivery_tariff(v_km, p_vehicle, v_out, v_night);
  RETURN jsonb_build_object('distance_km', v_km, 'price', round(pr.total), 'commission', round(pr.commission), 'night', v_night,
    'exact', v_exact, 'minutes', public.delivery_minutes(v_km, p_vehicle), 'out_of_city', v_out, 'per_km', pr.per_km,
    'pickup', CASE WHEN la1 IS NOT NULL THEN jsonb_build_object('lat', la1, 'lng', ln1, 'approx', p_pickup_lat IS NULL) END,
    'dropoff', CASE WHEN la2 IS NOT NULL THEN jsonb_build_object('lat', la2, 'lng', ln2, 'approx', p_dropoff_lat IS NULL) END);
END $function$;

-- 7. Parcels and driver requests use the new tariff (out of town, vehicle suggested when none is chosen)
CREATE OR REPLACE FUNCTION public.create_parcel(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  FROM public.delivery_tariff((q->>'distance_km')::numeric, v_vehicle, COALESCE((q->>'out_of_city')::boolean, false), (q->>'night')::boolean) pr
  RETURNING id INTO v_did;

  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT dp.user_id, 'delivery_request', 'Nouveau colis à livrer 📦',
    'Colis ' || (q->>'distance_km') || ' km · ' || round(v_price) || ' FCFA' ||
    CASE v_payer WHEN 'cash_sender' THEN ' (espèces au retrait)' WHEN 'cash_recipient' THEN ' (espèces à la livraison)' ELSE '' END,
    jsonb_build_object('delivery_id', v_did, 'parcel_id', v_id)
  FROM driver_profiles dp WHERE dp.is_available AND dp.photo_url IS NOT NULL AND dp.user_id <> v_uid LIMIT 200;

  RETURN jsonb_build_object('success', true, 'parcel_id', v_id, 'ref', v_ref, 'delivery_id', v_did, 'price', v_price,
    'distance_km', q->'distance_km', 'handover_code', v_code, 'track_token', v_track);
END $function$;

CREATE OR REPLACE FUNCTION public.request_driver(p_order_id uuid, p_driver_id uuid DEFAULT NULL::uuid, p_vehicle text DEFAULT NULL::text, p_distance_km numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_out boolean; o orders; v_km numeric; v_night boolean; pr record; v_id uuid; v_cash numeric := 0; v_held boolean := false; v_fee numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('request_driver:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (o.buyer_id = auth.uid() OR public.can_manage_seller(o.seller_id)) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.product_id IS NULL OR COALESCE(o.fulfillment_method, 'delivery') <> 'delivery' THEN RAISE EXCEPTION 'Cette commande ne se livre pas à domicile'; END IF;
  IF o.status IN ('completed','cancelled','refunded') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
  IF o.payment_status NOT IN ('paid','cod_pending') THEN RAISE EXCEPTION 'Commande en attente de paiement'; END IF;
  IF EXISTS (SELECT 1 FROM delivery_requests WHERE order_id = o.id AND status IN ('pending','accepted','picked_up')) THEN
    RAISE EXCEPTION 'Une course est déjà en cours pour cette commande';
  END IF;
  p_vehicle := COALESCE(NULLIF(p_vehicle, ''), public.suggest_order_vehicle(o.id)->>'vehicle', 'moto');
  IF p_vehicle NOT IN ('moto','tricycle','voiture','camionnette') THEN RAISE EXCEPTION 'Véhicule inconnu'; END IF;
  IF p_driver_id IS NOT NULL THEN
    IF p_driver_id = o.buyer_id THEN RAISE EXCEPTION 'Un livreur ne peut pas livrer sa propre commande'; END IF;
    IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = p_driver_id AND (is_available OR p_driver_id = o.seller_id)) THEN
      RAISE EXCEPTION 'Ce livreur n''est pas disponible';
    END IF;
  END IF;

  -- (GREATEST ignores NULL, so test it first: no distance given = estimate from the cities / GPS)
  v_km := CASE WHEN p_distance_km IS NULL THEN public.estimate_delivery_km(o.id) ELSE LEAST(GREATEST(p_distance_km, 1), 300) END;
  v_night := extract(hour FROM now() AT TIME ZONE 'UTC') >= 19 OR extract(hour FROM now() AT TIME ZONE 'UTC') < 6;
  v_out := public.order_out_of_city(o.id);
  SELECT * INTO pr FROM public.delivery_tariff(v_km, p_vehicle, v_out, v_night);
  v_fee := round(pr.total);   -- one rounded amount for the debit, the record and the refund

  IF o.payment_status = 'cod_pending' THEN
    v_cash := o.total_price + v_fee;
  ELSIF o.buyer_id = auth.uid() THEN
    UPDATE wallets SET balance = balance - v_fee, updated_at = now() WHERE user_id = o.buyer_id AND balance >= v_fee;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour la livraison (% FCFA) : rechargez votre portefeuille', v_fee; END IF;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (o.buyer_id, 'purchase', -v_fee, 'Livraison commande #' || left(o.id::text, 8), o.id, 'wallet', 'completed');
    v_held := true;
  ELSE
    -- Called by the seller on a prepaid order: the buyer pays only the delivery fee, in cash, to the driver.
    v_cash := v_fee;
  END IF;

  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, delivery_address, cash_to_collect, fee_held)
  VALUES (o.id, p_driver_id, o.buyer_id, o.seller_id, 'pending', p_vehicle, v_km, pr.base_price, round(pr.commission),
    v_night, pr.surcharge, v_fee, o.shipping_address, round(v_cash), v_held)
  RETURNING id INTO v_id;

  IF p_driver_id IS NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT dp.user_id, 'delivery_request', 'Nouvelle course disponible 🚚',
      'Course de ' || v_km || ' km' || CASE WHEN v_cash > 0 THEN ' · paiement à la livraison : ' || round(v_cash) || ' FCFA à encaisser' ELSE '' END,
      jsonb_build_object('delivery_id', v_id, 'order_id', o.id)
    FROM driver_profiles dp WHERE dp.is_available AND dp.user_id NOT IN (o.buyer_id) LIMIT 200;
  END IF;
  RETURN jsonb_build_object('success', true, 'delivery_id', v_id, 'price', v_fee, 'distance_km', v_km, 'cash_to_collect', round(v_cash), 'vehicle', p_vehicle, 'out_of_city', v_out);
END $function$;

-- Admins: the tariffs appear on the overview of delivery settings
NOTIFY pgrst, 'reload schema';

-- FAQ: new delivery tariff
UPDATE public.faq_items SET answer = 'Au kilomètre, selon le véhicule. Dans la même ville (du vendeur ou de l''expéditeur jusqu''à l''acheteur ou au destinataire) : Moto 250 F/km, Tricycle 450 F/km, Voiture 700 F/km, Camionnette 900 F/km, dont 20 % pour MIYASHI (50 F/km à moto). Si le trajet sort de la ville, le prix au kilomètre est multiplié par 2. Le véhicule conseillé dépend du format, du poids et de la quantité de vos articles, et le prix exact s''affiche avant de commander.'
WHERE question = 'Comment sont calculés les frais de livraison ?';
