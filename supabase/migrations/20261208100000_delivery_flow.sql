-- Deliveries really start:
--   * a course is opened automatically when the seller confirms a home-delivery order (before, only the
--     buyer could call a driver, so most orders never reached a driver), and the seller can call one;
--   * accepting a course moves the order to "processing", picking the parcel up moves it to "shipped";
--   * prepaid order called by the seller: the buyer pays the delivery fee in cash to the driver.

CREATE OR REPLACE FUNCTION public.request_driver(p_order_id uuid, p_driver_id uuid DEFAULT NULL, p_vehicle text DEFAULT 'moto', p_distance_km numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; v_km numeric; v_night boolean; pr record; v_id uuid; v_cash numeric := 0; v_held boolean := false; v_fee numeric;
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
  SELECT * INTO pr FROM public.calculate_delivery_price(v_km, v_night, p_vehicle);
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
  RETURN jsonb_build_object('success', true, 'delivery_id', v_id, 'price', v_fee, 'distance_km', v_km, 'cash_to_collect', round(v_cash));
END $$;
REVOKE EXECUTE ON FUNCTION public.request_driver(uuid, uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_driver(uuid, uuid, text, numeric) TO authenticated;

-- Open a course when the seller confirms a home-delivery order that has none.
CREATE OR REPLACE FUNCTION public.open_delivery_on_confirm() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('confirmed','processing') AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.product_id IS NOT NULL AND COALESCE(NEW.fulfillment_method, 'delivery') = 'delivery'
     AND NEW.payment_status IN ('paid','cod_pending')
     AND NOT EXISTS (SELECT 1 FROM delivery_requests WHERE order_id = NEW.id AND status IN ('pending','accepted','picked_up','delivered')) THEN
    BEGIN
      PERFORM public.request_driver(NEW.id, NULL, 'moto', NULL);
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (NEW.seller_id, 'delivery', 'Livreur à appeler',
        'Appelez un livreur pour la commande #' || upper(left(NEW.id::text, 8)) || ' depuis vos commandes.', jsonb_build_object('order_id', NEW.id));
    END;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS open_delivery_on_confirm ON public.orders;
CREATE TRIGGER open_delivery_on_confirm AFTER UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.open_delivery_on_confirm();
REVOKE EXECUTE ON FUNCTION public.open_delivery_on_confirm() FROM PUBLIC, anon, authenticated;

-- Accept: the order follows.
CREATE OR REPLACE FUNCTION public.accept_delivery(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests; v_owed numeric;
BEGIN
  PERFORM public.require_space('driver');
  IF NOT public.hit_rate_limit('accept_delivery:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de tentatives, réessayez plus tard'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR d.status <> 'pending' OR (d.driver_id IS NOT NULL AND d.driver_id <> auth.uid()) THEN RAISE EXCEPTION 'Cette course n''est plus disponible'; END IF;
  IF d.buyer_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas livrer votre propre achat'; END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Terminez votre inscription de livreur pour accepter une course';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = auth.uid() AND (is_available OR auth.uid() = d.seller_id)) THEN
    RAISE EXCEPTION 'Passez en mode disponible pour accepter une course';
  END IF;
  IF d.cash_to_collect > 0 AND auth.uid() <> d.seller_id THEN
    SELECT COALESCE(commission_balance, 0) INTO v_owed FROM driver_profiles WHERE user_id = auth.uid();
    IF v_owed > 150000 THEN RAISE EXCEPTION 'Reversez d''abord l''argent déjà encaissé (% FCFA) avant une nouvelle course en espèces', round(v_owed); END IF;
  END IF;
  UPDATE delivery_requests SET driver_id = auth.uid(), status = 'accepted', accepted_at = now() WHERE id = p_id;
  UPDATE orders SET status = CASE WHEN status IN ('pending','confirmed') THEN 'processing' ELSE status END, delivery_status = 'assigned'
  WHERE id = d.order_id AND status NOT IN ('completed','cancelled','refunded');
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.buyer_id, 'delivery', 'Livreur trouvé',
    'Un livreur a accepté votre livraison' || CASE WHEN d.cash_to_collect > 0 THEN ' : vous payez ' || round(d.cash_to_collect) || ' FCFA à la remise, contre votre code.' ELSE '.' END,
    jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id));
  IF d.seller_id <> auth.uid() THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.seller_id, 'delivery', 'Livreur en route 🛵',
      'Un livreur vient chercher la commande #' || upper(left(d.order_id::text, 8)) || '. Préparez le colis avec son bordereau QR.',
      jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id));
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Pick-up ("Récupéré", or the driver scans the parcel QR): the order is shipped.
CREATE OR REPLACE FUNCTION public.start_delivery(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d delivery_requests;
BEGIN
  SELECT * INTO d FROM delivery_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR d.driver_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF d.status = 'picked_up' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF d.status <> 'accepted' THEN RAISE EXCEPTION 'Acceptez d''abord la course'; END IF;
  UPDATE delivery_requests SET status = 'picked_up', picked_up_at = now() WHERE id = d.id;
  UPDATE orders SET status = CASE WHEN status IN ('pending','confirmed','processing') THEN 'shipped' ELSE status END, delivery_status = 'in_transit'
  WHERE id = d.order_id AND status NOT IN ('completed','cancelled','refunded');
  UPDATE shipping_labels SET scanned_at = COALESCE(scanned_at, now()), label_status = 'scanned', delivery_request_id = d.id WHERE order_id = d.order_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.buyer_id, 'delivery', 'Colis en route 🛵',
    'Le livreur a récupéré votre commande #' || upper(left(d.order_id::text, 8)) || '. À la réception, scannez le QR du colis pour valider.',
    jsonb_build_object('delivery_id', d.id, 'order_id', d.order_id));
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.start_delivery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_delivery(uuid) TO authenticated;
