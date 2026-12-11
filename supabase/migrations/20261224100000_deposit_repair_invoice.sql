-- A deposit (caution) can only be kept for damage, and only with the repair invoice.
-- Real estate: any retention needs the move-out inspection AND a repair invoice (photo or PDF) with its amount;
-- the retention never exceeds the invoice. Vehicle rental: damage reported at return keeps the deposit blocked;
-- the owner has 7 days to attach the repair invoice, otherwise the deposit goes back to the renter automatically.
-- Staff decisions are capped the same way: without an invoice the deposit returns to the tenant / renter.

-- 1. Private bucket for repair invoices: <owner uid>/re-<deal id>/file or <owner uid>/mob-<trip id>/file
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('repair-invoices', 'repair-invoices', false, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

ALTER TABLE public.re_deals ADD COLUMN IF NOT EXISTS deposit_invoice_path text, ADD COLUMN IF NOT EXISTS deposit_invoice_amount numeric;
ALTER TABLE public.mobility_trips ADD COLUMN IF NOT EXISTS damage_reported_at timestamptz,
  ADD COLUMN IF NOT EXISTS damage_invoice_path text, ADD COLUMN IF NOT EXISTS damage_amount numeric;

-- who may read an invoice: the uploader, the support team, and the tenant / renter it is about
CREATE OR REPLACE FUNCTION public._invoice_can_read(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    split_part(p_name, '/', 1) = auth.uid()::text
    OR public.is_staff('support')
    OR EXISTS (SELECT 1 FROM re_deals d WHERE d.deposit_invoice_path = p_name AND d.tenant_id = auth.uid())
    OR EXISTS (SELECT 1 FROM mobility_trips t WHERE t.damage_invoice_path = p_name AND t.rider_id = auth.uid()))
$$;
REVOKE ALL ON FUNCTION public._invoice_can_read(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._invoice_can_read(text) TO authenticated;

-- the file was really uploaded by the caller, in the folder of this deal / trip
CREATE OR REPLACE FUNCTION public._invoice_ok(p_path text, p_folder text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND p_path IS NOT NULL
    AND p_path LIKE auth.uid()::text || '/' || p_folder || '/%' AND p_path NOT LIKE '%..%'
    AND EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'repair-invoices' AND o.name = p_path)
$$;
REVOKE ALL ON FUNCTION public._invoice_ok(text, text) FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Repair invoices upload" ON storage.objects;
CREATE POLICY "Repair invoices upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'repair-invoices' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] ~ '^(re|mob)-[0-9a-f-]{36}$');
DROP POLICY IF EXISTS "Repair invoices read" ON storage.objects;
CREATE POLICY "Repair invoices read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'repair-invoices' AND public._invoice_can_read(name));

-- 2. Real estate: retention on the deposit = damage only, invoice required, capped at the invoice
DROP FUNCTION IF EXISTS public.re_propose_deposit_return(uuid, numeric, text);
CREATE OR REPLACE FUNCTION public.re_propose_deposit_return(p_deal uuid, p_withheld numeric, p_reason text DEFAULT NULL,
  p_invoice_path text DEFAULT NULL, p_invoice_amount numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d re_deals;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND host_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR d.kind NOT IN ('lease','stay') THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status NOT IN ('ending','active') THEN RAISE EXCEPTION 'Contrat pas en fin de bail'; END IF;
  IF d.kind = 'lease' AND d.status = 'active' THEN RAISE EXCEPTION 'Donnez d''abord un préavis'; END IF;
  IF p_withheld IS NULL OR p_withheld < 0 OR p_withheld > d.deposit_held THEN RAISE EXCEPTION 'Retenue entre 0 et % FCFA', round(d.deposit_held); END IF;
  IF p_withheld > 0 THEN
    IF char_length(btrim(COALESCE(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'Décrivez les dégâts réparés'; END IF;
    IF NOT EXISTS (SELECT 1 FROM re_inspections i WHERE i.deal_id = d.id AND i.phase = 'move_out') THEN
      RAISE EXCEPTION 'Faites l''état des lieux de sortie avant toute retenue';
    END IF;
    IF p_invoice_amount IS NULL OR p_invoice_amount <= 0 THEN RAISE EXCEPTION 'Indiquez le montant de la facture des réparations'; END IF;
    IF NOT public._invoice_ok(p_invoice_path, 're-' || d.id) THEN RAISE EXCEPTION 'Joignez la facture des réparations (photo ou PDF) : sans facture, la caution est rendue en entier'; END IF;
    IF p_withheld > p_invoice_amount THEN RAISE EXCEPTION 'La retenue ne peut pas dépasser la facture des réparations (% FCFA)', round(p_invoice_amount); END IF;
  END IF;
  UPDATE re_deals SET deposit_withheld = p_withheld,
    withheld_reason = CASE WHEN p_withheld > 0 THEN left((public.mask_contacts(p_reason)).masked, 500) END,
    deposit_invoice_path = CASE WHEN p_withheld > 0 THEN p_invoice_path END,
    deposit_invoice_amount = CASE WHEN p_withheld > 0 THEN p_invoice_amount END,
    status = 'ending', updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.tenant_id, 'order', 'Restitution de la caution',
    d.ref || ' · proposition : ' || round(d.deposit_held - p_withheld) || ' FCFA rendus' ||
    CASE WHEN p_withheld > 0 THEN ', ' || round(p_withheld) || ' FCFA retenus pour réparations (facture jointe)' ELSE '' END || '. Acceptez ou contestez dans l''app.',
    jsonb_build_object('deal_id', d.id, 'link', '/immobilier/mon-espace?contrat=' || d.id));
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.re_propose_deposit_return(uuid, numeric, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.re_propose_deposit_return(uuid, numeric, text, text, numeric) TO authenticated;

-- staff decision: the owner gets at most the blocked entry money + the repair invoice (never the deposit without one)
CREATE OR REPLACE FUNCTION public.re_admin_resolve_deal(p_deal uuid, p_to_tenant numeric, p_to_host numeric, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d re_deals; v_held numeric; v_cap numeric;
BEGIN
  IF NOT public.is_staff('support') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR d.status <> 'disputed' THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
  v_held := d.escrow_held + d.deposit_held;
  IF p_to_tenant < 0 OR p_to_host < 0 OR p_to_tenant + p_to_host <> v_held THEN RAISE EXCEPTION 'La répartition doit faire exactement % FCFA', round(v_held); END IF;
  v_cap := d.escrow_held + LEAST(d.deposit_held, COALESCE(d.deposit_invoice_amount, 0));
  IF p_to_host > v_cap THEN
    RAISE EXCEPTION 'La caution ne peut aller au propriétaire que sur facture de réparation : % FCFA maximum pour lui', round(v_cap);
  END IF;
  IF char_length(btrim(COALESCE(p_note, ''))) < 5 THEN RAISE EXCEPTION 'Motivez la décision'; END IF;
  PERFORM public._re_credit(d.tenant_id, p_to_tenant, 'refund', 'Décision MIYASHI ' || d.ref, d.id);
  PERFORM public._re_release(d.host_id, p_to_host, CASE WHEN d.escrow_held > 0 THEN d.commission_pct ELSE 0 END, 'Décision MIYASHI ' || d.ref, d.id);
  UPDATE re_deals SET status = 'completed', escrow_held = 0, deposit_held = 0, resolution = left(p_note, 800), ended_at = now(), updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES
    (d.tenant_id, 'order', 'Litige tranché', d.ref || ' · ' || round(p_to_tenant) || ' FCFA pour vous. ' || left(p_note, 200), jsonb_build_object('deal_id', d.id)),
    (d.host_id, 'order', 'Litige tranché', d.ref || ' · ' || round(p_to_host) || ' FCFA pour vous. ' || left(p_note, 200), jsonb_build_object('deal_id', d.id));
  RETURN jsonb_build_object('success', true);
END $$;

-- 3. Vehicle rental: damage at return keeps the deposit, the invoice may come with it or within 7 days
DROP FUNCTION IF EXISTS public.advance_mobility(uuid, text, text);
CREATE OR REPLACE FUNCTION public.advance_mobility(p_trip uuid, p_action text, p_damage text DEFAULT NULL,
  p_invoice_path text DEFAULT NULL, p_invoice_amount numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_comm numeric; v_damage text; v_hits int; v_inv boolean := false;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course introuvable'; END IF;
  IF p_action = 'arrived' AND t.status = 'accepted' AND t.kind <> 'rental' THEN
    UPDATE mobility_trips SET status = 'arrived', arrived_at = now(), updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'delivery', 'Votre transport est là 📍',
      'Course ' || t.code || ' : le chauffeur vous attend au point de départ.', jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
  ELSIF p_action = 'start' AND (t.status IN ('accepted','arrived')) THEN
    IF t.kind = 'rental' AND t.start_at > now() + interval '12 hours' THEN RAISE EXCEPTION 'La location commence le %', to_char(t.start_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'); END IF;
    UPDATE mobility_trips SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = t.id;
  ELSIF p_action = 'complete' AND t.status = 'in_progress' THEN
    IF t.kind = 'rental' AND t.deposit_held > 0 AND NULLIF(btrim(COALESCE(p_damage, '')), '') IS NOT NULL THEN
      -- damage reported: the rental is paid, the deposit stays held; only a repair invoice can move it to the owner
      IF p_invoice_path IS NOT NULL THEN
        IF p_invoice_amount IS NULL OR p_invoice_amount <= 0 THEN RAISE EXCEPTION 'Indiquez le montant de la facture des réparations'; END IF;
        IF NOT public._invoice_ok(p_invoice_path, 'mob-' || t.id) THEN RAISE EXCEPTION 'Facture introuvable : envoyez-la à nouveau'; END IF;
        v_inv := true;
      END IF;
      SELECT masked, hits INTO v_damage, v_hits FROM public.mask_contacts(left(btrim(p_damage), 500));
      v_comm := public._mobility_settle(t);
      UPDATE mobility_trips SET status = 'disputed', completed_at = now(), disputed_at = now(), damage_reported_at = now(),
        damage_invoice_path = CASE WHEN v_inv THEN p_invoice_path END, damage_amount = CASE WHEN v_inv THEN p_invoice_amount END,
        dispute_reason = 'Dégâts signalés par le loueur : ' || v_damage WHERE id = t.id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', 'Caution en attente',
        'Le loueur signale un problème sur le véhicule (' || left(v_damage, 120) || '). Votre caution reste bloquée : elle ne peut lui être versée que sur facture de réparation'
        || CASE WHEN v_inv THEN ' (jointe), après examen par MIYASHI.' ELSE '. Sans facture sous 7 jours, elle vous est rendue automatiquement.' END,
        jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
      RETURN jsonb_build_object('success', true, 'status', 'disputed');
    END IF;
    v_comm := public._mobility_settle(t);
    SELECT * INTO t FROM mobility_trips WHERE id = t.id;
    IF t.deposit_held > 0 THEN PERFORM public._mobility_refund(t, 0, 'Caution rendue'); END IF;
    UPDATE mobility_trips SET status = 'completed', completed_at = now(), updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', CASE WHEN t.kind = 'rental' THEN 'Location terminée' ELSE 'Course terminée' END,
      'Merci ! Notez votre ' || CASE WHEN t.kind = 'rental' THEN 'location' ELSE 'course' END || ' ' || t.code || ' pour aider les autres clients.',
      jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
    RETURN jsonb_build_object('success', true, 'status', 'completed', 'commission', v_comm);
  ELSE
    RAISE EXCEPTION 'Action impossible à cette étape';
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.advance_mobility(uuid, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_mobility(uuid, text, text, text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.mobility_attach_damage_invoice(p_trip uuid, p_path text, p_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips;
BEGIN
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR t.status <> 'disputed' OR t.deposit_held <= 0 OR t.damage_reported_at IS NULL THEN RAISE EXCEPTION 'Aucune caution en attente sur cette location'; END IF;
  IF t.damage_reported_at < now() - interval '7 days' THEN RAISE EXCEPTION 'Délai de 7 jours dépassé : la caution est rendue au client'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Indiquez le montant de la facture des réparations'; END IF;
  IF NOT public._invoice_ok(p_path, 'mob-' || t.id) THEN RAISE EXCEPTION 'Facture introuvable : envoyez-la à nouveau'; END IF;
  UPDATE mobility_trips SET damage_invoice_path = p_path, damage_amount = p_amount, updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order', 'Facture de réparation reçue',
    t.code || ' · le loueur a joint une facture de ' || round(p_amount) || ' FCFA. MIYASHI examine le dossier avant toute retenue sur votre caution.',
    jsonb_build_object('trip_id', t.id, 'link', '/transport/mes-trajets'));
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'system', 'Caution véhicule à trancher', t.code || ' · facture de ' || round(p_amount) || ' FCFA jointe', jsonb_build_object('link', '/admin?tab=transport')
  FROM user_roles ur WHERE ur.role IN ('admin','support');
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.mobility_attach_damage_invoice(uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobility_attach_damage_invoice(uuid, text, numeric) TO authenticated;

-- staff decision on a vehicle: the owner gets at most the repair invoice
CREATE OR REPLACE FUNCTION public.admin_resolve_mobility(p_trip uuid, p_refund numeric DEFAULT 0, p_deposit_to_owner numeric DEFAULT 0, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_ref numeric; v_dep numeric; v_cap numeric;
BEGIN
  IF NOT (public.is_staff('support') OR COALESCE(current_setting('miyashi.approved_action', true), '') = 'admin_resolve_mobility') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND OR t.status <> 'disputed' THEN RAISE EXCEPTION 'Aucun litige ouvert sur cette course'; END IF;
  v_cap := LEAST(t.deposit_held, COALESCE(t.damage_amount, 0));
  IF COALESCE(p_deposit_to_owner, 0) > v_cap THEN
    RAISE EXCEPTION 'La caution ne va au loueur que sur facture de réparation : % FCFA maximum', round(v_cap);
  END IF;
  v_dep := LEAST(GREATEST(COALESCE(p_deposit_to_owner, 0), 0), v_cap);
  -- price already paid to the provider: a refund is taken back from the provider's wallet
  v_ref := LEAST(GREATEST(COALESCE(p_refund, 0), 0), CASE WHEN t.payment_mode = 'wallet' THEN t.price ELSE 0 END);
  PERFORM public._four_eyes('admin_resolve_mobility', jsonb_build_object('trip', p_trip, 'refund', COALESCE(p_refund, 0), 'deposit', COALESCE(p_deposit_to_owner, 0), 'note', p_note), v_ref + v_dep);
  IF v_ref > 0 AND t.provider_id IS NOT NULL THEN
    UPDATE wallets SET balance = balance - v_ref, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'refund', -v_ref, 'Litige ' || t.code || ' : remboursement client', t.id, 'completed');
    UPDATE wallets SET balance = balance + v_ref, updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', v_ref, 'Litige ' || t.code || ' : remboursement', t.id, 'completed');
  END IF;
  IF v_dep > 0 THEN
    INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
    UPDATE wallets SET balance = balance + v_dep, total_earned = total_earned + v_dep, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'escrow_release', v_dep, 'Caution retenue (facture de réparation) ' || t.code, t.id, 'completed');
  END IF;
  IF t.deposit_held - v_dep > 0 THEN
    UPDATE wallets SET balance = balance + (t.deposit_held - v_dep), updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', t.deposit_held - v_dep, 'Caution rendue ' || t.code, t.id, 'completed');
  END IF;
  UPDATE mobility_trips SET status = 'completed', deposit_held = 0, resolution = left(COALESCE(p_note, ''), 500) ||
    ' (remboursé ' || v_ref || ' F, caution au loueur ' || v_dep || ' F)', updated_at = now() WHERE id = t.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'system', 'Litige ' || t.code || ' tranché', COALESCE(left(p_note, 200), 'Décision de MIYASHI') || ' · remboursé : ' || v_ref || ' F, caution retenue : ' || v_dep || ' F.',
    jsonb_build_object('trip_id', t.id)
  FROM unnest(ARRAY[t.rider_id, t.provider_id]) u WHERE u IS NOT NULL;
END $$;

-- no invoice 7 days after the damage report: the deposit goes back to the renter
CREATE OR REPLACE FUNCTION public.expire_mobility()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; n int := 0;
BEGIN
  FOR t IN SELECT * FROM mobility_trips WHERE status IN ('open','requested') AND expires_at < now() FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._mobility_refund(t, 0, 'Demande expirée');
    UPDATE mobility_trips SET status = 'expired', updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (t.rider_id, 'order',
      CASE WHEN t.kind = 'rental' THEN 'Location sans réponse' ELSE 'Personne n''a pris la course' END,
      t.code || CASE WHEN t.amount_held + t.deposit_held > 0 THEN ' : vous êtes remboursé. ' ELSE ' : ' END || 'Réessayez ou choisissez un autre véhicule.',
      jsonb_build_object('trip_id', t.id, 'link', '/transport'));
    n := n + 1;
  END LOOP;
  FOR t IN SELECT * FROM mobility_trips WHERE status = 'disputed' AND deposit_held > 0 AND damage_reported_at < now() - interval '7 days'
      AND damage_invoice_path IS NULL FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._mobility_refund(t, 0, 'Caution rendue (aucune facture de réparation)');
    UPDATE mobility_trips SET status = 'completed', resolution = 'Caution rendue : aucune facture de réparation sous 7 jours', updated_at = now() WHERE id = t.id;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT u, 'order', 'Caution rendue', t.code || ' · aucune facture de réparation n''a été jointe sous 7 jours : la caution est rendue au client.',
      jsonb_build_object('trip_id', t.id) FROM unnest(ARRAY[t.rider_id, t.provider_id]) u WHERE u IS NOT NULL;
    n := n + 1;
  END LOOP;
  -- vehicles that stopped sending their position are put offline
  UPDATE mobility_vehicles SET is_available = false WHERE is_available AND kind <> 'rental' AND seen_at < now() - interval '2 hours';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expire_mobility() FROM PUBLIC, anon, authenticated;

-- 4. Show the invoice to the owner (jobs list) and to staff (queues)
DO $$
DECLARE v text; n text;
BEGIN
  v := pg_get_functiondef('public.my_mobility'::regproc);
  n := replace(v, $o$'dropoff_lat', t.dropoff_lat, 'dropoff_lng', t.dropoff_lng) ORDER BY t.start_at)$o$,
    $o$'dropoff_lat', t.dropoff_lat, 'dropoff_lng', t.dropoff_lng, 'deposit_held', t.deposit_held, 'damage_reported_at', t.damage_reported_at,
        'damage_amount', t.damage_amount, 'damage_invoice', t.damage_invoice_path) ORDER BY t.start_at)$o$);
  n := replace(n, $o$t.status IN ('requested','accepted','arrived','in_progress')),$o$,
    $o$(t.status IN ('requested','accepted','arrived','in_progress') OR (t.status = 'disputed' AND t.damage_reported_at IS NOT NULL AND t.deposit_held > 0))),$o$);
  IF n = v OR n !~ 'damage_invoice' OR n !~ 'damage_reported_at IS NOT NULL' THEN RAISE EXCEPTION 'my_mobility: pattern not found'; END IF;
  EXECUTE n;

  v := pg_get_functiondef('public.admin_mobility_overview'::regproc);
  n := replace(v, $o$'dispute_reason', t.dispute_reason,$o$,
    $o$'dispute_reason', t.dispute_reason, 'damage_amount', t.damage_amount, 'damage_invoice', t.damage_invoice_path, 'damage_reported_at', t.damage_reported_at,$o$);
  IF n = v THEN RAISE EXCEPTION 'admin_mobility_overview: pattern not found'; END IF;
  EXECUTE n;

  v := pg_get_functiondef('public.re_admin_queue'::regproc);
  n := replace(v, $o$'withheld_reason', d.withheld_reason,$o$,
    $o$'withheld_reason', d.withheld_reason, 'deposit_invoice_path', d.deposit_invoice_path, 'deposit_invoice_amount', d.deposit_invoice_amount,$o$);
  IF n = v THEN RAISE EXCEPTION 're_admin_queue: pattern not found'; END IF;
  EXECUTE n;
END $$;
