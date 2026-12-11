-- Page studio: restaurants and real-estate agencies design their public page (theme from African fabrics,
-- tagline, announcement banner, story, layout, section order, featured dishes or properties),
-- and restaurants adjust the whole menu's prices in one go (rounded to the coin).

ALTER TABLE public.food_places ADD COLUMN IF NOT EXISTS page jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.re_agencies ADD COLUMN IF NOT EXISTS page jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Shared checks; returns the cleaned page. Contact details are refused: customers write through the app.
CREATE OR REPLACE FUNCTION public._page_clean(p jsonb, p_layouts text[], p_sections text[])
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE v jsonb := '{}'; t text; s text[]; k text; lim int;
BEGIN
  t := COALESCE(NULLIF(p->>'theme', ''), 'miyashi');
  IF t NOT IN ('miyashi','kente','indigo','bogolan','savane','hibiscus','nuit','lagune') THEN RAISE EXCEPTION 'Thème inconnu'; END IF;
  v := v || jsonb_build_object('theme', t);
  IF COALESCE(p->>'layout', '') <> '' THEN
    IF NOT (p->>'layout' = ANY (p_layouts)) THEN RAISE EXCEPTION 'Mise en page inconnue'; END IF;
    v := v || jsonb_build_object('layout', p->>'layout');
  END IF;
  IF COALESCE(p->>'hero', '') <> '' THEN
    IF p->>'hero' NOT IN ('cover','split','minimal') THEN RAISE EXCEPTION 'Style d''en-tête inconnu'; END IF;
    v := v || jsonb_build_object('hero', p->>'hero');
  END IF;
  IF COALESCE(p->>'font', '') <> '' THEN
    IF p->>'font' NOT IN ('moderne','classique','arrondi') THEN RAISE EXCEPTION 'Police inconnue'; END IF;
    v := v || jsonb_build_object('font', p->>'font');
  END IF;
  FOREACH k IN ARRAY ARRAY['tagline','announcement','story'] LOOP
    IF COALESCE(btrim(p->>k), '') <> '' THEN
      lim := (jsonb_build_object('tagline', 90, 'announcement', 140, 'story', 800) ->> k)::int;
      IF char_length(btrim(p->>k)) > lim THEN
        RAISE EXCEPTION '% : % caractères au maximum', jsonb_build_object('tagline', 'Slogan', 'announcement', 'Annonce', 'story', 'Histoire') ->> k, lim;
      END IF;
      IF (SELECT hits FROM public.mask_contacts(btrim(p->>k))) > 0 THEN
        RAISE EXCEPTION 'Pas de numéro, d''e-mail ni de lien sur la page : vos clients vous écrivent dans l''application';
      END IF;
      v := v || jsonb_build_object(k, btrim(p->>k));
    END IF;
  END LOOP;
  IF jsonb_typeof(p->'sections') = 'array' THEN
    SELECT array_agg(x ORDER BY o) INTO s FROM (SELECT DISTINCT ON (x) x, o FROM jsonb_array_elements_text(p->'sections') WITH ORDINALITY e(x, o) WHERE x = ANY (p_sections) ORDER BY x, o) z;
    v := v || jsonb_build_object('sections', to_jsonb(COALESCE(s, '{}')));
  END IF;
  IF jsonb_typeof(p->'hidden') = 'array' THEN
    v := v || jsonb_build_object('hidden', (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]') FROM jsonb_array_elements_text(p->'hidden') x WHERE x = ANY (p_sections)));
  END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.food_save_page(p_place uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb; f uuid[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public._food_can(p_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF NOT public.hit_rate_limit('food_page:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez dans un moment'; END IF;
  v := public._page_clean(p, ARRAY['photos','liste','compact'], ARRAY['specials','signature','menu','passes','story','reviews','infos']);
  IF jsonb_typeof(p->'featured') = 'array' THEN
    SELECT array_agg(i.id) INTO f FROM food_items i
    WHERE i.place_id = p_place AND i.deleted_at IS NULL AND i.id::text IN (SELECT jsonb_array_elements_text(p->'featured') LIMIT 6);
    v := v || jsonb_build_object('featured', to_jsonb(COALESCE(f, '{}')));
  END IF;
  UPDATE food_places SET page = v, updated_at = now() WHERE id = p_place;
  RETURN jsonb_build_object('success', true, 'page', v);
END $$;

CREATE OR REPLACE FUNCTION public.re_save_page(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb; a re_agencies; f uuid[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT x.* INTO a FROM re_agencies x WHERE x.owner_id = auth.uid()
     OR EXISTS (SELECT 1 FROM re_agency_members m WHERE m.agency_id = x.id AND m.user_id = auth.uid() AND m.status = 'active' AND m.role = 'manager') LIMIT 1;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Créez d''abord votre agence ou vitrine'; END IF;
  IF NOT public.hit_rate_limit('re_page:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez dans un moment'; END IF;
  v := public._page_clean(p, ARRAY['grille','liste','vitrine'], ARRAY['featured','listings','story','services','team']);
  IF jsonb_typeof(p->'featured') = 'array' THEN
    SELECT array_agg(l.id) INTO f FROM re_listings l
    WHERE l.agency_id = a.id AND l.id::text IN (SELECT jsonb_array_elements_text(p->'featured') LIMIT 6);
    v := v || jsonb_build_object('featured', to_jsonb(COALESCE(f, '{}')));
  END IF;
  UPDATE re_agencies SET page = v, updated_at = now() WHERE id = a.id;
  RETURN jsonb_build_object('success', true, 'page', v);
END $$;

-- Whole-menu price change: +/- a percentage, rounded to the coin (5, 10, 25, 50 or 100 F), optionally one category.
CREATE OR REPLACE FUNCTION public.food_bulk_price(p_place uuid, p_percent numeric, p_round integer DEFAULT 50, p_category uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public._food_can(p_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF p_percent IS NULL OR p_percent = 0 OR p_percent < -50 OR p_percent > 50 THEN RAISE EXCEPTION 'Variation entre -50 %% et +50 %%'; END IF;
  IF p_round NOT IN (5, 10, 25, 50, 100) THEN RAISE EXCEPTION 'Arrondi : 5, 10, 25, 50 ou 100 F'; END IF;
  IF NOT public.hit_rate_limit('food_bulk:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop de changements de prix, réessayez plus tard'; END IF;
  UPDATE food_items SET price = GREATEST(p_round, round(price * (1 + p_percent / 100) / p_round) * p_round), updated_at = now()
  WHERE place_id = p_place AND deleted_at IS NULL AND (p_category IS NULL OR category_id = p_category);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'changed', n);
END $$;

REVOKE EXECUTE ON FUNCTION public._page_clean(jsonb, text[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.food_save_page(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.re_save_page(jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.food_bulk_price(uuid, numeric, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.food_save_page(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.re_save_page(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.food_bulk_price(uuid, numeric, integer, uuid) TO authenticated;

-- Public pages carry the design.
CREATE OR REPLACE FUNCTION public.food_place_public(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_today date; me uuid := auth.uid();
BEGIN
  SELECT * INTO f FROM food_places WHERE slug = p_slug OR id::text = p_slug;
  IF NOT FOUND OR (f.status <> 'published' AND NOT public._food_can(f.id)) THEN RETURN NULL; END IF;
  v_today := public._food_local(f.country)::date;
  RETURN public._food_card(f) || jsonb_build_object(
    'status', f.status, 'page', f.page, 'description', f.description, 'address', f.address, 'landmark', f.landmark, 'photos', f.photos, 'opening_hours', f.opening_hours,
    'min_order', f.min_order, 'accepts_preorder', f.accepts_preorder, 'allow_pay_later', f.allow_pay_later, 'vehicle', f.vehicle,
    'wifi', f.wifi, 'parking', f.parking, 'air_conditioned', f.air_conditioned, 'terrace', f.terrace, 'tables_count', f.tables_count,
    'reservation_deposit', f.reservation_deposit, 'loyalty_value', f.loyalty_value, 'paused', f.paused, 'closed_until', f.closed_until, 'closed_note', f.closed_note,
    'busy', f.busy_until > now(), 'today', v_today, 'local_time', to_char(public._food_local(f.country), 'HH24:MI'),
    'categories', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) ORDER BY c.position, c.name), '[]') FROM food_categories c WHERE c.place_id = f.id),
    'items', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id, 'category_id', i.category_id, 'name', i.name, 'description', i.description, 'photo_url', i.photo_url,
        'price', i.price, 'options', i.options, 'tags', i.tags, 'allergens', i.allergens, 'spicy', i.spicy, 'prep_minutes', i.prep_minutes,
        'on_now', public._food_item_on(i, f.country), 'available_days', i.available_days, 'available_from', i.available_from, 'available_to', i.available_to,
        'left_today', CASE WHEN i.daily_limit IS NULL THEN NULL WHEN i.sold_on = v_today THEN GREATEST(i.daily_limit - i.sold_count, 0) ELSE i.daily_limit END)
        ORDER BY i.position, i.name), '[]') FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL AND i.available),
    'specials', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description, 'photo_url', COALESCE(s.photo_url, i.photo_url),
        'price', s.price, 'old_price', s.old_price, 'kind', s.kind, 'left', CASE WHEN s.portions IS NULL THEN NULL ELSE GREATEST(s.portions - s.sold, 0) END,
        'available_from', s.available_from, 'available_to', s.available_to, 'options', COALESCE(i.options, '[]')) ORDER BY s.kind, s.created_at), '[]')
      FROM food_specials s LEFT JOIN food_items i ON i.id = s.item_id WHERE s.place_id = f.id AND s.day = v_today),
    'week_plan', (SELECT COALESCE(jsonb_agg(jsonb_build_object('weekday', w.weekday, 'name', w.name, 'price', w.price) ORDER BY w.weekday, w.name), '[]')
      FROM food_special_plans w WHERE w.place_id = f.id AND w.active),
    'passes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'description', x.description, 'meals', x.meals, 'price', x.price,
        'valid_days', x.valid_days, 'meal_value', round(x.price / x.meals)) ORDER BY x.price), '[]') FROM food_passes x WHERE x.place_id = f.id AND x.active),
    'reviews', (SELECT COALESCE(jsonb_agg(r ORDER BY r->>'created_at' DESC), '[]') FROM (SELECT jsonb_build_object('rating', v.rating, 'taste', v.taste, 'speed', v.speed,
        'comment', v.comment, 'reply', v.reply, 'created_at', v.created_at, 'name', public.first_name_of(v.customer_id)) r
      FROM food_reviews v WHERE v.place_id = f.id AND NOT v.hidden ORDER BY v.created_at DESC LIMIT 20) z),
    'me', CASE WHEN me IS NULL THEN NULL ELSE jsonb_build_object(
      'following', EXISTS (SELECT 1 FROM food_follows WHERE place_id = f.id AND user_id = me),
      'loyalty', (SELECT jsonb_build_object('stamps', l.stamps, 'rewards', l.rewards) FROM food_loyalty l WHERE l.place_id = f.id AND l.user_id = me),
      'passes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', w.id, 'meals_left', w.meals_left, 'meal_value', w.meal_value, 'expires_at', w.expires_at)), '[]')
        FROM food_pass_wallets w WHERE w.place_id = f.id AND w.user_id = me AND w.status = 'active' AND w.meals_left > 0 AND w.expires_at > now()),
      'deposit_credit', (SELECT COALESCE(sum(r.credit_left), 0) FROM food_reservations r WHERE r.place_id = f.id AND r.customer_id = me AND r.status = 'seated'
        AND public._food_local(f.country, r.at)::date = v_today),
      'can_manage', public._food_can(f.id)) END);
END $function$
;

CREATE OR REPLACE FUNCTION public.re_agency_public(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a re_agencies;
BEGIN
  SELECT * INTO a FROM re_agencies WHERE slug = p_slug AND status = 'approved';
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  RETURN jsonb_build_object('found', true, 'name', a.name, 'slug', a.slug, 'logo_url', a.logo_url, 'cover_url', a.cover_url, 'city', a.city, 'country', a.country,
    'description', a.description, 'page', a.page, 'opening_hours', a.opening_hours, 'services', a.services, 'since', a.created_at,
    'agents', 1 + (SELECT count(*) FROM re_agency_members m WHERE m.agency_id = a.id AND m.status = 'active'),
    'deals', (SELECT count(*) FROM re_deals d WHERE d.agency_id = a.id AND d.status IN ('active','completed')),
    'listings', (SELECT COALESCE(jsonb_agg(public._re_card(l) ORDER BY l.published_at DESC), '[]') FROM re_listings l WHERE l.agency_id = a.id AND l.status = 'published'));
END $function$
;
