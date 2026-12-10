-- Lot 17 · « payer à la livraison » aussi pour les colis : le destinataire paie dans l'app, jamais en espèces.
ALTER TABLE public.parcels DROP CONSTRAINT IF EXISTS parcels_payer_check;
ALTER TABLE public.parcels ADD CONSTRAINT parcels_payer_check CHECK (payer = ANY (ARRAY['wallet','app_recipient','cash_sender','cash_recipient']));
ALTER TABLE public.parcels ADD COLUMN IF NOT EXISTS paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.parcels ADD COLUMN IF NOT EXISTS paid_at timestamptz;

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
  IF v_payer IN ('cash_sender','cash_recipient') THEN RAISE EXCEPTION 'CASH_DISABLED|Les paiements en espèces ne sont plus acceptés : l''envoi se paie dans l''app'; END IF;
  IF v_payer NOT IN ('wallet', 'app_recipient') THEN RAISE EXCEPTION 'Mode de paiement inconnu'; END IF;

  q := public.quote_parcel(p->>'pickup_address', p->>'dropoff_address', v_vehicle,
    (p->>'pickup_lat')::double precision, (p->>'pickup_lng')::double precision, (p->>'dropoff_lat')::double precision, (p->>'dropoff_lng')::double precision);
  v_price := (q->>'price')::numeric;

  -- « Le destinataire paie à la livraison » : il paie dans l'app ; le portefeuille de l'expéditeur sert de garantie
  -- (bloquée maintenant, rendue dès que le destinataire paie), pour que le livreur soit toujours payé.
  IF v_payer IN ('wallet', 'app_recipient') THEN
    UPDATE wallets SET balance = balance - v_price, updated_at = now() WHERE user_id = v_uid AND balance >= v_price;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant (% FCFA) : rechargez votre portefeuille dans l''app', v_price; END IF;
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
    VALUES (v_uid, 'purchase', -v_price, CASE WHEN v_payer = 'app_recipient' THEN 'Garantie colis ' || v_ref || ' (rendue quand le destinataire paie dans l''app)' ELSE 'Expédition colis ' || v_ref END, v_id, 'wallet', 'completed');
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
    ' · payé dans l''app',
    jsonb_build_object('delivery_id', v_did, 'parcel_id', v_id)
  FROM driver_profiles dp WHERE dp.is_available AND dp.photo_url IS NOT NULL AND dp.user_id <> v_uid LIMIT 200;

  RETURN jsonb_build_object('success', true, 'parcel_id', v_id, 'ref', v_ref, 'delivery_id', v_did, 'price', v_price,
    'distance_km', q->'distance_km', 'handover_code', v_code, 'track_token', v_track);
END $function$;

CREATE OR REPLACE FUNCTION public.track_parcel(p_track text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'payer', p.payer, 'paid_in_app', p.paid_at IS NOT NULL,
    'app_due', CASE WHEN p.payer = 'app_recipient' AND p.paid_at IS NULL AND p.status NOT IN ('delivered','cancelled') THEN p.price END,
    'driver_info', CASE WHEN d.status IN ('accepted','picked_up') THEN public.driver_public(d.driver_id) - 'zone' - 'deliveries' END,
    'driver', CASE WHEN d.status = 'picked_up' AND d.driver_lat IS NOT NULL THEN jsonb_build_object('lat', d.driver_lat, 'lng', d.driver_lng, 'seen_at', d.driver_seen_at) END,
    'destination', CASE WHEN d.status = 'picked_up' THEN d.delivery_location END,
    'distance_km', round(km::numeric, 1), 'eta_min', CASE WHEN km IS NOT NULL THEN GREATEST(2, ceil(km * 1.3 / 25 * 60)) END,
    'progress', CASE WHEN d.status = 'delivered' OR p.status = 'delivered' THEN 100 WHEN km IS NOT NULL AND d.distance_km > 0
      THEN LEAST(99, GREATEST(0, round(100 * (1 - km * 1.25 / d.distance_km)))) END,
    'steps', CASE WHEN d.id IS NOT NULL THEN public.delivery_steps(d.id) ELSE '[]'::jsonb END);
END $function$;

-- Le destinataire (lien de suivi reçu de l'expéditeur) paie la livraison dans l'app ; la garantie de l'expéditeur lui est rendue.
CREATE OR REPLACE FUNCTION public.pay_parcel_in_app(p_track text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); p parcels;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour payer dans l''app'; END IF;
  IF NOT public.hit_rate_limit('pay_parcel:' || v_uid, 20, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO p FROM parcels WHERE track_token = lower(btrim(COALESCE(p_track, ''))) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colis introuvable'; END IF;
  IF p.payer IS DISTINCT FROM 'app_recipient' THEN RAISE EXCEPTION 'Cette livraison est déjà payée par l''expéditeur'; END IF;
  IF p.paid_at IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF p.status IN ('delivered', 'cancelled') THEN RAISE EXCEPTION 'Ce colis n''attend plus de paiement'; END IF;
  IF p.sender_id = v_uid THEN RAISE EXCEPTION 'Votre garantie couvre déjà la livraison : rien à payer en plus'; END IF;
  UPDATE wallets SET balance = balance - p.price, updated_at = now() WHERE user_id = v_uid AND balance >= p.price;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant (% FCFA) : rechargez votre portefeuille dans l''app', round(p.price); END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
  VALUES (v_uid, 'purchase', -p.price, 'Livraison du colis ' || p.ref, p.id, 'wallet', 'completed');
  INSERT INTO wallets (user_id) VALUES (p.sender_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + p.price, updated_at = now() WHERE user_id = p.sender_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
  VALUES (p.sender_id, 'refund', p.price, 'Garantie rendue : le destinataire a payé le colis ' || p.ref, p.id, 'wallet', 'completed');
  UPDATE parcels SET paid_by = v_uid, paid_at = now(), updated_at = now() WHERE id = p.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p.sender_id, 'delivery', 'Livraison payée par le destinataire',
    'Le destinataire a payé ' || round(p.price) || ' FCFA dans l''app pour le colis ' || p.ref || ' : votre garantie vous est rendue.', jsonb_build_object('parcel_id', p.id));
  RETURN jsonb_build_object('success', true, 'amount', p.price);
END $$;
REVOKE ALL ON FUNCTION public.pay_parcel_in_app(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_parcel_in_app(text) TO authenticated;

-- Annulation après paiement du destinataire : le remboursement lui revient, jamais deux fois à l'expéditeur.
CREATE OR REPLACE FUNCTION public._release_delivery(d delivery_requests, p_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_to uuid := d.buyer_id;
BEGIN
  -- Colis payé par le destinataire dans l'app : c'est lui qu'on rembourse (la garantie de l'expéditeur lui a déjà été rendue).
  IF d.parcel_id IS NOT NULL THEN
    SELECT COALESCE(paid_by, d.buyer_id) INTO v_to FROM parcels WHERE id = d.parcel_id AND paid_at IS NOT NULL;
    v_to := COALESCE(v_to, d.buyer_id);
  END IF;
  UPDATE delivery_requests SET status = p_status, declined_reason = p_reason, cancelled_at = now(), fee_held = false WHERE id = d.id;
  IF d.fee_held AND d.total_delivery_price > 0 THEN
    UPDATE wallets SET balance = balance + d.total_delivery_price, updated_at = now() WHERE user_id = v_to;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (v_to, 'refund', d.total_delivery_price, 'Livraison remboursée ' || public.delivery_ref(d), COALESCE(d.order_id, d.parcel_id), 'completed');
  END IF;
  IF d.parcel_id IS NOT NULL THEN
    UPDATE parcels SET status = 'cancelled', cancelled_at = now() WHERE id = d.parcel_id AND status NOT IN ('delivered','cancelled');
  END IF;
END $function$;
