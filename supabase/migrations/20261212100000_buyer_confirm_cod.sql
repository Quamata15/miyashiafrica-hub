-- The buyer who scans the parcel QR can always validate the reception, also for cash on delivery
-- ("received and paid the driver", same effect as giving the hand-over code to the driver).

-- Settles a hand-over once it is proven (code given to the driver, or the buyer confirming on the parcel page).
-- Cash on delivery: the order is completed and paid, the seller credited, the driver owes the cash.
CREATE OR REPLACE FUNCTION public._settle_handover(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE o orders; d delivery_requests; v_driver uuid; v_comm numeric;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order_id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  v_driver := d.driver_id;
  -- Never twice: a cash-on-delivery order already completed is already settled.
  IF o.payment_mode = 'cod' AND o.status = 'completed' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  UPDATE order_codes SET used_at = now() WHERE order_id = p_order_id;

  IF o.payment_mode = 'cod' THEN
    v_comm := public.platform_fee(o.seller_id, CASE WHEN o.product_id IS NOT NULL THEN 'product' ELSE 'service' END, o.total_price);
    UPDATE orders SET status = 'completed', payment_status = 'paid', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id;
    UPDATE payments SET status = 'completed' WHERE order_id = o.id;
    INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
    IF v_driver IS NOT NULL AND v_driver <> o.seller_id THEN
      UPDATE wallets SET balance = balance + (o.total_price - v_comm), total_earned = total_earned + (o.total_price - v_comm), updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'escrow_release', o.total_price - v_comm, 'Vente payée à la livraison #' || left(o.id::text, 8), o.id, 'completed');
      UPDATE driver_profiles SET commission_balance = COALESCE(commission_balance, 0) + o.total_price + COALESCE(d.commission, 0) WHERE user_id = v_driver;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_driver, 'delivery', 'Espèces à reverser',
        'Vous avez encaissé ' || round(o.total_price + COALESCE(d.total_delivery_price, 0)) || ' FCFA. Gardez votre livraison (' ||
        round(COALESCE(d.total_delivery_price, 0) - COALESCE(d.commission, 0)) || ' FCFA) et reversez ' || round(o.total_price + COALESCE(d.commission, 0)) || ' FCFA depuis votre portefeuille.',
        jsonb_build_object('order_id', o.id));
    ELSE
      UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'commission', -v_comm, 'Commission paiement à la livraison #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    INSERT INTO escrow_transactions (order_id, payer_id, total_amount, seller_amount, platform_commission, status, released_at)
    VALUES (o.id, o.buyer_id, o.total_price, o.total_price - v_comm, v_comm, 'released', now());
  ELSE
    UPDATE orders SET status = 'shipped', delivery_status = 'delivered', actual_delivery = now() WHERE id = o.id AND status NOT IN ('completed','cancelled');
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.buyer_id, 'order', 'Commande remise',
    'La remise de la commande #' || left(o.id::text, 8) || ' est confirmée.' ||
    CASE WHEN o.payment_mode <> 'cod' THEN ' Confirmez la réception pour libérer le paiement.' ELSE '' END, jsonb_build_object('order_id', o.id));
  RETURN jsonb_build_object('success', true);
END $function$;
REVOKE EXECUTE ON FUNCTION public._settle_handover(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.confirm_handover(p_order_id uuid, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o orders; c order_codes; d delivery_requests; v_driver uuid;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE order_id = p_order_id AND status IN ('accepted','picked_up','delivered') ORDER BY created_at DESC LIMIT 1;
  v_driver := d.driver_id;
  IF NOT (public.can_manage_seller(o.seller_id) OR auth.uid() = v_driver
          OR (o.pickup_point_id IS NOT NULL AND to_regclass('public.pickup_points') IS NOT NULL AND public.is_pickup_partner(o.pickup_point_id))) THEN
    RAISE EXCEPTION 'Non autorisé';
  END IF;
  SELECT * INTO c FROM order_codes WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pas de code pour cette commande'; END IF;
  IF c.used_at IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF c.attempts >= 5 THEN RAISE EXCEPTION 'Trop d''essais : contactez le support'; END IF;
  IF c.code <> trim(COALESCE(p_code, '')) THEN
    UPDATE order_codes SET attempts = attempts + 1 WHERE order_id = p_order_id;
    RETURN jsonb_build_object('success', false, 'error', 'Code incorrect', 'attempts_left', 4 - c.attempts);
  END IF;
  RETURN public._settle_handover(p_order_id);
END $function$;

CREATE OR REPLACE FUNCTION public.confirm_parcel(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l shipping_labels; o orders; d delivery_requests;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour confirmer la réception'; END IF;
  SELECT * INTO l FROM shipping_labels WHERE qr_token = lower(btrim(COALESCE(p_token, '')));
  IF NOT FOUND THEN RAISE EXCEPTION 'Colis introuvable'; END IF;
  SELECT * INTO o FROM orders WHERE id = l.order_id FOR UPDATE;
  IF o.buyer_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Seul l''acheteur peut confirmer la réception'; END IF;
  IF o.status = 'completed' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF o.payment_mode = 'cod' THEN
    -- Cash on delivery: the buyer confirms having received the parcel and paid the driver (same as giving the code).
    IF o.status NOT IN ('confirmed','processing','shipped') THEN RAISE EXCEPTION 'Cette commande n''est pas encore en livraison'; END IF;
    PERFORM public._settle_handover(o.id);
    SELECT * INTO d FROM delivery_requests WHERE order_id = o.id AND status IN ('accepted','picked_up') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      UPDATE delivery_requests SET status = 'delivered', delivered_at = now(), proof_code_verified = true,
        proof_recipient_name = 'Réception et paiement confirmés par l''acheteur (QR)' WHERE id = d.id;
      UPDATE driver_profiles SET total_deliveries = COALESCE(total_deliveries, 0) + 1 WHERE user_id = d.driver_id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.driver_id, 'delivery', 'Livraison confirmée ✅',
        'Le client a confirmé avoir reçu la commande #' || upper(left(o.id::text, 8)) || ' et vous avoir payé.', jsonb_build_object('order_id', o.id));
    END IF;
    UPDATE shipping_labels SET label_status = 'delivered' WHERE id = l.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.seller_id, 'order', 'Commande reçue ✅',
      'Le client a reçu et payé la commande #' || upper(left(o.id::text, 8)) || '.', jsonb_build_object('order_id', o.id));
    RETURN jsonb_build_object('success', true, 'order_id', o.id, 'cod', true);
  END IF;
  IF o.payment_status <> 'paid' OR o.status NOT IN ('pending','confirmed','processing','shipped') THEN
    RAISE EXCEPTION 'Cette commande ne peut pas encore être confirmée';
  END IF;

  UPDATE order_codes SET used_at = now() WHERE order_id = o.id AND used_at IS NULL;
  SELECT * INTO d FROM delivery_requests WHERE order_id = o.id AND status IN ('accepted','picked_up') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    UPDATE delivery_requests SET status = 'delivered', delivered_at = now(), proof_code_verified = true,
      proof_recipient_name = 'Réception confirmée par l''acheteur (QR)' WHERE id = d.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.driver_id, 'delivery', 'Livraison confirmée ✅',
      'Le client a confirmé la réception de la commande #' || upper(left(o.id::text, 8)) || '.', jsonb_build_object('order_id', o.id));
  END IF;
  UPDATE shipping_labels SET label_status = 'delivered' WHERE id = l.id;
  UPDATE orders SET status = 'shipped', delivery_status = 'delivered', actual_delivery = COALESCE(actual_delivery, now())
    WHERE id = o.id AND status <> 'shipped';
  PERFORM public.confirm_order_reception(o.id);
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.seller_id, 'order', 'Commande reçue ✅',
    'Le client a reçu la commande #' || upper(left(o.id::text, 8)) || ' et l''a validée.', jsonb_build_object('order_id', o.id));
  RETURN jsonb_build_object('success', true, 'order_id', o.id);
END $function$;

CREATE OR REPLACE FUNCTION public.scan_parcel(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      'can_confirm', (o.payment_mode <> 'cod' AND o.payment_status = 'paid' AND o.status IN ('pending','confirmed','processing','shipped'))
                     OR (o.payment_mode = 'cod' AND o.status IN ('confirmed','processing','shipped')),
      'cash_to_collect', CASE WHEN o.payment_mode = 'cod' THEN COALESCE(NULLIF(d.cash_to_collect, 0), o.total_price + COALESCE(d.total_delivery_price, 0)) END,
      'can_dispute', v_dispute IS NULL AND o.status NOT IN ('cancelled','refunded')
                     AND NOT (o.status = 'pending' AND o.payment_status <> 'paid')
                     AND NOT (o.status = 'completed' AND o.updated_at < now() - interval '14 days'),
      'dispute_id', v_dispute, 'handover_code', v_code);
  END IF;

  IF public.can_manage_seller(o.seller_id) THEN
    RETURN v_base || jsonb_build_object('role', 'seller', 'order_id', o.id, 'delivery_id', d.id);
  END IF;

  RETURN v_base || jsonb_build_object('role', 'other');
END $function$;
