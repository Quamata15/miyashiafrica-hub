-- Night surcharge (19 h - 6 h): 50 % on a trip inside the city, 85 % on a trip that leaves it.
-- Both rates are admin settings. Night is read on West African time (Lomé, UTC+0).

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('delivery_night_surcharge_out_pct', '85', 'Majoration de nuit (19 h - 6 h) hors de la ville, en %')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, description = EXCLUDED.description;
UPDATE public.platform_settings SET value = '50', description = 'Majoration de nuit (19 h - 6 h) en ville, en %', updated_at = now()
WHERE key = 'delivery_night_surcharge_pct';

CREATE OR REPLACE FUNCTION public.delivery_is_night(p_at timestamptz DEFAULT now())
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT extract(hour FROM p_at AT TIME ZONE 'Africa/Lome') >= 19 OR extract(hour FROM p_at AT TIME ZONE 'Africa/Lome') < 6
$$;

CREATE OR REPLACE FUNCTION public.delivery_night_pct(p_out_of_city boolean)
RETURNS numeric LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT GREATEST(0, LEAST(300, COALESCE((public.setting(CASE WHEN p_out_of_city THEN 'delivery_night_surcharge_out_pct' ELSE 'delivery_night_surcharge_pct' END) #>> '{}')::numeric,
    CASE WHEN p_out_of_city THEN 85 ELSE 50 END)))
$$;

CREATE OR REPLACE FUNCTION public.delivery_tariff(p_km numeric, p_vehicle text, p_out_of_city boolean DEFAULT false, p_night boolean DEFAULT false)
RETURNS TABLE(base_price numeric, commission numeric, surcharge numeric, total numeric, per_km numeric, multiplier numeric)
LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE t delivery_tariffs; v_mult numeric := 1; v_night numeric := 0;
BEGIN
  IF p_km IS NULL OR p_km < 0 OR p_km > 10000 THEN RAISE EXCEPTION 'Distance invalide'; END IF;
  SELECT * INTO t FROM delivery_tariffs WHERE vehicle = COALESCE(p_vehicle, 'moto');
  IF NOT FOUND THEN RAISE EXCEPTION 'Véhicule inconnu : %', p_vehicle; END IF;
  IF p_out_of_city THEN v_mult := GREATEST(1, COALESCE((public.setting('delivery_out_of_city_multiplier') #>> '{}')::numeric, 2)); END IF;
  IF p_night THEN v_night := public.delivery_night_pct(COALESCE(p_out_of_city, false)); END IF;
  base_price := p_km * t.per_km * v_mult;
  surcharge := base_price * v_night / 100;
  total := base_price + surcharge;
  commission := total * t.platform_per_km / t.per_km;   -- MIYASHI keeps the same share of every franc
  per_km := t.per_km * v_mult;
  multiplier := v_mult;
  RETURN NEXT;
END $$;

-- Purchase: shop -> buyer's address. Suggests the vehicle from the items and prices every vehicle.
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
  v_night := public.delivery_is_night();
  v_sug := CASE WHEN p_items IS NOT NULL THEN public.suggest_delivery_vehicle(p_items) END;
  v_vehicle := COALESCE(NULLIF(p_vehicle, ''), v_sug->>'vehicle', 'moto');
  SELECT * INTO pr FROM public.delivery_tariff(km, v_vehicle, v_out, v_night);
  SELECT jsonb_agg(jsonb_build_object('vehicle', t.vehicle, 'label', t.label, 'price', round(x.total), 'per_km', x.per_km) ORDER BY t.sort)
    INTO v_opts FROM delivery_tariffs t CROSS JOIN LATERAL public.delivery_tariff(km, t.vehicle, v_out, v_night) x;
  RETURN jsonb_build_object('distance_km', km, 'price', round(pr.total), 'precise', v_gps, 'vehicle', v_vehicle,
    'per_km', pr.per_km, 'out_of_city', v_out, 'night', v_night, 'night_pct', CASE WHEN v_night THEN public.delivery_night_pct(v_out) ELSE 0 END, 'suggestion', v_sug, 'options', v_opts);
END $$;
GRANT EXECUTE ON FUNCTION public.quote_delivery(uuid, uuid, text, jsonb) TO authenticated;
