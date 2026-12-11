-- Spaces, round 2: Conducteur (taxi, zem, car rental and rental agencies), Restaurateur and Immobilier become
-- real spaces with the same rules as the others; an account can hold up to 4 professional spaces.
-- Compatibility: only true conflicts of interest are refused (see role_conflicts); the rest combine freely.

CREATE OR REPLACE FUNCTION public.space_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$ SELECT 4 $$;

CREATE OR REPLACE FUNCTION public.space_label(p_role app_role) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE p_role WHEN 'buyer' THEN 'Acheteur' WHEN 'seller' THEN 'Vendeur' WHEN 'provider' THEN 'Prestataire' WHEN 'freelance' THEN 'Freelance'
    WHEN 'employer' THEN 'Recruteur' WHEN 'driver' THEN 'Livreur' WHEN 'chauffeur' THEN 'Conducteur' WHEN 'restaurateur' THEN 'Restaurateur'
    WHEN 'immobilier' THEN 'Immobilier' ELSE 'Administrateur' END
$$;

INSERT INTO public.role_conflicts (role_a, role_b, reason)
SELECT v.a::public.app_role, v.b::public.app_role, v.r FROM (VALUES
  ('restaurateur', 'freelance', 'un restaurant est une activité commerciale ; l''espace Freelance est réservé aux personnes qui cherchent des missions et des emplois'),
  ('restaurateur', 'driver', 'un livreur MIYASHI voit les commandes des restaurants voisins et sa preuve de remise libère le paiement : un restaurateur ne peut pas livrer pour ses concurrents ni valider ses propres livraisons')
) v(a, b, r)
WHERE NOT EXISTS (SELECT 1 FROM public.role_conflicts c WHERE (c.role_a::text = v.a AND c.role_b::text = v.b) OR (c.role_a::text = v.b AND c.role_b::text = v.a));

-- Opening a restaurant, publishing a property, registering a vehicle or a rental agency needs the matching space.
-- Staff and agents invited by an owner work through the owner's place, so they need nothing.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES ('food_places', 'owner_id', 'restaurateur'), ('re_listings', 'owner_id', 'immobilier'), ('re_agencies', 'owner_id', 'immobilier'),
                                 ('mobility_vehicles', 'owner_id', 'chauffeur'), ('mobility_agencies', 'owner_id', 'chauffeur')) x(tbl, col, role) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS enforce_space ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER enforce_space BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_space(%L, %L, %L)', t.tbl, t.col, '-', t.role);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_role text := NEW.raw_user_meta_data ->> 'role';
BEGIN
  INSERT INTO public.profiles (user_id, full_name, phone)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'), NEW.phone)
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'buyer') ON CONFLICT (user_id, role) DO NOTHING;
  IF v_role IN ('seller', 'provider', 'freelance', 'employer', 'chauffeur', 'restaurateur', 'immobilier') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, v_role::public.app_role) ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  INSERT INTO public.wallets (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $function$

;

CREATE OR REPLACE FUNCTION public.after_role_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO user_role_events (user_id, role, action, actor_id) VALUES (NEW.user_id, NEW.role, 'activated', auth.uid());
    RETURN NEW;
  END IF;
  -- Account deletion cascades here: nothing left to hide or record.
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN RETURN OLD; END IF;
  INSERT INTO user_role_events (user_id, role, action, actor_id) VALUES (OLD.user_id, OLD.role, 'deactivated', auth.uid());
  IF public.has_role(OLD.user_id, 'admin') THEN RETURN OLD; END IF;
  CASE OLD.role
    WHEN 'seller' THEN
      UPDATE products SET is_active = false WHERE seller_id = OLD.user_id AND is_active;
      IF NOT public.has_role(OLD.user_id, 'provider') THEN
        UPDATE promo_codes SET is_active = false WHERE seller_id = OLD.user_id AND is_active;
        UPDATE promotions SET is_active = false WHERE user_id = OLD.user_id AND is_active;
      END IF;
    WHEN 'provider' THEN
      UPDATE services SET is_active = false WHERE provider_id = OLD.user_id AND is_active;
      UPDATE provider_profiles SET is_available = false WHERE user_id = OLD.user_id;
      UPDATE quotes SET status = 'cancelled' WHERE provider_id = OLD.user_id AND status = 'sent';
      IF NOT public.has_role(OLD.user_id, 'seller') THEN
        UPDATE promo_codes SET is_active = false WHERE seller_id = OLD.user_id AND is_active;
        UPDATE promotions SET is_active = false WHERE user_id = OLD.user_id AND is_active;
      END IF;
    WHEN 'employer' THEN
      UPDATE jobs SET is_active = false WHERE employer_id = OLD.user_id AND is_active;
    WHEN 'freelance' THEN
      UPDATE freelance_profiles SET open_to_work = false WHERE user_id = OLD.user_id;
      UPDATE applications SET stage = 'withdrawn' WHERE freelance_id = OLD.user_id AND stage IN ('new', 'screening', 'shortlisted');
    WHEN 'driver' THEN
      UPDATE driver_profiles SET is_available = false WHERE user_id = OLD.user_id;
      UPDATE delivery_requests SET driver_id = NULL WHERE driver_id = OLD.user_id AND status = 'pending';
    WHEN 'chauffeur' THEN
      UPDATE mobility_vehicles SET is_available = false WHERE owner_id = OLD.user_id AND is_available;
    WHEN 'restaurateur' THEN
      UPDATE food_places SET paused = true WHERE owner_id = OLD.user_id AND NOT paused;
    WHEN 'immobilier' THEN
      UPDATE re_listings SET status = 'paused' WHERE owner_id = OLD.user_id AND status = 'published';
    ELSE NULL;
  END CASE;
  RETURN OLD;
END $function$

;

CREATE OR REPLACE FUNCTION public.deactivate_own_role(p_role app_role)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); n int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_role IN ('admin', 'buyer') THEN RAISE EXCEPTION 'Cet espace ne peut pas être fermé'; END IF;
  IF NOT public.has_role(v_uid, p_role) THEN RETURN jsonb_build_object('success', true); END IF;
  IF p_role IN ('seller', 'provider') THEN
    SELECT count(*) INTO n FROM orders WHERE seller_id = v_uid AND status NOT IN ('completed', 'cancelled', 'refunded')
      AND CASE WHEN p_role = 'seller' THEN product_id IS NOT NULL ELSE service_id IS NOT NULL END;
    IF n > 0 THEN RAISE EXCEPTION '% commande(s) en cours : terminez-les avant de fermer l''espace %.', n, public.space_label(p_role); END IF;
  END IF;
  IF p_role = 'provider' AND EXISTS (SELECT 1 FROM bookings WHERE provider_id = v_uid AND status = 'confirmed' AND starts_at > now()) THEN
    RAISE EXCEPTION 'Vous avez des rendez-vous à venir : honorez-les ou annulez-les avant de fermer l''espace Prestataire.';
  END IF;
  IF p_role = 'employer' THEN
    IF EXISTS (SELECT 1 FROM interviews WHERE employer_id = v_uid AND status IN ('scheduled', 'in_progress')) THEN
      RAISE EXCEPTION 'Vous avez des entretiens prévus : annulez-les ou terminez-les avant de fermer l''espace Recruteur.';
    END IF;
    IF EXISTS (SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.employer_id = v_uid AND a.stage = 'offer') THEN
      RAISE EXCEPTION 'Des propositions d''embauche attendent une réponse : clôturez-les avant de fermer l''espace Recruteur.';
    END IF;
  END IF;
  IF p_role = 'freelance' THEN
    IF EXISTS (SELECT 1 FROM interviews WHERE candidate_id = v_uid AND status IN ('scheduled', 'in_progress')) THEN
      RAISE EXCEPTION 'Vous avez des entretiens prévus : passez-les ou prévenez le recruteur avant de fermer l''espace Freelance.';
    END IF;
    IF EXISTS (SELECT 1 FROM applications WHERE freelance_id = v_uid AND stage IN ('interview', 'offer')) THEN
      RAISE EXCEPTION 'Des candidatures sont en entretien ou en proposition : retirez-les avant de fermer l''espace Freelance.';
    END IF;
  END IF;
  IF p_role = 'driver' AND EXISTS (SELECT 1 FROM delivery_requests WHERE driver_id = v_uid AND status IN ('accepted', 'picked_up')) THEN
    RAISE EXCEPTION 'Terminez vos courses en cours avant de fermer l''espace Livreur.';
  END IF;
  IF p_role = 'chauffeur' AND EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = v_uid AND status IN ('accepted', 'arrived', 'in_progress', 'disputed')) THEN
    RAISE EXCEPTION 'Terminez vos courses et locations en cours avant de fermer l''espace Conducteur.';
  END IF;
  IF p_role = 'restaurateur' THEN
    SELECT count(*) INTO n FROM food_orders o JOIN food_places f ON f.id = o.place_id
    WHERE f.owner_id = v_uid AND o.status IN ('placed', 'accepted', 'preparing', 'ready', 'delivering');
    IF n > 0 THEN RAISE EXCEPTION '% commande(s) en cuisine ou en livraison : servez-les avant de fermer l''espace Restaurateur.', n; END IF;
  END IF;
  IF p_role = 'immobilier' THEN
    IF EXISTS (SELECT 1 FROM re_deals WHERE host_id = v_uid AND status IN ('awaiting_payment', 'paid', 'active', 'ending', 'disputed')) THEN
      RAISE EXCEPTION 'Des locations ou ventes sont en cours (loyers, cautions) : clôturez-les avant de fermer l''espace Immobilier.';
    END IF;
    IF EXISTS (SELECT 1 FROM re_visits WHERE host_id = v_uid AND status = 'confirmed' AND at > now()) THEN
      RAISE EXCEPTION 'Des visites sont prévues : annulez-les ou faites-les avant de fermer l''espace Immobilier.';
    END IF;
  END IF;
  DELETE FROM user_roles WHERE user_id = v_uid AND role = p_role;
  RETURN jsonb_build_object('success', true);
END $function$

;

CREATE OR REPLACE FUNCTION public.get_space_options()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_admin boolean; v_roles public.app_role[]; v_used int; r public.app_role; v_out jsonb := '[]';
        v_reason text; v_with public.app_role; v_from timestamptz; v_closed record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  v_admin := public.has_role(v_uid, 'admin');
  SELECT COALESCE(array_agg(role), '{}') INTO v_roles FROM user_roles WHERE user_id = v_uid;
  SELECT count(*) INTO v_used FROM unnest(v_roles) x WHERE x NOT IN ('buyer', 'admin');
  FOREACH r IN ARRAY ARRAY['seller', 'provider', 'freelance', 'employer', 'driver', 'chauffeur', 'restaurateur', 'immobilier']::public.app_role[] LOOP
    v_reason := NULL; v_with := NULL; v_from := NULL;
    IF NOT (r = ANY (v_roles)) AND NOT v_admin THEN
      SELECT x, public.roles_conflict(r, x) INTO v_with, v_reason FROM unnest(v_roles) x WHERE public.roles_conflict(r, x) IS NOT NULL LIMIT 1;
      IF v_reason IS NOT NULL THEN
        v_reason := 'Incompatible avec votre espace ' || public.space_label(v_with) || ' : ' || v_reason || '.';
      ELSIF v_used >= public.space_limit() THEN
        v_reason := 'Maximum de ' || public.space_limit() || ' espaces professionnels atteint : fermez-en un pour ouvrir celui-ci.';
      ELSE
        SELECT e.role, e.created_at INTO v_closed FROM user_role_events e
        WHERE e.user_id = v_uid AND e.action = 'deactivated' AND e.created_at > now() - public.space_cooldown() AND public.roles_conflict(r, e.role) IS NOT NULL
        ORDER BY e.created_at DESC LIMIT 1;
        IF FOUND THEN
          v_from := v_closed.created_at + public.space_cooldown();
          v_reason := 'Vous avez fermé l''espace ' || public.space_label(v_closed.role) || ' récemment : ouverture possible à partir du ' || to_char(v_from, 'DD/MM/YYYY') || '.';
        END IF;
      END IF;
    END IF;
    v_out := v_out || jsonb_build_object('role', r, 'label', public.space_label(r), 'active', r = ANY (v_roles), 'available', r = ANY (v_roles) OR v_reason IS NULL,
      'reason', v_reason, 'conflict_with', v_with, 'available_from', v_from,
      'needs_registration', r = 'driver' AND NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = v_uid));
  END LOOP;
  RETURN jsonb_build_object('is_admin', v_admin, 'limit', public.space_limit(), 'used', v_used, 'roles', v_out,
    'conflicts', (SELECT COALESCE(jsonb_agg(jsonb_build_object('a', role_a, 'b', role_b, 'reason', reason)), '[]') FROM role_conflicts));
END $function$
;

-- Anyone who already runs a restaurant, a property or a vehicle keeps working: they get the space (outside the limit, as before the rule).
INSERT INTO public.user_roles (user_id, role)
SELECT DISTINCT u, r::public.app_role FROM (
  SELECT owner_id u, 'restaurateur' r FROM public.food_places UNION SELECT owner_id, 'immobilier' FROM public.re_listings
  UNION SELECT owner_id, 'immobilier' FROM public.re_agencies UNION SELECT owner_id, 'chauffeur' FROM public.mobility_vehicles
  UNION SELECT owner_id, 'chauffeur' FROM public.mobility_agencies) s
WHERE u IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = s.u AND x.role::text = s.r)
ON CONFLICT DO NOTHING;
