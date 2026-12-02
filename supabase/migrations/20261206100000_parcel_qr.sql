-- The QR code on a parcel label is now a link (/colis/<token>) that any phone camera opens.
-- What the page shows depends on who scans it:
--   * assigned driver  -> pickup and delivery addresses (the label is marked as scanned);
--   * buyer            -> "Received, checked, all good" or "Make a complaint";
--   * seller           -> where the parcel is;
--   * anyone else      -> only the status, no personal data.
-- Fix: the old scan looked for the driver through shipping_labels.delivery_request_id, which was
-- never filled, so every scan failed. The driver is now found through the order.

CREATE OR REPLACE FUNCTION public.scan_parcel(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l shipping_labels; o orders; d delivery_requests; v_uid uuid := auth.uid(); v_shop text; v_title text;
        v_base jsonb; v_dispute uuid; v_code text;
BEGIN
  SELECT * INTO l FROM shipping_labels WHERE qr_token = lower(btrim(COALESCE(p_token, '')));
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT * INTO o FROM orders WHERE id = l.order_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT name INTO v_shop FROM shops WHERE owner_id = o.seller_id;
  SELECT title INTO v_title FROM products WHERE id = o.product_id;
  SELECT * INTO d FROM delivery_requests WHERE order_id = o.id AND status NOT IN ('cancelled','declined')
    ORDER BY created_at DESC LIMIT 1;

  v_base := jsonb_build_object('found', true, 'ref', upper(left(o.id::text, 8)), 'shop', v_shop, 'title', v_title,
    'quantity', o.quantity, 'status', o.status, 'delivery_status', COALESCE(d.status, o.delivery_status),
    'scanned_at', l.scanned_at, 'delivered_at', COALESCE(d.delivered_at, o.actual_delivery));

  IF v_uid IS NULL THEN RETURN v_base || jsonb_build_object('role', 'guest'); END IF;

  -- Driver: reveal the addresses, mark the pickup.
  IF d.id IS NOT NULL AND d.driver_id = v_uid THEN
    UPDATE shipping_labels SET scanned_at = COALESCE(scanned_at, now()), label_status = 'scanned', delivery_request_id = d.id WHERE id = l.id;
    IF d.status = 'accepted' THEN
      UPDATE delivery_requests SET status = 'picked_up', picked_up_at = now() WHERE id = d.id;
      UPDATE orders SET status = CASE WHEN status IN ('pending','confirmed','processing') THEN 'shipped' ELSE status END, delivery_status = 'in_transit'
      WHERE id = o.id AND status NOT IN ('completed','cancelled','refunded');
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.buyer_id, 'delivery', 'Colis récupéré 🛵',
        'Le livreur a récupéré votre commande #' || upper(left(o.id::text, 8)) || '. Scannez le QR du colis à la réception.', jsonb_build_object('order_id', o.id));
      d.status := 'picked_up';
    END IF;
    RETURN v_base || jsonb_build_object('role', 'driver', 'delivery_status', d.status, 'delivery_id', d.id,
      'pickup_address', COALESCE(l.pickup_address, d.pickup_address), 'delivery_address', COALESCE(d.delivery_address, l.delivery_address),
      'pickup_instructions', l.pickup_instructions, 'delivery_instructions', l.delivery_instructions,
      'cash_to_collect', CASE WHEN o.payment_mode = 'cod' THEN COALESCE(d.cash_to_collect, o.total_price + COALESCE(d.total_delivery_price, 0)) END);
  END IF;

  IF v_uid = o.buyer_id THEN
    SELECT id INTO v_dispute FROM disputes WHERE order_id = o.id AND status NOT IN ('resolved','closed','rejected') LIMIT 1;
    IF o.payment_mode = 'cod' THEN SELECT code INTO v_code FROM order_codes WHERE order_id = o.id AND used_at IS NULL; END IF;
    RETURN v_base || jsonb_build_object('role', 'buyer', 'order_id', o.id, 'payment_mode', o.payment_mode,
      'can_confirm', o.payment_mode <> 'cod' AND o.payment_status = 'paid' AND o.status IN ('pending','confirmed','processing','shipped'),
      'can_dispute', v_dispute IS NULL AND o.status NOT IN ('cancelled','refunded')
                     AND NOT (o.status = 'pending' AND o.payment_status <> 'paid')
                     AND NOT (o.status = 'completed' AND o.updated_at < now() - interval '14 days'),
      'dispute_id', v_dispute, 'handover_code', v_code);
  END IF;

  IF public.can_manage_seller(o.seller_id) THEN
    RETURN v_base || jsonb_build_object('role', 'seller', 'order_id', o.id);
  END IF;

  RETURN v_base || jsonb_build_object('role', 'other');
END $$;
REVOKE EXECUTE ON FUNCTION public.scan_parcel(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_parcel(text) TO anon, authenticated;

-- The buyer scans the parcel and confirms: "received, checked, all good".
-- Closes the delivery (the buyer's word replaces the hand-over code), pays the driver and,
-- with the escrow on, releases the seller's money.
CREATE OR REPLACE FUNCTION public.confirm_parcel(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l shipping_labels; o orders; d delivery_requests;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour confirmer la réception'; END IF;
  SELECT * INTO l FROM shipping_labels WHERE qr_token = lower(btrim(COALESCE(p_token, '')));
  IF NOT FOUND THEN RAISE EXCEPTION 'Colis introuvable'; END IF;
  SELECT * INTO o FROM orders WHERE id = l.order_id FOR UPDATE;
  IF o.buyer_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Seul l''acheteur peut confirmer la réception'; END IF;
  IF o.status = 'completed' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF o.payment_mode = 'cod' THEN RAISE EXCEPTION 'Paiement à la livraison : payez le livreur et donnez-lui votre code de remise'; END IF;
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
END $$;
REVOKE EXECUTE ON FUNCTION public.confirm_parcel(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_parcel(text) TO authenticated;

-- The old manual scan (code typed by the driver) goes through the same check.
CREATE OR REPLACE FUNCTION public.scan_shipping_label(p_qr_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  r := public.scan_parcel(p_qr_token);
  IF NOT (r->>'found')::boolean THEN RAISE EXCEPTION 'Label not found'; END IF;
  IF r->>'role' <> 'driver' THEN RAISE EXCEPTION 'Only the assigned driver can scan this label'; END IF;
  RETURN r;
END $$;
