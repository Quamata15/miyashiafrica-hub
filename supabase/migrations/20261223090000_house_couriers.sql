-- Whoever sells does not deliver: a shop (Vendeur) or a restaurant (Restaurateur) cannot also hold the Livreur space.
-- Instead it builds its own team of couriers: people registered on MIYASHI with the Livreur space (and therefore, by the
-- same rule, unable to sell), who join with the owner's team code. The owner can hand a delivery to one of them; the
-- courier still accepts it in the app, the handover code and the proof of delivery work as for any MIYASHI courier.

INSERT INTO public.role_conflicts (role_a, role_b, reason)
SELECT 'seller'::public.app_role, 'driver'::public.app_role,
  'qui vend ne livre pas : la preuve de remise du livreur libère le paiement du vendeur. Une boutique confie ses livraisons à ses propres livreurs inscrits sur MIYASHI.'
WHERE NOT EXISTS (SELECT 1 FROM public.role_conflicts c WHERE (c.role_a = 'seller' AND c.role_b = 'driver') OR (c.role_a = 'driver' AND c.role_b = 'seller'));

UPDATE public.role_conflicts SET reason = 'qui vend ne livre pas : un restaurant confie ses livraisons à ses propres livreurs inscrits sur MIYASHI, ou aux livreurs disponibles'
WHERE (role_a = 'restaurateur' AND role_b = 'driver') OR (role_a = 'driver' AND role_b = 'restaurateur');

CREATE TABLE IF NOT EXISTS public.house_couriers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  courier_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  UNIQUE (owner_id, courier_id),
  CHECK (owner_id <> courier_id)
);
CREATE INDEX IF NOT EXISTS house_couriers_courier_idx ON public.house_couriers (courier_id) WHERE status = 'active';
ALTER TABLE public.house_couriers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS house_couriers_read ON public.house_couriers;
CREATE POLICY house_couriers_read ON public.house_couriers FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IN (owner_id, courier_id));
REVOKE INSERT, UPDATE, DELETE ON public.house_couriers FROM anon, authenticated;
GRANT SELECT ON public.house_couriers TO authenticated;

CREATE TABLE IF NOT EXISTS public.house_courier_codes (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.house_courier_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.house_courier_codes FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_house_courier(p_owner uuid, p_courier uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM house_couriers WHERE owner_id = p_owner AND courier_id = p_courier AND status = 'active')
$$;
REVOKE EXECUTE ON FUNCTION public.is_house_courier(uuid, uuid) FROM PUBLIC, anon;

-- Owner side: the team code (created on first use, rotated on demand).
CREATE OR REPLACE FUNCTION public.courier_team_code(p_rotate boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_code text;
BEGIN
  PERFORM public.require_space('seller', 'restaurateur');
  IF p_rotate OR NOT EXISTS (SELECT 1 FROM house_courier_codes WHERE owner_id = auth.uid()) THEN
    LOOP
      v_code := 'L-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM house_courier_codes WHERE code = v_code);
    END LOOP;
    INSERT INTO house_courier_codes (owner_id, code) VALUES (auth.uid(), v_code)
    ON CONFLICT (owner_id) DO UPDATE SET code = EXCLUDED.code, created_at = now();
  END IF;
  SELECT code INTO v_code FROM house_courier_codes WHERE owner_id = auth.uid();
  RETURN jsonb_build_object('code', v_code);
END $$;

-- Courier side: join a team with its code. Needs the Livreur space, which already excludes selling.
CREATE OR REPLACE FUNCTION public.courier_join(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_owner uuid; v_name text;
BEGIN
  PERFORM public.require_space('driver');
  IF NOT public.hit_rate_limit('courier_join:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT owner_id INTO v_owner FROM house_courier_codes WHERE code = upper(btrim(COALESCE(p_code, '')));
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Code d''équipe inconnu'; END IF;
  IF v_owner = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas rejoindre votre propre équipe'; END IF;
  IF public.has_role(auth.uid(), 'seller') OR public.has_role(auth.uid(), 'restaurateur') THEN
    RAISE EXCEPTION 'Un compte qui vend ne peut pas livrer : fermez d''abord votre espace Vendeur ou Restaurateur.';
  END IF;
  INSERT INTO house_couriers (owner_id, courier_id) VALUES (v_owner, auth.uid())
  ON CONFLICT (owner_id, courier_id) DO UPDATE SET status = 'active', joined_at = now(), removed_at = NULL;
  v_name := COALESCE((SELECT name FROM food_places WHERE owner_id = v_owner ORDER BY created_at LIMIT 1),
                     (SELECT name FROM shops WHERE owner_id = v_owner ORDER BY created_at LIMIT 1), public.first_name_of(v_owner));
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_owner, 'team', 'Nouveau livreur dans votre équipe 🛵',
    public.first_name_of(auth.uid()) || ' a rejoint vos livreurs. Vous pouvez désormais lui confier vos livraisons.',
    jsonb_build_object('link', '/mes-livreurs'));
  RETURN jsonb_build_object('success', true, 'owner', v_name);
END $$;

-- Owner removes a courier, or a courier leaves a team.
CREATE OR REPLACE FUNCTION public.courier_team_remove(p_owner uuid, p_courier uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() NOT IN (p_owner, p_courier) THEN RAISE EXCEPTION 'Action non autorisée'; END IF;
  UPDATE house_couriers SET status = 'removed', removed_at = now() WHERE owner_id = p_owner AND courier_id = p_courier AND status = 'active';
  -- Deliveries offered to this courier and not yet accepted go back to the owner.
  UPDATE delivery_requests SET driver_id = NULL WHERE seller_id = p_owner AND driver_id = p_courier AND status = 'pending';
  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (CASE WHEN auth.uid() = p_owner THEN p_courier ELSE p_owner END, 'team', 'Équipe de livreurs',
    CASE WHEN auth.uid() = p_owner THEN 'Vous ne faites plus partie de l''équipe de ' || public.first_name_of(p_owner) || '.'
         ELSE public.first_name_of(p_courier) || ' a quitté votre équipe de livreurs.' END,
    jsonb_build_object('link', CASE WHEN auth.uid() = p_owner THEN '/dashboard?espace=livreur' ELSE '/mes-livreurs' END));
  RETURN jsonb_build_object('success', true);
END $$;

-- Both sides in one call: my couriers (owner) and the teams I deliver for (courier).
CREATE OR REPLACE FUNCTION public.courier_team() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'can_own', public.has_role(v_uid, 'seller') OR public.has_role(v_uid, 'restaurateur'),
    'is_courier', public.has_role(v_uid, 'driver'),
    'code', (SELECT code FROM house_courier_codes WHERE owner_id = v_uid),
    'couriers', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'courier_id', h.courier_id, 'name', public.first_name_of(h.courier_id), 'joined_at', h.joined_at,
        'photo_url', dp.photo_url, 'vehicle', dp.vehicle_type, 'available', COALESCE(dp.is_available, false),
        'rating', dp.average_rating, 'deliveries', COALESCE(dp.total_deliveries, 0),
        'active', (SELECT count(*) FROM delivery_requests d WHERE d.driver_id = h.courier_id AND d.status IN ('pending', 'accepted', 'picked_up')))
        ORDER BY dp.is_available DESC NULLS LAST, h.joined_at)
      FROM house_couriers h LEFT JOIN driver_profiles dp ON dp.user_id = h.courier_id
      WHERE h.owner_id = v_uid AND h.status = 'active'), '[]'::jsonb),
    'teams', COALESCE((SELECT jsonb_agg(jsonb_build_object('owner_id', h.owner_id, 'joined_at', h.joined_at,
        'name', COALESCE((SELECT name FROM food_places WHERE owner_id = h.owner_id ORDER BY created_at LIMIT 1),
                         (SELECT name FROM shops WHERE owner_id = h.owner_id ORDER BY created_at LIMIT 1), public.first_name_of(h.owner_id)))
        ORDER BY h.joined_at)
      FROM house_couriers h WHERE h.courier_id = v_uid AND h.status = 'active'), '[]'::jsonb),
    'waiting', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'order_id', d.order_id, 'parcel_id', d.parcel_id,
        'ref', public.delivery_ref(d), 'distance_km', d.distance_km, 'price', d.total_delivery_price, 'address', d.delivery_address,
        'created_at', d.created_at, 'driver_id', d.driver_id, 'driver_name', public.first_name_of(d.driver_id)) ORDER BY d.created_at)
      FROM delivery_requests d WHERE d.seller_id = v_uid AND d.status = 'pending'), '[]'::jsonb));
END $$;

-- Owner hands a pending delivery to one of their couriers; the courier accepts it like any other course.
CREATE OR REPLACE FUNCTION public.assign_house_courier(p_delivery uuid, p_courier uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d delivery_requests;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_delivery FOR UPDATE;
  IF NOT FOUND OR NOT public.can_manage_seller(d.seller_id) THEN RAISE EXCEPTION 'Livraison introuvable'; END IF;
  IF d.status <> 'pending' THEN RAISE EXCEPTION 'Cette livraison est déjà prise en charge'; END IF;
  IF p_courier IS NOT NULL AND NOT public.is_house_courier(d.seller_id, p_courier) THEN RAISE EXCEPTION 'Ce livreur ne fait pas partie de votre équipe'; END IF;
  UPDATE delivery_requests SET driver_id = p_courier WHERE id = d.id;
  IF p_courier IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_courier, 'delivery_request', 'Course confiée par votre équipe 🛵',
      public.first_name_of(d.seller_id) || ' vous confie la livraison ' || public.delivery_ref(d) || ' (' || d.distance_km || ' km). Acceptez-la pour démarrer.',
      jsonb_build_object('delivery_id', d.id, 'link', '/dashboard?espace=livreur&course=' || d.id));
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Every place that writes a courier on a delivery goes through this guard.
CREATE OR REPLACE FUNCTION public.guard_delivery_driver()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.driver_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.driver_id IS NOT DISTINCT FROM OLD.driver_id) THEN RETURN NEW; END IF;
  IF NOT public.has_role(NEW.driver_id, 'driver') THEN RAISE EXCEPTION 'Ce livreur n''est pas inscrit sur MIYASHI'; END IF;
  IF public.has_role(NEW.driver_id, 'admin') THEN RETURN NEW; END IF;
  IF NEW.driver_id = NEW.buyer_id THEN RAISE EXCEPTION 'Un livreur ne peut pas livrer une commande qu''il achète'; END IF;
  IF NEW.driver_id = NEW.seller_id THEN
    RAISE EXCEPTION 'Qui vend ne livre pas : confiez cette livraison à l''un de vos livreurs ou aux livreurs disponibles.';
  END IF;
  IF public.has_role(NEW.driver_id, 'seller') OR public.has_role(NEW.driver_id, 'restaurateur') THEN
    RAISE EXCEPTION 'Un compte qui vend ne peut pas livrer : fermez l''espace Vendeur ou Restaurateur pour reprendre les courses.';
  END IF;
  RETURN NEW;
END $function$;

-- A seller may name one of their own couriers even when that courier is not in « disponible » mode.
CREATE OR REPLACE FUNCTION public.request_driver(p_order_id uuid, p_driver_id uuid DEFAULT NULL::uuid, p_vehicle text DEFAULT NULL::text, p_distance_km numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_out boolean; o orders; v_km numeric; v_night boolean; pr record; v_id uuid; v_cash numeric := 0; v_held boolean := false; v_fee numeric; v_app numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('request_driver:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (o.buyer_id = auth.uid() OR public.can_manage_seller(o.seller_id)) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.product_id IS NULL OR COALESCE(o.fulfillment_method, 'delivery') <> 'delivery' THEN RAISE EXCEPTION 'Cette commande ne se livre pas à domicile'; END IF;
  IF o.status IN ('completed','cancelled','refunded') THEN RAISE EXCEPTION 'Commande clôturée'; END IF;
  IF o.payment_status NOT IN ('paid','cod_pending','awaiting_payment') THEN RAISE EXCEPTION 'Commande en attente de paiement'; END IF;
  IF EXISTS (SELECT 1 FROM delivery_requests WHERE order_id = o.id AND status IN ('pending','accepted','picked_up')) THEN
    RAISE EXCEPTION 'Une course est déjà en cours pour cette commande';
  END IF;
  p_vehicle := COALESCE(NULLIF(p_vehicle, ''), public.suggest_order_vehicle(o.id)->>'vehicle', 'moto');
  IF p_vehicle NOT IN ('moto','tricycle','voiture','camionnette') THEN RAISE EXCEPTION 'Véhicule inconnu'; END IF;
  IF p_driver_id IS NOT NULL THEN
    IF p_driver_id = o.buyer_id THEN RAISE EXCEPTION 'Un livreur ne peut pas livrer sa propre commande'; END IF;
    IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = p_driver_id AND (is_available OR public.is_house_courier(o.seller_id, p_driver_id))) THEN
      RAISE EXCEPTION 'Ce livreur n''est pas disponible';
    END IF;
  END IF;

  -- (GREATEST ignores NULL, so test it first: no distance given = estimate from the cities / GPS)
  v_km := CASE WHEN p_distance_km IS NULL THEN public.estimate_delivery_km(o.id) ELSE LEAST(GREATEST(p_distance_km, 1), 300) END;
  v_night := public.delivery_is_night();
  v_out := public.order_out_of_city(o.id);
  SELECT * INTO pr FROM public.delivery_tariff(v_km, p_vehicle, v_out, v_night);
  v_fee := round(pr.total);   -- one rounded amount for the debit, the record and the refund

  IF o.payment_status = 'cod_pending' THEN
    v_cash := o.total_price + COALESCE(o.buyer_fee, 0) + v_fee;
  ELSIF o.buyer_id = auth.uid() THEN
    UPDATE wallets SET balance = balance - v_fee, updated_at = now() WHERE user_id = o.buyer_id AND balance >= v_fee;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour la livraison (% FCFA) : rechargez votre portefeuille', v_fee; END IF;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (o.buyer_id, 'purchase', -v_fee, 'Livraison commande #' || left(o.id::text, 8), o.id, 'wallet', 'completed');
    v_held := true;
  ELSE
    -- Called by the seller: the buyer pays the delivery fee in the app before the handover (no cash any more).
    v_app := v_fee;
  END IF;

  INSERT INTO delivery_requests (order_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission,
    night_surcharge, surcharge_amount, total_delivery_price, delivery_address, cash_to_collect, fee_held, app_to_collect)
  VALUES (o.id, p_driver_id, o.buyer_id, o.seller_id, 'pending', p_vehicle, v_km, pr.base_price, round(pr.commission),
    v_night, pr.surcharge, v_fee, o.shipping_address, round(v_cash), v_held, round(v_app))
  RETURNING id INTO v_id;

  IF p_driver_id IS NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT dp.user_id, 'delivery_request', 'Nouvelle course disponible 🚚',
      'Course de ' || v_km || ' km' || CASE WHEN v_cash > 0 THEN ' · paiement à la livraison : ' || round(v_cash) || ' FCFA à encaisser' ELSE '' END,
      jsonb_build_object('delivery_id', v_id, 'order_id', o.id)
    FROM driver_profiles dp WHERE dp.is_available AND dp.user_id NOT IN (o.buyer_id, o.seller_id) LIMIT 200;
  ELSE
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_driver_id, 'delivery_request', 'Une course vous est confiée 🚚',
      'Course de ' || v_km || ' km pour la commande #' || left(o.id::text, 8) || '. Acceptez-la pour démarrer.',
      jsonb_build_object('delivery_id', v_id, 'order_id', o.id, 'link', '/dashboard?espace=livreur&course=' || v_id));
  END IF;
  RETURN jsonb_build_object('success', true, 'delivery_id', v_id, 'price', v_fee, 'distance_km', v_km, 'cash_to_collect', round(v_cash), 'app_to_collect', round(v_app), 'vehicle', p_vehicle, 'out_of_city', v_out);
END $function$;

-- A courier a delivery was handed to can accept it without switching to « disponible ».
CREATE OR REPLACE FUNCTION public.accept_delivery(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d delivery_requests; v_owed numeric; v_ref text; v_name text;
BEGIN
  PERFORM public.require_space('driver');
  IF NOT public.hit_rate_limit('accept_delivery:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR d.status <> 'pending' OR (d.driver_id IS NOT NULL AND d.driver_id IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'Cette course n''est plus disponible'; END IF;
  IF d.buyer_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas livrer votre propre envoi'; END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Terminez votre inscription de livreur pour accepter une course';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid() AND photo_url IS NOT NULL) THEN
    RAISE EXCEPTION 'Ajoutez votre photo de livreur (obligatoire) avant d''accepter une course';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid() AND (is_available OR d.driver_id = auth.uid())) THEN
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
END $function$;
UPDATE public.role_conflicts SET reason = rtrim(reason, '.') WHERE reason LIKE '%.';
