-- Only the people who hold a space can offer what it covers; everyone else can only browse and buy.
--   Restaurateur: restaurant page, menu, dishes of the day, passes, reopening a paused restaurant
--   Immobilier:   listings (submitting, publishing, putting back online) and working as an agency's agent
--   Conducteur:   vehicles going available, accepting or driving a trip, driving for a rental agency
-- Creating the restaurant, agency, listing or vehicle itself was already guarded (enforce_space); these close
-- the paths that stayed open after a space was closed, or that went through a child table.
-- (A freelance already cannot recruit: no Recruteur space, no job offers, no talent search, no interviews.)

-- Raises unless p_user holds the space. Service and maintenance jobs (no user, no API role) pass.
CREATE OR REPLACE FUNCTION public._require_space(p_user uuid, p_role public.app_role)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  IF auth.uid() IS NULL AND COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') NOT IN ('anon', 'authenticated') THEN RETURN; END IF;
  IF public.space_ok(p_user, p_role) THEN RETURN; END IF;
  RAISE EXCEPTION 'Réservé à l''espace % : activez-le depuis votre tableau de bord.', public.space_label(p_role) USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public._require_space(uuid, public.app_role) FROM PUBLIC, anon, authenticated;

-- ── Restaurants ─────────────────────────────────────────────────────────────
-- Dishes, categories, dishes of the day, plans and passes belong to a restaurant whose owner must hold the space
-- (staff work for that owner, so the owner's space is what counts).
CREATE OR REPLACE FUNCTION public.guard_food_offer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Only putting a dish back on the menu counts as offering again.
    IF TG_TABLE_NAME <> 'food_items' OR NOT (COALESCE(NEW.available, false) AND NOT COALESCE(OLD.available, false)) THEN RETURN NEW; END IF;
  END IF;
  SELECT owner_id INTO v_owner FROM food_places WHERE id = NEW.place_id;
  PERFORM public._require_space(v_owner, 'restaurateur');
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['food_items', 'food_categories', 'food_specials', 'food_special_plans', 'food_passes'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS guard_food_offer ON public.%I', t);
    IF t = 'food_items' THEN
      EXECUTE format('CREATE TRIGGER guard_food_offer BEFORE INSERT OR UPDATE OF available ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_food_offer()', t);
    ELSE
      EXECUTE format('CREATE TRIGGER guard_food_offer BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_food_offer()', t);
    END IF;
  END LOOP;
END $$;

-- Reopening a paused restaurant, or publishing it, needs the space.
CREATE OR REPLACE FUNCTION public.guard_food_place_open()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (COALESCE(OLD.paused, false) AND NOT COALESCE(NEW.paused, false))
     OR (NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published') THEN
    PERFORM public._require_space(NEW.owner_id, 'restaurateur');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_food_place_open ON public.food_places;
CREATE TRIGGER guard_food_place_open BEFORE UPDATE OF paused, status ON public.food_places
  FOR EACH ROW EXECUTE FUNCTION public.guard_food_place_open();

-- ── Real estate ────────────────────────────────────────────────────────────
-- Submitting a listing for review, publishing it or putting it back online needs the space.
CREATE OR REPLACE FUNCTION public.guard_re_listing_publish()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('pending', 'published') AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public._require_space(NEW.owner_id, 'immobilier');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_re_listing_publish ON public.re_listings;
CREATE TRIGGER guard_re_listing_publish BEFORE UPDATE OF status ON public.re_listings
  FOR EACH ROW EXECUTE FUNCTION public.guard_re_listing_publish();

-- An agency's agents publish and manage properties: they hold the Immobilier space too.
CREATE OR REPLACE FUNCTION public.guard_re_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    PERFORM public._require_space(NEW.user_id, 'immobilier');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_re_member ON public.re_agency_members;
CREATE TRIGGER guard_re_member BEFORE INSERT OR UPDATE OF status ON public.re_agency_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_re_member();

-- ── Transport ──────────────────────────────────────────────────────────────
-- A vehicle going available (back online) needs its owner's Conducteur space, not only its creation.
DROP TRIGGER IF EXISTS enforce_space ON public.mobility_vehicles;
CREATE TRIGGER enforce_space BEFORE INSERT OR UPDATE ON public.mobility_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_space('owner_id', 'is_available', 'chauffeur');

-- Driving for a rental agency is driving: the driver holds the Conducteur space.
CREATE OR REPLACE FUNCTION public.guard_agency_driver()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    PERFORM public._require_space(NEW.driver_id, 'chauffeur');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_agency_driver ON public.mobility_agency_drivers;
CREATE TRIGGER guard_agency_driver BEFORE INSERT OR UPDATE OF status ON public.mobility_agency_drivers
  FOR EACH ROW EXECUTE FUNCTION public.guard_agency_driver();

-- Whoever takes a trip (the provider) and whoever drives it hold the Conducteur space.
CREATE OR REPLACE FUNCTION public.guard_trip_provider()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.provider_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.provider_id IS DISTINCT FROM NEW.provider_id) THEN
    PERFORM public._require_space(NEW.provider_id, 'chauffeur');
  END IF;
  IF NEW.driver_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.driver_id IS DISTINCT FROM NEW.driver_id) THEN
    PERFORM public._require_space(NEW.driver_id, 'chauffeur');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_trip_provider ON public.mobility_trips;
CREATE TRIGGER guard_trip_provider BEFORE INSERT OR UPDATE OF provider_id, driver_id ON public.mobility_trips
  FOR EACH ROW EXECUTE FUNCTION public.guard_trip_provider();

-- Trigger functions are not called directly.
REVOKE ALL ON FUNCTION public.guard_food_offer(), public.guard_food_place_open(), public.guard_re_listing_publish(),
  public.guard_re_member(), public.guard_agency_driver(), public.guard_trip_provider() FROM PUBLIC, anon, authenticated;
