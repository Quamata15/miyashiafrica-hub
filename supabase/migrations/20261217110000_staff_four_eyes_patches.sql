-- Lot 15 — existing admin functions: staff teams may use them, and money or sanction lifts need a second approver.

CREATE OR REPLACE FUNCTION public.resolve_dispute(p_dispute_id uuid, p_outcome text, p_refund numeric DEFAULT 0, p_resolution text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d disputes; o orders; e escrow_transactions; v_refund numeric; v_rest numeric; v_seller numeric;
BEGIN
  IF NOT (public.is_staff('support') OR current_setting('miyashi.approved_action', true) = 'resolve_dispute') THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  IF p_outcome NOT IN ('refund_full','refund_partial','release','reject') THEN RAISE EXCEPTION 'Décision inconnue'; END IF;
  SELECT * INTO d FROM disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND OR d.status IN ('resolved','closed','rejected') THEN RAISE EXCEPTION 'Litige introuvable ou déjà clos'; END IF;
  SELECT * INTO o FROM orders WHERE id = d.order_id FOR UPDATE;
  SELECT * INTO e FROM escrow_transactions WHERE order_id = o.id AND status = 'held' FOR UPDATE;

  IF p_outcome = 'reject' THEN
    UPDATE disputes SET status = 'rejected', resolution = left(p_resolution, 2000), refund_amount = 0, updated_at = now() WHERE id = d.id;
  ELSE
    IF e.id IS NULL THEN RAISE EXCEPTION 'Aucun paiement bloqué pour cette commande (paiement à la livraison ou déjà libéré) : réglez-le à la main'; END IF;
    v_refund := CASE p_outcome WHEN 'refund_full' THEN e.total_amount WHEN 'release' THEN 0 ELSE LEAST(GREATEST(round(COALESCE(p_refund, 0)), 0), e.total_amount) END;
    IF p_outcome = 'refund_partial' AND (v_refund <= 0 OR v_refund >= e.total_amount) THEN RAISE EXCEPTION 'Montant partiel entre 1 et % FCFA', e.total_amount - 1; END IF;
    v_rest := e.total_amount - v_refund;
    PERFORM public._four_eyes('resolve_dispute', jsonb_build_object('dispute', p_dispute_id, 'outcome', p_outcome, 'refund', COALESCE(p_refund, 0), 'resolution', p_resolution), e.total_amount);
    -- same rate as when the order was paid
    v_seller := v_rest - round(v_rest * COALESCE(e.platform_commission / NULLIF(e.total_amount, 0), 0));
    IF v_refund > 0 THEN
      UPDATE wallets SET balance = balance + v_refund, updated_at = now() WHERE user_id = o.buyer_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.buyer_id, 'refund', v_refund, 'Remboursement litige #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    IF v_seller > 0 THEN
      INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
      UPDATE wallets SET balance = balance + v_seller, total_earned = total_earned + v_seller, updated_at = now() WHERE user_id = o.seller_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (o.seller_id, 'escrow_release', v_seller, 'Litige réglé #' || left(o.id::text, 8), o.id, 'completed');
    END IF;
    UPDATE escrow_transactions SET status = CASE WHEN v_refund = e.total_amount THEN 'refunded' ELSE 'released' END, released_at = now(),
      seller_amount = v_seller, platform_commission = v_rest - v_seller WHERE id = e.id;
    UPDATE orders SET status = CASE WHEN v_refund = e.total_amount THEN 'refunded' ELSE 'completed' END WHERE id = o.id;
    UPDATE disputes SET status = 'resolved', resolution = left(p_resolution, 2000), refund_amount = v_refund, updated_at = now() WHERE id = d.id;
  END IF;
  INSERT INTO dispute_events (dispute_id, user_id, event_type, content) VALUES (d.id, auth.uid(), 'resolution',
    CASE p_outcome WHEN 'reject' THEN 'Réclamation rejetée' WHEN 'release' THEN 'Paiement versé au vendeur' WHEN 'refund_full' THEN 'Remboursement intégral'
      ELSE 'Remboursement partiel de ' || v_refund || ' FCFA' END || COALESCE(' — ' || left(p_resolution, 500), ''));
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'dispute', 'Litige réglé', COALESCE(left(p_resolution, 200), 'Décision prise par l''équipe MIYASHI.'), jsonb_build_object('dispute_id', d.id)
  FROM unnest(ARRAY[d.opened_by, d.against_user]) u WHERE u IS NOT NULL;
  RETURN jsonb_build_object('success', true, 'refund', COALESCE(v_refund, 0));
END $function$;

CREATE OR REPLACE FUNCTION public.admin_answer_ticket(p_id uuid, p_status text, p_reply text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t support_tickets;
BEGIN
  IF NOT public.is_staff('support') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF p_status NOT IN ('open', 'in_progress', 'resolved', 'closed') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  UPDATE support_tickets SET status = p_status, updated_at = now() WHERE id = p_id RETURNING * INTO t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket introuvable'; END IF;
  IF NULLIF(btrim(p_reply), '') IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (t.user_id, 'system', 'Réponse du support : ' || left(t.subject, 60), left(btrim(p_reply), 2000), jsonb_build_object('ticket_id', t.id, 'link', '/support'));
  END IF;
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'answer_ticket', 'support_tickets', t.id::text, jsonb_build_object('status', p_status, 'replied', NULLIF(btrim(p_reply), '') IS NOT NULL));
END $function$;

CREATE OR REPLACE FUNCTION public.admin_disputes_unified()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_staff('support') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'overdue')::boolean DESC, x->>'opened_at'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('source', CASE WHEN o.service_id IS NOT NULL THEN 'service' ELSE 'order' END, 'id', d.id, 'ref', '#' || left(d.order_id::text, 8),
      'order_id', d.order_id, 'status', d.status, 'reason', d.reason, 'description', left(d.description, 300), 'amount', o.total_price,
      'opened_by', public.first_name_of(d.opened_by), 'against', public.first_name_of(d.against_user), 'opened_at', d.created_at,
      'age_hours', round(extract(epoch FROM now() - d.created_at) / 3600),
      'overdue', d.created_at < now() - interval '48 hours',
      'events', (SELECT count(*) FROM dispute_events e WHERE e.dispute_id = d.id),
      'last_event', (SELECT max(e.created_at) FROM dispute_events e WHERE e.dispute_id = d.id)) x
    FROM disputes d LEFT JOIN orders o ON o.id = d.order_id WHERE d.status NOT IN ('resolved','closed','rejected')
    UNION ALL
    SELECT jsonb_build_object('source', 'transport', 'id', t.id, 'ref', t.code, 'order_id', NULL, 'status', t.status, 'reason', split_part(t.dispute_reason, ' : ', 1),
      'description', left(t.dispute_reason, 300), 'amount', t.price, 'opened_by', public.first_name_of(t.rider_id), 'against', public.first_name_of(t.provider_id),
      'opened_at', COALESCE(t.disputed_at, t.updated_at), 'age_hours', round(extract(epoch FROM now() - COALESCE(t.disputed_at, t.updated_at)) / 3600),
      'overdue', COALESCE(t.disputed_at, t.updated_at) < now() - interval '48 hours', 'events', 0, 'last_event', NULL, 'deposit_held', t.deposit_held, 'kind', t.kind)
    FROM mobility_trips t WHERE t.status = 'disputed') s);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_mobility(p_trip uuid, p_refund numeric DEFAULT 0, p_deposit_to_owner numeric DEFAULT 0, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t mobility_trips; v_ref numeric; v_dep numeric;
BEGIN
  IF NOT (public.is_staff('support') OR current_setting('miyashi.approved_action', true) = 'admin_resolve_mobility') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND OR t.status <> 'disputed' THEN RAISE EXCEPTION 'Aucun litige ouvert sur cette course'; END IF;
  v_dep := LEAST(GREATEST(COALESCE(p_deposit_to_owner, 0), 0), t.deposit_held);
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
    VALUES (t.provider_id, 'escrow_release', v_dep, 'Caution retenue (dégâts) ' || t.code, t.id, 'completed');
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
END $function$;

CREATE OR REPLACE FUNCTION public.admin_lift_rider_suspension(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_staff('moderator') OR current_setting('miyashi.approved_action', true) = 'admin_lift_rider_suspension') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  PERFORM public._four_eyes('admin_lift_rider_suspension', jsonb_build_object('user', p_user), NULL);
  UPDATE mobility_riders SET suspended_until = NULL, updated_at = now() WHERE user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_user, 'system', 'Transport réactivé', 'Vous pouvez de nouveau commander des courses et des locations.', jsonb_build_object('link', '/transport'));
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after) VALUES (auth.uid(), 'mobility_rider_unsuspended', 'mobility_riders', p_user::text, '{}'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.apply_sanction(p_user uuid, p_kind text, p_days integer DEFAULT NULL::integer, p_note text DEFAULT NULL::text, p_violation_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_until timestamptz;
BEGIN
  IF NOT (public.is_staff('moderator') OR current_setting('miyashi.approved_action', true) = 'apply_sanction_lift') THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  IF p_kind NOT IN ('warning','listings_suspended','account_suspended','lifted') THEN RAISE EXCEPTION 'Sanction inconnue'; END IF;
  IF public.has_role(p_user, 'admin') THEN RAISE EXCEPTION 'Impossible de sanctionner un administrateur'; END IF;
  IF p_kind = 'lifted' THEN
    PERFORM public._four_eyes('apply_sanction_lift', jsonb_build_object('user', p_user, 'note', p_note, 'violation', COALESCE(p_violation_id::text, '')), NULL);
  END IF;
  v_until := CASE WHEN p_kind IN ('listings_suspended','account_suspended') THEN now() + make_interval(days => LEAST(GREATEST(COALESCE(p_days, 7), 1), 3650)) END;
  INSERT INTO sanctions (user_id, kind, days, note, violation_id) VALUES (p_user, p_kind, p_days, left(p_note, 1000), p_violation_id);
  IF p_kind = 'lifted' THEN
    UPDATE profiles SET suspended_until = NULL, suspension_kind = NULL WHERE user_id = p_user;
  ELSIF v_until IS NOT NULL THEN
    UPDATE profiles SET suspended_until = v_until, suspension_kind = p_kind WHERE user_id = p_user;
    UPDATE products SET is_active = false WHERE seller_id = p_user AND is_active;
    UPDATE services SET is_active = false WHERE provider_id = p_user AND is_active;
    UPDATE jobs SET is_active = false WHERE employer_id = p_user AND is_active;
  END IF;
  IF p_violation_id IS NOT NULL THEN
    UPDATE vendor_violations SET status = 'actioned', penalty_applied = p_kind, admin_notes = left(p_note, 1000), reviewed_at = now() WHERE id = p_violation_id;
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_user, 'warning',
    CASE p_kind WHEN 'warning' THEN 'Avertissement' WHEN 'listings_suspended' THEN 'Annonces suspendues' WHEN 'account_suspended' THEN 'Compte suspendu' ELSE 'Sanction levée' END,
    CASE p_kind WHEN 'lifted' THEN 'Vous pouvez de nouveau publier.' ELSE COALESCE(left(p_note, 300), 'Non-respect des règles de MIYASHI.') ||
      CASE WHEN v_until IS NOT NULL THEN ' Jusqu''au ' || to_char(v_until, 'DD/MM/YYYY') || '.' ELSE '' END END, '{}'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_risk_list(p_min integer DEFAULT 30)
 RETURNS TABLE(user_id uuid, full_name text, email text, score integer, signals jsonb, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Accès admin requis'; END IF;
  RETURN QUERY SELECT r.user_id, p.full_name, u.email::text, r.score, r.signals, r.updated_at
    FROM user_risk_scores r LEFT JOIN profiles p ON p.user_id = r.user_id LEFT JOIN auth.users u ON u.id = r.user_id
    WHERE r.score >= p_min ORDER BY r.score DESC LIMIT 200;
END $function$;

CREATE OR REPLACE FUNCTION public.get_platform_revenue(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_from timestamptz := now() - make_interval(days => LEAST(GREATEST(p_days,1),730));
BEGIN
  IF NOT public.is_staff('finance') THEN RAISE EXCEPTION 'Accès admin requis'; END IF;
  RETURN jsonb_build_object(
    'commission_released', (SELECT COALESCE(sum(platform_commission),0) FROM escrow_transactions WHERE status = 'released' AND COALESCE(released_at, created_at) >= v_from),
    'commission_pending', (SELECT COALESCE(sum(platform_commission),0) FROM escrow_transactions WHERE status = 'held'),
    'delivery_commission', (SELECT COALESCE(sum(commission),0) FROM delivery_requests WHERE status = 'delivered' AND created_at >= v_from),
    'boosts', (SELECT COALESCE(sum(price_paid),0) FROM boosts WHERE created_at >= v_from),
    'gmv', (SELECT COALESCE(sum(total_price),0) FROM orders WHERE created_at >= v_from AND status <> 'cancelled'),
    'orders', (SELECT count(*) FROM orders WHERE created_at >= v_from AND status <> 'cancelled'),
    'escrow_held', (SELECT COALESCE(sum(total_amount),0) FROM escrow_transactions WHERE status = 'held'),
    'wallets_total', (SELECT COALESCE(sum(balance),0) FROM wallets),
    'topups', (SELECT COALESCE(sum(amount),0) FROM fedapay_transactions WHERE credited_at >= v_from),
    'daily', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', day::date,
        'commission', (SELECT COALESCE(sum(platform_commission),0) FROM escrow_transactions WHERE status = 'released' AND COALESCE(released_at, created_at)::date = day::date),
        'boosts', (SELECT COALESCE(sum(price_paid),0) FROM boosts WHERE created_at::date = day::date),
        'gmv', (SELECT COALESCE(sum(total_price),0) FROM orders WHERE created_at::date = day::date AND status <> 'cancelled')) ORDER BY day)
      FROM generate_series(v_from::date, current_date, '1 day') day), '[]'),
    'top_sellers', COALESCE((SELECT jsonb_agg(t) FROM (
      SELECT o.seller_id, pr.full_name, sum(o.total_price) gmv, count(*) orders FROM orders o LEFT JOIN profiles pr ON pr.user_id = o.seller_id
      WHERE o.created_at >= v_from AND o.status <> 'cancelled' GROUP BY o.seller_id, pr.full_name ORDER BY gmv DESC LIMIT 10) t), '[]'));
END $function$;
