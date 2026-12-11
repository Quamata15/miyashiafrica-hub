-- MIYASHI Resto: restaurants, maquis, fast-foods, cantines, street food, caterers. Menu with options and prices,
-- dishes of the day with limited portions, weekly plan, orders on site (table QR), take-away and delivery by MIYASHI
-- couriers, kitchen screen, table bookings with deposit, catering quotes, prepaid meal passes (cantine), stamp cards,
-- followers told about the dish of the day, reviews, hygiene check by MIYASHI.
-- Money always moves in the app (wallet, escrow until the meal is handed over). Never cash.
-- Every write goes through a SECURITY DEFINER function; tables are read through RPCs (and RLS for live updates).

-- 0. Settings -------------------------------------------------------------------------------------------
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('food_commission_pct', '5', 'Restauration : commission MIYASHI (%) sur les commandes à emporter et livrées'),
  ('food_dinein_commission_pct', '2', 'Restauration : commission MIYASHI (%) sur les commandes sur place (QR de table)'),
  ('food_catering_commission_pct', '5', 'Restauration : commission MIYASHI (%) sur les commandes traiteur'),
  ('food_accept_minutes', '15', 'Restauration : minutes pour accepter une commande avant remboursement automatique'),
  ('food_auto_complete_hours', '6', 'Restauration : heures après « prête » avant clôture automatique (emporter, sur place)'),
  ('food_catering_release_days', '2', 'Restauration : jours après l''événement avant versement automatique au traiteur')
ON CONFLICT (key) DO NOTHING;

-- 1. Tables ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.food_places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  kind text NOT NULL DEFAULT 'restaurant' CHECK (kind IN ('restaurant','maquis','fast_food','cantine','bar_resto','patisserie','traiteur','street_food','food_truck','jus_glaces')),
  cuisines text[] NOT NULL DEFAULT '{}',
  description text CHECK (char_length(description) <= 1500),
  country text NOT NULL DEFAULT 'TG', city text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 80), district text CHECK (char_length(district) <= 80),
  address text NOT NULL CHECK (char_length(address) BETWEEN 3 AND 300), landmark text CHECK (char_length(landmark) <= 200),
  lat double precision, lng double precision,
  logo_url text, cover_url text, photos text[] NOT NULL DEFAULT '{}',
  opening_hours jsonb NOT NULL DEFAULT '{}',
  modes text[] NOT NULL DEFAULT '{sur_place,emporter}',
  min_order numeric NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  prep_minutes integer NOT NULL DEFAULT 20 CHECK (prep_minutes BETWEEN 2 AND 240),
  busy_until timestamptz, busy_extra_minutes integer NOT NULL DEFAULT 0,
  paused boolean NOT NULL DEFAULT false, closed_until date, closed_note text CHECK (char_length(closed_note) <= 200),
  accepts_preorder boolean NOT NULL DEFAULT true, allow_pay_later boolean NOT NULL DEFAULT true,
  delivery_radius_km numeric NOT NULL DEFAULT 8 CHECK (delivery_radius_km BETWEEN 1 AND 60), vehicle text NOT NULL DEFAULT 'moto' CHECK (vehicle IN ('moto','tricycle','voiture','camionnette')),
  price_level integer NOT NULL DEFAULT 1 CHECK (price_level BETWEEN 1 AND 3),
  halal boolean NOT NULL DEFAULT false, wifi boolean NOT NULL DEFAULT false, parking boolean NOT NULL DEFAULT false, air_conditioned boolean NOT NULL DEFAULT false, terrace boolean NOT NULL DEFAULT false,
  tables_count integer NOT NULL DEFAULT 0 CHECK (tables_count BETWEEN 0 AND 500),
  takes_reservations boolean NOT NULL DEFAULT false, reservation_deposit numeric NOT NULL DEFAULT 0 CHECK (reservation_deposit >= 0),
  does_catering boolean NOT NULL DEFAULT false,
  loyalty_every integer CHECK (loyalty_every IS NULL OR loyalty_every BETWEEN 3 AND 30), loyalty_value numeric NOT NULL DEFAULT 0 CHECK (loyalty_value >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','suspended')),
  hygiene_status text NOT NULL DEFAULT 'none' CHECK (hygiene_status IN ('none','pending','verified','rejected')), hygiene_doc_path text, hygiene_note text,
  rating numeric NOT NULL DEFAULT 0, reviews_count integer NOT NULL DEFAULT 0, orders_count integer NOT NULL DEFAULT 0,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz
);
CREATE INDEX IF NOT EXISTS food_places_owner ON public.food_places (owner_id);
CREATE INDEX IF NOT EXISTS food_places_city ON public.food_places (status, city);

CREATE TABLE IF NOT EXISTS public.food_staff (
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('manager','cashier','kitchen','waiter')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX IF NOT EXISTS food_staff_user ON public.food_staff (user_id);

CREATE TABLE IF NOT EXISTS public.food_invites (
  code text PRIMARY KEY, place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('manager','cashier','kitchen','waiter')),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', used_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_invites_place ON public.food_invites (place_id);

CREATE TABLE IF NOT EXISTS public.food_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60), position integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS food_categories_place ON public.food_categories (place_id, position);

CREATE TABLE IF NOT EXISTS public.food_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.food_categories (id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80), description text CHECK (char_length(description) <= 500),
  photo_url text, price numeric NOT NULL CHECK (price >= 0 AND price <= 10000000),
  options jsonb NOT NULL DEFAULT '[]', tags text[] NOT NULL DEFAULT '{}', allergens text[] NOT NULL DEFAULT '{}',
  spicy integer NOT NULL DEFAULT 0 CHECK (spicy BETWEEN 0 AND 3), prep_minutes integer CHECK (prep_minutes BETWEEN 1 AND 240),
  available boolean NOT NULL DEFAULT true, available_days integer[], available_from time, available_to time,
  daily_limit integer CHECK (daily_limit IS NULL OR daily_limit > 0), sold_on date, sold_count integer NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_items_place ON public.food_items (place_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS food_items_category ON public.food_items (category_id);

CREATE TABLE IF NOT EXISTS public.food_special_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  weekday integer NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80), description text CHECK (char_length(description) <= 400),
  photo_url text, price numeric NOT NULL CHECK (price > 0), portions integer CHECK (portions IS NULL OR portions > 0),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_special_plans_place ON public.food_special_plans (place_id, weekday);

CREATE TABLE IF NOT EXISTS public.food_specials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.food_special_plans (id) ON DELETE SET NULL,
  item_id uuid REFERENCES public.food_items (id) ON DELETE SET NULL,
  day date NOT NULL, kind text NOT NULL DEFAULT 'plat_du_jour' CHECK (kind IN ('plat_du_jour','anti_gaspi','promo')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80), description text CHECK (char_length(description) <= 400),
  photo_url text, price numeric NOT NULL CHECK (price > 0), old_price numeric CHECK (old_price IS NULL OR old_price > 0),
  portions integer CHECK (portions IS NULL OR portions > 0), sold integer NOT NULL DEFAULT 0,
  available_from time, available_to time, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_specials_day ON public.food_specials (day, place_id);
CREATE UNIQUE INDEX IF NOT EXISTS food_specials_plan_day ON public.food_specials (plan_id, day) WHERE plan_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.food_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80), description text CHECK (char_length(description) <= 300),
  meals integer NOT NULL CHECK (meals BETWEEN 2 AND 90), price numeric NOT NULL CHECK (price > 0), valid_days integer NOT NULL DEFAULT 30 CHECK (valid_days BETWEEN 5 AND 120),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_passes_place ON public.food_passes (place_id);

CREATE TABLE IF NOT EXISTS public.food_pass_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id uuid NOT NULL REFERENCES public.food_passes (id) ON DELETE RESTRICT,
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  meals_total integer NOT NULL, meals_left integer NOT NULL CHECK (meals_left >= 0), meal_value numeric NOT NULL,
  paid numeric NOT NULL, expires_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','used','expired','refunded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_pass_wallets_user ON public.food_pass_wallets (user_id, status);
CREATE INDEX IF NOT EXISTS food_pass_wallets_place ON public.food_pass_wallets (place_id);
CREATE INDEX IF NOT EXISTS food_pass_wallets_pass ON public.food_pass_wallets (pass_id);

CREATE TABLE IF NOT EXISTS public.food_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE,
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  at timestamptz NOT NULL, party integer NOT NULL CHECK (party BETWEEN 1 AND 300),
  occasion text CHECK (char_length(occasion) <= 60), note text CHECK (char_length(note) <= 500),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','declined','cancelled','seated','no_show','expired')),
  deposit numeric NOT NULL DEFAULT 0, deposit_status text NOT NULL DEFAULT 'none' CHECK (deposit_status IN ('none','held','released','refunded')),
  credit_left numeric NOT NULL DEFAULT 0, answer_note text CHECK (char_length(answer_note) <= 300), table_label text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_reservations_place ON public.food_reservations (place_id, at);
CREATE INDEX IF NOT EXISTS food_reservations_customer ON public.food_reservations (customer_id);

CREATE TABLE IF NOT EXISTS public.food_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE,
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  mode text NOT NULL CHECK (mode IN ('sur_place','emporter','livraison')),
  table_label text CHECK (char_length(table_label) <= 20), scheduled_for timestamptz,
  status text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed','accepted','preparing','ready','delivering','completed','rejected','cancelled')),
  payment_status text NOT NULL DEFAULT 'held' CHECK (payment_status IN ('held','due','released','refunded')),
  items jsonb NOT NULL, subtotal numeric NOT NULL CHECK (subtotal >= 0),
  reward_discount numeric NOT NULL DEFAULT 0, deposit_discount numeric NOT NULL DEFAULT 0, reservation_id uuid REFERENCES public.food_reservations (id) ON DELETE SET NULL,
  pass_wallet_id uuid REFERENCES public.food_pass_wallets (id) ON DELETE SET NULL, pass_value numeric NOT NULL DEFAULT 0,
  delivery_fee numeric NOT NULL DEFAULT 0, delivery_quote jsonb, total_paid numeric NOT NULL DEFAULT 0,
  commission_pct numeric NOT NULL DEFAULT 0, commission numeric NOT NULL DEFAULT 0,
  note text CHECK (char_length(note) <= 300),
  delivery_address text CHECK (char_length(delivery_address) <= 300), delivery_lat double precision, delivery_lng double precision, delivery_instructions text CHECK (char_length(delivery_instructions) <= 300),
  parcel_id uuid, delivery_id uuid, pickup_code text NOT NULL,
  eta timestamptz, accepted_at timestamptz, ready_at timestamptz, completed_at timestamptz, cancelled_at timestamptz, cancel_reason text,
  handled_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_orders_place ON public.food_orders (place_id, created_at DESC);
CREATE INDEX IF NOT EXISTS food_orders_active ON public.food_orders (place_id, status) WHERE status IN ('placed','accepted','preparing','ready','delivering');
CREATE INDEX IF NOT EXISTS food_orders_customer ON public.food_orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS food_orders_parcel ON public.food_orders (parcel_id) WHERE parcel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS food_orders_reservation ON public.food_orders (reservation_id) WHERE reservation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS food_orders_pass ON public.food_orders (pass_wallet_id) WHERE pass_wallet_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.food_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.food_orders (id) ON DELETE CASCADE,
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5), taste integer CHECK (taste BETWEEN 1 AND 5), speed integer CHECK (speed BETWEEN 1 AND 5),
  comment text CHECK (char_length(comment) <= 600), reply text CHECK (char_length(reply) <= 600), hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_reviews_place ON public.food_reviews (place_id, created_at DESC);
CREATE INDEX IF NOT EXISTS food_reviews_customer ON public.food_reviews (customer_id);

CREATE TABLE IF NOT EXISTS public.food_loyalty (
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  stamps integer NOT NULL DEFAULT 0, rewards integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX IF NOT EXISTS food_loyalty_user ON public.food_loyalty (user_id);

CREATE TABLE IF NOT EXISTS public.food_follows (
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  notified_on date, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX IF NOT EXISTS food_follows_user ON public.food_follows (user_id);

CREATE TABLE IF NOT EXISTS public.food_catering (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE,
  place_id uuid NOT NULL REFERENCES public.food_places (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 60), event_date date NOT NULL,
  guests integer NOT NULL CHECK (guests BETWEEN 5 AND 5000), budget numeric CHECK (budget IS NULL OR budget >= 0),
  details text NOT NULL CHECK (char_length(details) BETWEEN 5 AND 2000), event_address text CHECK (char_length(event_address) <= 300),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','quoted','declined','paid','done','cancelled','disputed','refunded')),
  quote_amount numeric, quote_note text CHECK (char_length(quote_note) <= 1500), quoted_at timestamptz,
  paid_amount numeric NOT NULL DEFAULT 0, commission numeric NOT NULL DEFAULT 0, dispute_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_catering_place ON public.food_catering (place_id, status);
CREATE INDEX IF NOT EXISTS food_catering_customer ON public.food_catering (customer_id);

-- RLS: on everywhere. Reads go through RPCs; orders are also readable by their parties for live updates.
ALTER TABLE public.food_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_special_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_specials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_pass_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_loyalty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_catering ENABLE ROW LEVEL SECURITY;

-- 2. Helpers --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_num(p_key text, p_default numeric)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT COALESCE((SELECT (value #>> '{}')::numeric FROM platform_settings WHERE key = p_key), p_default) $function$;

-- Local wall-clock time of the restaurant's country (UTC+1 east of Benin, UTC elsewhere in the sub-region).
CREATE OR REPLACE FUNCTION public._food_local(p_country text, p_at timestamptz DEFAULT now())
 RETURNS timestamp LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$ SELECT p_at AT TIME ZONE CASE WHEN upper(COALESCE(p_country, '')) IN ('BJ','NG','NE','CM','TD','GA','CG','CD','CF','GQ') THEN 'Africa/Lagos' ELSE 'Africa/Abidjan' END $function$;

-- Who may run a restaurant: the owner, or staff with one of the given roles (managers can do everything staff can).
CREATE OR REPLACE FUNCTION public._food_can(p_place uuid, p_roles text[] DEFAULT ARRAY['manager','cashier','kitchen','waiter'])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM food_places WHERE id = p_place AND owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM food_staff WHERE place_id = p_place AND user_id = auth.uid() AND (role = ANY (p_roles) OR role = 'manager')))
$function$;

CREATE OR REPLACE FUNCTION public._food_is_open(f public.food_places, p_at timestamptz DEFAULT now())
 RETURNS boolean LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE l timestamp := public._food_local(f.country, p_at); t time := l::time; s jsonb; prev jsonb;
BEGIN
  IF f.status <> 'published' OR f.paused OR (f.closed_until IS NOT NULL AND l::date <= f.closed_until) THEN RETURN false; END IF;
  s := COALESCE(f.opening_hours -> (extract(dow FROM l)::int)::text, '[]');
  prev := COALESCE(f.opening_hours -> (((extract(dow FROM l)::int) + 6) % 7)::text, '[]');
  RETURN EXISTS (SELECT 1 FROM jsonb_array_elements(s) x WHERE jsonb_typeof(x) = 'array' AND
      CASE WHEN (x->>0)::time <= (x->>1)::time THEN t >= (x->>0)::time AND t < (x->>1)::time ELSE t >= (x->>0)::time END)
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(prev) x WHERE jsonb_typeof(x) = 'array' AND (x->>0)::time > (x->>1)::time AND t < (x->>1)::time);
EXCEPTION WHEN others THEN RETURN false;
END $function$;

CREATE OR REPLACE FUNCTION public._food_prep(f public.food_places)
 RETURNS integer LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$ SELECT f.prep_minutes + CASE WHEN f.busy_until > now() THEN f.busy_extra_minutes ELSE 0 END $function$;

CREATE OR REPLACE FUNCTION public._food_item_on(i public.food_items, p_country text, p_at timestamptz DEFAULT now())
 RETURNS boolean LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE l timestamp := public._food_local(p_country, p_at);
BEGIN
  IF NOT i.available OR i.deleted_at IS NOT NULL THEN RETURN false; END IF;
  IF i.available_days IS NOT NULL AND array_length(i.available_days, 1) > 0 AND NOT (extract(dow FROM l)::int = ANY (i.available_days)) THEN RETURN false; END IF;
  IF i.available_from IS NOT NULL AND i.available_to IS NOT NULL AND NOT (l::time >= i.available_from AND l::time < i.available_to) THEN RETURN false; END IF;
  IF i.daily_limit IS NOT NULL AND i.sold_on = l::date AND i.sold_count >= i.daily_limit THEN RETURN false; END IF;
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public._food_slug(p_name text)
 RETURNS text LANGUAGE plpgsql VOLATILE SET search_path TO 'public'
AS $function$
DECLARE b text := btrim(regexp_replace(lower(translate(p_name, 'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÉÈÊËÍÎÏÓÔÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAEEEEIIIOOOUUUUCN')), '[^a-z0-9]+', '-', 'g'), '-');
        s text;
BEGIN
  b := left(COALESCE(NULLIF(b, ''), 'resto'), 50);
  s := b;
  WHILE EXISTS (SELECT 1 FROM food_places WHERE slug = s) LOOP s := b || '-' || substr(md5(gen_random_uuid()::text), 1, 4); END LOOP;
  RETURN s;
END $function$;

CREATE OR REPLACE FUNCTION public._food_ref(p_prefix text)
 RETURNS text LANGUAGE sql VOLATILE SET search_path TO 'public'
AS $function$ SELECT p_prefix || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)) $function$;

-- Tells the owner and the staff (roles given) of a restaurant.
CREATE OR REPLACE FUNCTION public._food_notify_staff(p_place uuid, p_title text, p_message text, p_link text, p_roles text[] DEFAULT ARRAY['manager','cashier','kitchen','waiter'])
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'order', p_title, p_message, jsonb_build_object('link', p_link, 'place_id', p_place)
  FROM (SELECT owner_id AS u FROM food_places WHERE id = p_place
        UNION SELECT user_id FROM food_staff WHERE place_id = p_place AND role = ANY (p_roles)) x
$function$;

-- Photos only from the app's own uploads (or the one already there): no outside links in menus.
CREATE OR REPLACE FUNCTION public._food_media(p_new text, p_old text DEFAULT NULL)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF p_new IS NULL OR p_new = '' THEN RETURN NULL; END IF;
  IF p_new = p_old OR public._own_upload(p_new) THEN RETURN p_new; END IF;
  RAISE EXCEPTION 'Envoyez les photos depuis l''application';
END $function$;

-- Public card of a restaurant (no phone: orders, questions and bookings go through the app).
CREATE OR REPLACE FUNCTION public._food_card(f public.food_places, p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('id', f.id, 'slug', f.slug, 'name', f.name, 'kind', f.kind, 'cuisines', f.cuisines, 'city', f.city, 'district', f.district,
    'country', f.country, 'logo_url', f.logo_url, 'cover_url', COALESCE(f.cover_url, f.photos[1]), 'rating', round(f.rating, 1), 'reviews_count', f.reviews_count,
    'price_level', f.price_level, 'modes', f.modes, 'is_open', public._food_is_open(f), 'prep_minutes', public._food_prep(f), 'halal', f.halal,
    'hygiene_verified', f.hygiene_status = 'verified', 'loyalty_every', f.loyalty_every, 'orders_count', f.orders_count,
    'takes_reservations', f.takes_reservations, 'does_catering', f.does_catering,
    'min_price', (SELECT min(price) FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL AND i.available AND i.price > 0),
    'specials_today', (SELECT count(*) FROM food_specials s WHERE s.place_id = f.id AND s.day = public._food_local(f.country)::date AND (s.portions IS NULL OR s.sold < s.portions)),
    'distance_km', CASE WHEN p_lat IS NOT NULL AND f.lat IS NOT NULL THEN round(public.km_between(p_lat, p_lng, f.lat, f.lng)::numeric, 1) END,
    'delivery_radius_km', f.delivery_radius_km, 'lat', round(f.lat::numeric, 4), 'lng', round(f.lng::numeric, 4))
$function$;

-- 3. Restaurant setup ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_save_place(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_id uuid := NULLIF(p->>'id', '')::uuid; v_modes text[]; v_status text; v_items int; v_plat double precision; v_plng double precision;
BEGIN
  IF auth.uid() IS NULL OR COALESCE((SELECT is_anonymous FROM auth.users WHERE id = auth.uid()), false) THEN RAISE EXCEPTION 'Créez un compte pour ouvrir votre restaurant'; END IF;
  IF NOT public.hit_rate_limit('food_save_place:' || auth.uid(), 60, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  IF v_id IS NOT NULL THEN
    SELECT * INTO f FROM food_places WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR NOT public._food_can(v_id, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  ELSIF (SELECT count(*) FROM food_places WHERE owner_id = auth.uid()) >= 5 THEN
    RAISE EXCEPTION 'Vous gérez déjà 5 établissements';
  END IF;
  -- modes kept as they are when not sent (a quick edit must not reset them)
  SELECT array_agg(DISTINCT m) INTO v_modes FROM jsonb_array_elements_text(CASE WHEN p ? 'modes' THEN p->'modes' WHEN v_id IS NOT NULL THEN to_jsonb(f.modes) ELSE '["sur_place","emporter"]' END) m
  WHERE m IN ('sur_place','emporter','livraison');
  IF v_modes IS NULL THEN RAISE EXCEPTION 'Choisissez au moins un mode : sur place, à emporter ou livraison'; END IF;
  IF p ? 'lat' AND NULLIF(p->>'lat', '') IS NULL AND char_length(btrim(COALESCE(p->>'address', ''))) >= 3 THEN
    SELECT c.lat, c.lng INTO v_plat, v_plng FROM public.city_point(COALESCE(p->>'address', '') || ' ' || COALESCE(p->>'city', '')) c;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO food_places (owner_id, slug, name, kind, city, address) VALUES (auth.uid(), public._food_slug(btrim(p->>'name')), btrim(p->>'name'),
      COALESCE(NULLIF(p->>'kind', ''), 'restaurant'), btrim(COALESCE(p->>'city', '')), btrim(COALESCE(p->>'address', '')))
    RETURNING * INTO f;
  END IF;
  UPDATE food_places SET
    name = btrim(COALESCE(p->>'name', name)), kind = COALESCE(NULLIF(p->>'kind', ''), kind),
    cuisines = COALESCE((SELECT array_agg(left(btrim(c), 40)) FROM jsonb_array_elements_text(p->'cuisines') c WHERE btrim(c) <> ''), CASE WHEN p ? 'cuisines' THEN '{}' ELSE cuisines END),
    description = CASE WHEN p ? 'description' THEN NULLIF(btrim(p->>'description'), '') ELSE description END,
    country = COALESCE(NULLIF(upper(p->>'country'), ''), country), city = btrim(COALESCE(p->>'city', city)),
    district = CASE WHEN p ? 'district' THEN NULLIF(btrim(p->>'district'), '') ELSE district END,
    address = btrim(COALESCE(p->>'address', address)), landmark = CASE WHEN p ? 'landmark' THEN NULLIF(btrim(p->>'landmark'), '') ELSE landmark END,
    lat = COALESCE(NULLIF(p->>'lat', '')::double precision, v_plat, lat), lng = COALESCE(NULLIF(p->>'lng', '')::double precision, v_plng, lng),
    logo_url = CASE WHEN p ? 'logo_url' THEN public._food_media(p->>'logo_url', logo_url) ELSE logo_url END,
    cover_url = CASE WHEN p ? 'cover_url' THEN public._food_media(p->>'cover_url', cover_url) ELSE cover_url END,
    photos = CASE WHEN p ? 'photos' THEN COALESCE((SELECT array_agg(CASE WHEN x = ANY (f.photos) THEN x ELSE public._food_media(x) END) FROM (SELECT jsonb_array_elements_text(p->'photos') x LIMIT 12) s), '{}') ELSE photos END,
    opening_hours = COALESCE(p->'opening_hours', opening_hours), modes = v_modes,
    min_order = COALESCE(NULLIF(p->>'min_order', '')::numeric, min_order), prep_minutes = COALESCE(NULLIF(p->>'prep_minutes', '')::int, prep_minutes),
    accepts_preorder = COALESCE((p->>'accepts_preorder')::boolean, accepts_preorder), allow_pay_later = COALESCE((p->>'allow_pay_later')::boolean, allow_pay_later),
    delivery_radius_km = COALESCE(NULLIF(p->>'delivery_radius_km', '')::numeric, delivery_radius_km), vehicle = COALESCE(NULLIF(p->>'vehicle', ''), vehicle),
    price_level = COALESCE(NULLIF(p->>'price_level', '')::int, price_level),
    halal = COALESCE((p->>'halal')::boolean, halal), wifi = COALESCE((p->>'wifi')::boolean, wifi), parking = COALESCE((p->>'parking')::boolean, parking),
    air_conditioned = COALESCE((p->>'air_conditioned')::boolean, air_conditioned), terrace = COALESCE((p->>'terrace')::boolean, terrace),
    tables_count = COALESCE(NULLIF(p->>'tables_count', '')::int, tables_count),
    takes_reservations = COALESCE((p->>'takes_reservations')::boolean, takes_reservations),
    reservation_deposit = COALESCE(NULLIF(p->>'reservation_deposit', '')::numeric, reservation_deposit),
    does_catering = COALESCE((p->>'does_catering')::boolean, does_catering),
    loyalty_every = CASE WHEN p ? 'loyalty_every' THEN NULLIF(p->>'loyalty_every', '')::int ELSE loyalty_every END,
    loyalty_value = COALESCE(NULLIF(p->>'loyalty_value', '')::numeric, loyalty_value),
    closed_until = CASE WHEN p ? 'closed_until' THEN NULLIF(p->>'closed_until', '')::date ELSE closed_until END,
    closed_note = CASE WHEN p ? 'closed_note' THEN NULLIF(btrim(p->>'closed_note'), '') ELSE closed_note END,
    updated_at = now()
  WHERE id = f.id RETURNING * INTO f;

  -- Publishing: a real menu first (3 dishes with a price), an address and opening hours.
  v_status := COALESCE(NULLIF(p->>'status', ''), f.status);
  IF v_status NOT IN ('draft','published') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  IF f.status = 'suspended' THEN v_status := 'suspended'; END IF;
  IF v_status = 'published' AND f.status <> 'published' THEN
    SELECT count(*) INTO v_items FROM food_items WHERE place_id = f.id AND deleted_at IS NULL AND price > 0;
    IF v_items < 3 THEN RAISE EXCEPTION 'Ajoutez au moins 3 plats avec leur prix avant de publier'; END IF;
    IF f.opening_hours = '{}'::jsonb THEN RAISE EXCEPTION 'Indiquez vos horaires d''ouverture avant de publier'; END IF;
    IF 'livraison' = ANY (f.modes) AND f.lat IS NULL THEN RAISE EXCEPTION 'Placez votre restaurant sur la carte pour proposer la livraison'; END IF;
    UPDATE food_places SET status = 'published', published_at = COALESCE(published_at, now()) WHERE id = f.id RETURNING * INTO f;
  ELSIF v_status = 'draft' AND f.status = 'published' THEN
    UPDATE food_places SET status = 'draft' WHERE id = f.id RETURNING * INTO f;
  END IF;
  RETURN jsonb_build_object('success', true, 'id', f.id, 'slug', f.slug, 'status', f.status);
END $function$;

-- Quick switches from the kitchen: pause orders, "busy" (+ minutes for one or two hours).
CREATE OR REPLACE FUNCTION public.food_set_service(p_place uuid, p_paused boolean DEFAULT NULL, p_busy_minutes integer DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places;
BEGIN
  IF NOT public._food_can(p_place, ARRAY['manager','cashier','kitchen']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  UPDATE food_places SET paused = COALESCE(p_paused, paused),
    busy_until = CASE WHEN p_busy_minutes IS NULL THEN busy_until WHEN p_busy_minutes <= 0 THEN NULL ELSE now() + interval '2 hours' END,
    busy_extra_minutes = CASE WHEN p_busy_minutes IS NULL THEN busy_extra_minutes ELSE LEAST(GREATEST(p_busy_minutes, 0), 120) END, updated_at = now()
  WHERE id = p_place RETURNING * INTO f;
  RETURN jsonb_build_object('success', true, 'paused', f.paused, 'prep_minutes', public._food_prep(f), 'is_open', public._food_is_open(f));
END $function$;

CREATE OR REPLACE FUNCTION public.food_save_category(p_place uuid, p_name text, p_id uuid DEFAULT NULL, p_position integer DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v uuid;
BEGIN
  IF NOT public._food_can(p_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF p_id IS NULL THEN
    IF (SELECT count(*) FROM food_categories WHERE place_id = p_place) >= 40 THEN RAISE EXCEPTION 'Trop de rubriques'; END IF;
    INSERT INTO food_categories (place_id, name, position) VALUES (p_place, btrim(p_name), COALESCE(p_position, (SELECT COALESCE(max(position), 0) + 1 FROM food_categories WHERE place_id = p_place)))
    RETURNING id INTO v;
  ELSE
    UPDATE food_categories SET name = COALESCE(NULLIF(btrim(p_name), ''), name), position = COALESCE(p_position, position) WHERE id = p_id AND place_id = p_place RETURNING id INTO v;
    IF v IS NULL THEN RAISE EXCEPTION 'Rubrique introuvable'; END IF;
  END IF;
  RETURN v;
END $function$;

CREATE OR REPLACE FUNCTION public.food_delete_category(p_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c food_categories;
BEGIN
  SELECT * INTO c FROM food_categories WHERE id = p_id;
  IF NOT FOUND OR NOT public._food_can(c.place_id, ARRAY['manager']) THEN RAISE EXCEPTION 'Rubrique introuvable'; END IF;
  DELETE FROM food_categories WHERE id = p_id;
END $function$;

-- Checks a dish's option groups: [{name, required, max, choices:[{label, price}]}].
CREATE OR REPLACE FUNCTION public._food_clean_options(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$
DECLARE g jsonb; c jsonb; out jsonb := '[]'; ch jsonb;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'array' THEN RETURN '[]'; END IF;
  IF jsonb_array_length(p) > 8 THEN RAISE EXCEPTION 'Au plus 8 groupes d''options par plat'; END IF;
  FOR g IN SELECT * FROM jsonb_array_elements(p) LOOP
    IF char_length(btrim(COALESCE(g->>'name', ''))) < 1 THEN CONTINUE; END IF;
    ch := '[]';
    FOR c IN SELECT * FROM jsonb_array_elements(COALESCE(g->'choices', '[]')) LIMIT 20 LOOP
      IF char_length(btrim(COALESCE(c->>'label', ''))) < 1 THEN CONTINUE; END IF;
      IF COALESCE(NULLIF(c->>'price', '')::numeric, 0) < 0 THEN RAISE EXCEPTION 'Prix d''option négatif'; END IF;
      ch := ch || jsonb_build_array(jsonb_build_object('label', left(btrim(c->>'label'), 50), 'price', COALESCE(NULLIF(c->>'price', '')::numeric, 0)));
    END LOOP;
    IF jsonb_array_length(ch) = 0 THEN CONTINUE; END IF;
    out := out || jsonb_build_array(jsonb_build_object('name', left(btrim(g->>'name'), 50), 'required', COALESCE((g->>'required')::boolean, false),
      'max', LEAST(GREATEST(COALESCE(NULLIF(g->>'max', '')::int, 1), 1), jsonb_array_length(ch)), 'choices', ch));
  END LOOP;
  RETURN out;
END $function$;

CREATE OR REPLACE FUNCTION public.food_save_item(p jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_place uuid := (p->>'place_id')::uuid; v_id uuid := NULLIF(p->>'id', '')::uuid; v_cat uuid := NULLIF(p->>'category_id', '')::uuid;
BEGIN
  IF v_place IS NULL OR NOT public._food_can(v_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF v_cat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM food_categories WHERE id = v_cat AND place_id = v_place) THEN RAISE EXCEPTION 'Rubrique introuvable'; END IF;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM food_items WHERE place_id = v_place AND deleted_at IS NULL) >= 300 THEN RAISE EXCEPTION 'Carte complète (300 plats au plus)'; END IF;
    INSERT INTO food_items (place_id, name, price) VALUES (v_place, btrim(p->>'name'), COALESCE(NULLIF(p->>'price', '')::numeric, 0)) RETURNING id INTO v_id;
  ELSIF NOT EXISTS (SELECT 1 FROM food_items WHERE id = v_id AND place_id = v_place AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Plat introuvable';
  END IF;
  UPDATE food_items SET name = btrim(COALESCE(p->>'name', name)), category_id = v_cat,
    description = NULLIF(btrim(COALESCE(p->>'description', '')), ''), photo_url = public._food_media(p->>'photo_url', photo_url),
    price = COALESCE(NULLIF(p->>'price', '')::numeric, price), options = public._food_clean_options(p->'options'),
    tags = COALESCE((SELECT array_agg(DISTINCT t) FROM jsonb_array_elements_text(p->'tags') t WHERE t IN ('maison','populaire','nouveau','halal','vegetarien','vegan','sans_porc','sans_gluten','local','grillade','petit_dej','boisson_locale')), '{}'),
    allergens = COALESCE((SELECT array_agg(DISTINCT left(a, 30)) FROM jsonb_array_elements_text(p->'allergens') a), '{}'),
    spicy = LEAST(GREATEST(COALESCE(NULLIF(p->>'spicy', '')::int, 0), 0), 3), prep_minutes = NULLIF(p->>'prep_minutes', '')::int,
    available = COALESCE((p->>'available')::boolean, available),
    available_days = (SELECT array_agg(DISTINCT d::int) FROM jsonb_array_elements_text(p->'available_days') d WHERE d ~ '^[0-6]$'),
    available_from = NULLIF(p->>'available_from', '')::time, available_to = NULLIF(p->>'available_to', '')::time,
    daily_limit = NULLIF(p->>'daily_limit', '')::int, position = COALESCE(NULLIF(p->>'position', '')::int, position), updated_at = now()
  WHERE id = v_id;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.food_item_status(p_id uuid, p_available boolean DEFAULT NULL, p_delete boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i food_items;
BEGIN
  SELECT * INTO i FROM food_items WHERE id = p_id AND deleted_at IS NULL;
  IF NOT FOUND OR NOT public._food_can(i.place_id, CASE WHEN p_delete THEN ARRAY['manager'] ELSE ARRAY['manager','cashier','kitchen'] END) THEN RAISE EXCEPTION 'Plat introuvable'; END IF;
  UPDATE food_items SET available = COALESCE(p_available, available), deleted_at = CASE WHEN p_delete THEN now() ELSE NULL END, updated_at = now() WHERE id = p_id;
END $function$;

-- Dishes of the day (today or a later day) and the weekly plan that fills them every morning.
CREATE OR REPLACE FUNCTION public.food_save_special(p jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_place uuid := (p->>'place_id')::uuid; v_id uuid := NULLIF(p->>'id', '')::uuid; f food_places; v_day date; v_item uuid := NULLIF(p->>'item_id', '')::uuid;
BEGIN
  SELECT * INTO f FROM food_places WHERE id = v_place;
  IF NOT FOUND OR NOT public._food_can(v_place, ARRAY['manager','kitchen']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  v_day := COALESCE(NULLIF(p->>'day', '')::date, public._food_local(f.country)::date);
  IF v_day < public._food_local(f.country)::date OR v_day > public._food_local(f.country)::date + 14 THEN RAISE EXCEPTION 'Choisissez un jour dans les 14 prochains jours'; END IF;
  IF v_item IS NOT NULL AND NOT EXISTS (SELECT 1 FROM food_items WHERE id = v_item AND place_id = v_place) THEN RAISE EXCEPTION 'Plat introuvable'; END IF;
  IF NULLIF(p->>'old_price', '')::numeric IS NOT NULL AND NULLIF(p->>'old_price', '')::numeric <= COALESCE(NULLIF(p->>'price', '')::numeric, 0) THEN
    RAISE EXCEPTION 'L''ancien prix doit être plus élevé que le prix du jour';
  END IF;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM food_specials WHERE place_id = v_place AND day = v_day) >= 15 THEN RAISE EXCEPTION 'Au plus 15 offres par jour'; END IF;
    INSERT INTO food_specials (place_id, day, name, price) VALUES (v_place, v_day, btrim(p->>'name'), (p->>'price')::numeric) RETURNING id INTO v_id;
  ELSIF NOT EXISTS (SELECT 1 FROM food_specials WHERE id = v_id AND place_id = v_place) THEN RAISE EXCEPTION 'Offre introuvable';
  END IF;
  UPDATE food_specials SET day = v_day, item_id = v_item, name = btrim(COALESCE(p->>'name', name)), description = NULLIF(btrim(COALESCE(p->>'description', '')), ''),
    photo_url = public._food_media(p->>'photo_url', photo_url), price = COALESCE(NULLIF(p->>'price', '')::numeric, price), old_price = NULLIF(p->>'old_price', '')::numeric,
    portions = NULLIF(p->>'portions', '')::int, kind = COALESCE(NULLIF(p->>'kind', ''), kind),
    available_from = NULLIF(p->>'available_from', '')::time, available_to = NULLIF(p->>'available_to', '')::time
  WHERE id = v_id;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.food_delete_special(p_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE s food_specials;
BEGIN
  SELECT * INTO s FROM food_specials WHERE id = p_id;
  IF NOT FOUND OR NOT public._food_can(s.place_id, ARRAY['manager','kitchen']) THEN RAISE EXCEPTION 'Offre introuvable'; END IF;
  IF s.sold > 0 THEN UPDATE food_specials SET portions = s.sold WHERE id = p_id; ELSE DELETE FROM food_specials WHERE id = p_id; END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.food_save_plan(p jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_place uuid := (p->>'place_id')::uuid; v_id uuid := NULLIF(p->>'id', '')::uuid;
BEGIN
  IF v_place IS NULL OR NOT public._food_can(v_place, ARRAY['manager','kitchen']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF COALESCE((p->>'delete')::boolean, false) THEN DELETE FROM food_special_plans WHERE id = v_id AND place_id = v_place; RETURN v_id; END IF;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM food_special_plans WHERE place_id = v_place) >= 50 THEN RAISE EXCEPTION 'Programme complet'; END IF;
    INSERT INTO food_special_plans (place_id, weekday, name, price) VALUES (v_place, (p->>'weekday')::int, btrim(p->>'name'), (p->>'price')::numeric) RETURNING id INTO v_id;
  END IF;
  UPDATE food_special_plans SET weekday = COALESCE(NULLIF(p->>'weekday', '')::int, weekday), name = btrim(COALESCE(p->>'name', name)),
    description = NULLIF(btrim(COALESCE(p->>'description', '')), ''), photo_url = public._food_media(p->>'photo_url', photo_url), price = COALESCE(NULLIF(p->>'price', '')::numeric, price),
    portions = NULLIF(p->>'portions', '')::int, active = COALESCE((p->>'active')::boolean, active)
  WHERE id = v_id AND place_id = v_place;
  IF NOT FOUND THEN RAISE EXCEPTION 'Programme introuvable'; END IF;
  RETURN v_id;
END $function$;

-- Staff: invite code (7 days), join, remove.
CREATE OR REPLACE FUNCTION public.food_invite(p_place uuid, p_role text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_code text := upper(substr(md5(gen_random_uuid()::text), 1, 8));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM food_places WHERE id = p_place AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Seul le propriétaire invite l''équipe'; END IF;
  IF p_role NOT IN ('manager','cashier','kitchen','waiter') THEN RAISE EXCEPTION 'Rôle inconnu'; END IF;
  IF (SELECT count(*) FROM food_staff WHERE place_id = p_place) >= 40 THEN RAISE EXCEPTION 'Équipe complète'; END IF;
  INSERT INTO food_invites (code, place_id, role) VALUES (v_code, p_place, p_role);
  RETURN v_code;
END $function$;

CREATE OR REPLACE FUNCTION public.food_join(p_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i food_invites; f food_places;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('food_join:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO i FROM food_invites WHERE code = upper(btrim(p_code)) AND used_by IS NULL AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Code invalide ou expiré'; END IF;
  SELECT * INTO f FROM food_places WHERE id = i.place_id;
  IF f.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous êtes déjà le propriétaire'; END IF;
  INSERT INTO food_staff (place_id, user_id, role) VALUES (i.place_id, auth.uid(), i.role) ON CONFLICT (place_id, user_id) DO UPDATE SET role = EXCLUDED.role;
  UPDATE food_invites SET used_by = auth.uid() WHERE code = i.code;
  RETURN jsonb_build_object('success', true, 'place_id', f.id, 'name', f.name, 'role', i.role);
END $function$;

CREATE OR REPLACE FUNCTION public.food_remove_staff(p_place uuid, p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (EXISTS (SELECT 1 FROM food_places WHERE id = p_place AND owner_id = auth.uid()) OR p_user = auth.uid()) THEN RAISE EXCEPTION 'Action refusée'; END IF;
  DELETE FROM food_staff WHERE place_id = p_place AND user_id = p_user;
END $function$;

-- Hygiene certificate (private bucket), checked by MIYASHI moderators.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('food-documents', 'food-documents', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760, allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "Owners upload food documents" ON storage.objects;
CREATE POLICY "Owners upload food documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'food-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS "Owners and moderators read food documents" ON storage.objects;
CREATE POLICY "Owners and moderators read food documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'food-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR public.is_staff('moderator')));

CREATE OR REPLACE FUNCTION public.food_submit_hygiene(p_place uuid, p_path text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM food_places WHERE id = p_place AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF split_part(COALESCE(p_path, ''), '/', 1) <> auth.uid()::text THEN RAISE EXCEPTION 'Document invalide'; END IF;
  UPDATE food_places SET hygiene_doc_path = p_path, hygiene_status = 'pending', hygiene_note = NULL, updated_at = now() WHERE id = p_place;
END $function$;

-- 4. Public reading ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_search(p jsonb DEFAULT '{}')
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_lat double precision := NULLIF(p->>'lat', '')::double precision; v_lng double precision := NULLIF(p->>'lng', '')::double precision;
        v_q text := NULLIF(btrim(COALESCE(p->>'q', '')), ''); v_lim int := LEAST(COALESCE(NULLIF(p->>'limit', '')::int, 40), 100);
        v_budget numeric := NULLIF(p->>'max_price', '')::numeric; v_radius numeric := NULLIF(p->>'radius_km', '')::numeric;
BEGIN
  RETURN COALESCE((SELECT jsonb_agg(c ORDER BY
      CASE WHEN p->>'sort' = 'rating' THEN -(c->>'rating')::numeric WHEN p->>'sort' = 'price' THEN COALESCE((c->>'min_price')::numeric, 1e9)
           ELSE COALESCE((c->>'distance_km')::numeric, 0) END,
      (c->>'is_open')::boolean DESC, (c->>'rating')::numeric DESC)
    FROM (SELECT public._food_card(f, v_lat, v_lng) c FROM food_places f
      WHERE f.status = 'published'
        AND (NULLIF(p->>'city', '') IS NULL OR f.city ILIKE p->>'city')
        AND (NULLIF(p->>'country', '') IS NULL OR f.country = upper(p->>'country'))
        AND (NULLIF(p->>'kind', '') IS NULL OR f.kind = p->>'kind')
        AND (NULLIF(p->>'cuisine', '') IS NULL OR p->>'cuisine' = ANY (f.cuisines))
        AND (NULLIF(p->>'mode', '') IS NULL OR p->>'mode' = ANY (f.modes))
        AND (NOT COALESCE((p->>'halal')::boolean, false) OR f.halal)
        AND (NOT COALESCE((p->>'reservations')::boolean, false) OR f.takes_reservations)
        AND (NOT COALESCE((p->>'catering')::boolean, false) OR f.does_catering)
        AND (NOT COALESCE((p->>'open_now')::boolean, false) OR public._food_is_open(f))
        AND (v_budget IS NULL OR EXISTS (SELECT 1 FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL AND i.available AND i.price > 0 AND i.price <= v_budget))
        AND (v_radius IS NULL OR v_lat IS NULL OR (f.lat IS NOT NULL AND public.km_between(v_lat, v_lng, f.lat, f.lng) <= v_radius))
        AND (v_q IS NULL OR f.name ILIKE '%' || v_q || '%' OR f.district ILIKE '%' || v_q || '%' OR array_to_string(f.cuisines, ' ') ILIKE '%' || v_q || '%'
             OR EXISTS (SELECT 1 FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL AND i.name ILIKE '%' || v_q || '%')
             OR EXISTS (SELECT 1 FROM food_specials s WHERE s.place_id = f.id AND s.day = public._food_local(f.country)::date AND s.name ILIKE '%' || v_q || '%'))
      LIMIT 300) x
    LIMIT v_lim), '[]');
END $function$;

-- Today's dishes across restaurants (near a point or in a city): the "plats du jour" feed.
CREATE OR REPLACE FUNCTION public.food_specials_today(p jsonb DEFAULT '{}')
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'distance_km')::numeric NULLS LAST, x->>'kind' DESC, (x->>'price')::numeric) , '[]') FROM (
    SELECT jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description, 'photo_url', COALESCE(s.photo_url, i.photo_url), 'price', s.price,
      'old_price', s.old_price, 'kind', s.kind, 'left', CASE WHEN s.portions IS NULL THEN NULL ELSE s.portions - s.sold END,
      'available_from', s.available_from, 'available_to', s.available_to,
      'place', jsonb_build_object('id', f.id, 'slug', f.slug, 'name', f.name, 'city', f.city, 'district', f.district, 'is_open', public._food_is_open(f), 'modes', f.modes, 'logo_url', f.logo_url),
      'distance_km', CASE WHEN NULLIF(p->>'lat', '') IS NOT NULL AND f.lat IS NOT NULL THEN round(public.km_between((p->>'lat')::double precision, (p->>'lng')::double precision, f.lat, f.lng)::numeric, 1) END) x
    FROM food_specials s JOIN food_places f ON f.id = s.place_id LEFT JOIN food_items i ON i.id = s.item_id
    WHERE f.status = 'published' AND s.day = public._food_local(f.country)::date AND (s.portions IS NULL OR s.sold < s.portions)
      AND (NULLIF(p->>'city', '') IS NULL OR f.city ILIKE p->>'city')
      AND (NULLIF(p->>'kind', '') IS NULL OR s.kind = p->>'kind')
      AND (NULLIF(p->>'lat', '') IS NULL OR f.lat IS NULL OR public.km_between((p->>'lat')::double precision, (p->>'lng')::double precision, f.lat, f.lng) <= COALESCE(NULLIF(p->>'radius_km', '')::numeric, 15))
    LIMIT 60) q
$function$;

CREATE OR REPLACE FUNCTION public.food_place_public(p_slug text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_today date; me uuid := auth.uid();
BEGIN
  SELECT * INTO f FROM food_places WHERE slug = p_slug OR id::text = p_slug;
  IF NOT FOUND OR (f.status <> 'published' AND NOT public._food_can(f.id)) THEN RETURN NULL; END IF;
  v_today := public._food_local(f.country)::date;
  RETURN public._food_card(f) || jsonb_build_object(
    'status', f.status, 'description', f.description, 'address', f.address, 'landmark', f.landmark, 'photos', f.photos, 'opening_hours', f.opening_hours,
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
END $function$;

CREATE OR REPLACE FUNCTION public.food_follow(p_place uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF EXISTS (SELECT 1 FROM food_follows WHERE place_id = p_place AND user_id = auth.uid()) THEN
    DELETE FROM food_follows WHERE place_id = p_place AND user_id = auth.uid(); RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM food_places WHERE id = p_place AND status = 'published') THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  INSERT INTO food_follows (place_id, user_id) VALUES (p_place, auth.uid());
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.food_report(p_place uuid, p_reason text, p_details text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('food_report:' || auth.uid(), 10, 86400) THEN RAISE EXCEPTION 'Trop de signalements aujourd''hui'; END IF;
  IF NOT EXISTS (SELECT 1 FROM food_places WHERE id = p_place) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  INSERT INTO reports (reporter_id, target_type, target_id, reason, description, status)
  VALUES (auth.uid(), 'restaurant', p_place, left(btrim(p_reason), 100), left(p_details, 1000), 'pending');
END $function$;

-- 5. Orders -------------------------------------------------------------------------------------------
-- Quote before paying: lines checked like the real order, delivery priced like a parcel (same tariff as couriers).
CREATE OR REPLACE FUNCTION public._food_price_lines(f public.food_places, p_items jsonb, p_at timestamptz, p_commit boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ln jsonb; it food_items; sp food_specials; v_qty int; v_unit numeric; v_opts jsonb; g jsonb; v_pick jsonb; v_n int; c jsonb; v_sub numeric := 0;
        v_lines jsonb := '[]'; v_day date := public._food_local(f.country, p_at)::date; v_prep int := 0; v_name text; v_lbl text; v_base_opts jsonb;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Votre panier est vide'; END IF;
  IF jsonb_array_length(p_items) > 40 THEN RAISE EXCEPTION 'Panier trop long'; END IF;
  FOR ln IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE(NULLIF(ln->>'qty', '')::int, 1);
    IF v_qty < 1 OR v_qty > 50 THEN RAISE EXCEPTION 'Quantité invalide'; END IF;
    it := NULL; sp := NULL;
    IF NULLIF(ln->>'special_id', '') IS NOT NULL THEN
      IF p_commit THEN SELECT * INTO sp FROM food_specials WHERE id = (ln->>'special_id')::uuid AND place_id = f.id FOR UPDATE;
      ELSE SELECT * INTO sp FROM food_specials WHERE id = (ln->>'special_id')::uuid AND place_id = f.id; END IF;
      IF sp.id IS NULL OR sp.day <> v_day THEN RAISE EXCEPTION 'Ce plat du jour n''est plus proposé'; END IF;
      IF sp.portions IS NOT NULL AND sp.sold + v_qty > sp.portions THEN
        RAISE EXCEPTION 'Plus que % portion(s) de « % »', GREATEST(sp.portions - sp.sold, 0), sp.name;
      END IF;
      v_unit := sp.price; v_name := sp.name;
      SELECT * INTO it FROM food_items WHERE id = sp.item_id;
      v_base_opts := COALESCE(it.options, '[]');
      IF p_commit THEN UPDATE food_specials SET sold = sold + v_qty WHERE id = sp.id; END IF;
    ELSE
      IF p_commit THEN SELECT * INTO it FROM food_items WHERE id = (ln->>'item_id')::uuid AND place_id = f.id FOR UPDATE;
      ELSE SELECT * INTO it FROM food_items WHERE id = (ln->>'item_id')::uuid AND place_id = f.id; END IF;
      IF it.id IS NULL OR it.deleted_at IS NOT NULL OR NOT it.available THEN RAISE EXCEPTION 'Un plat de votre panier n''est plus disponible'; END IF;
      IF NOT public._food_item_on(it, f.country, p_at) THEN RAISE EXCEPTION '« % » n''est pas servi à cette heure ou est épuisé', it.name; END IF;
      IF it.daily_limit IS NOT NULL AND (CASE WHEN it.sold_on = v_day THEN it.sold_count ELSE 0 END) + v_qty > it.daily_limit THEN
        RAISE EXCEPTION 'Plus que % « % » aujourd''hui', GREATEST(it.daily_limit - CASE WHEN it.sold_on = v_day THEN it.sold_count ELSE 0 END, 0), it.name;
      END IF;
      v_unit := it.price; v_name := it.name; v_base_opts := it.options;
      IF p_commit THEN
        UPDATE food_items SET sold_count = CASE WHEN sold_on = v_day THEN sold_count ELSE 0 END + v_qty, sold_on = v_day WHERE id = it.id;
      END IF;
    END IF;
    -- options
    v_opts := '[]';
    FOR g IN SELECT * FROM jsonb_array_elements(COALESCE(v_base_opts, '[]')) LOOP
      v_n := 0;
      FOR v_pick IN SELECT * FROM jsonb_array_elements(COALESCE(ln->'options', '[]')) WHERE value->>'group' = g->>'name' LOOP
        v_lbl := v_pick->>'label';
        SELECT x INTO c FROM jsonb_array_elements(g->'choices') x WHERE x->>'label' = v_lbl;
        IF c IS NULL THEN RAISE EXCEPTION 'Option inconnue pour « % »', v_name; END IF;
        v_n := v_n + 1;
        v_unit := v_unit + COALESCE((c->>'price')::numeric, 0);
        v_opts := v_opts || jsonb_build_array(jsonb_build_object('group', g->>'name', 'label', v_lbl, 'price', COALESCE((c->>'price')::numeric, 0)));
      END LOOP;
      IF COALESCE((g->>'required')::boolean, false) AND v_n = 0 THEN RAISE EXCEPTION 'Choisissez « % » pour « % »', g->>'name', v_name; END IF;
      IF v_n > COALESCE((g->>'max')::int, 1) THEN RAISE EXCEPTION 'Trop de choix pour « % »', g->>'name'; END IF;
    END LOOP;
    v_prep := GREATEST(v_prep, COALESCE(it.prep_minutes, 0));
    v_sub := v_sub + v_unit * v_qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('item_id', it.id, 'special_id', sp.id, 'name', v_name, 'qty', v_qty, 'unit_price', v_unit,
      'options', v_opts, 'note', left(NULLIF(btrim(COALESCE(ln->>'note', '')), ''), 120)));
  END LOOP;
  RETURN jsonb_build_object('lines', v_lines, 'subtotal', v_sub, 'prep', v_prep);
END $function$;

CREATE OR REPLACE FUNCTION public.food_quote(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; r jsonb; q jsonb; v_fee numeric := 0; v_at timestamptz := COALESCE(NULLIF(p->>'scheduled_for', '')::timestamptz, now());
BEGIN
  SELECT * INTO f FROM food_places WHERE id = (p->>'place_id')::uuid AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  r := public._food_price_lines(f, p->'items', v_at, false);
  IF p->>'mode' = 'livraison' THEN
    IF char_length(btrim(COALESCE(p->>'address', ''))) < 3 THEN RAISE EXCEPTION 'Indiquez votre adresse de livraison'; END IF;
    q := public.quote_parcel(f.address || ', ' || f.city, p->>'address', f.vehicle, f.lat, f.lng, NULLIF(p->>'lat', '')::double precision, NULLIF(p->>'lng', '')::double precision);
    v_fee := (q->>'price')::numeric;
  END IF;
  RETURN r || jsonb_build_object('delivery_fee', v_fee, 'delivery', q, 'min_order', f.min_order, 'prep_minutes', GREATEST(public._food_prep(f), (r->>'prep')::int),
    'out_of_range', q IS NOT NULL AND (q->>'distance_km')::numeric > f.delivery_radius_km * 1.3, 'radius_km', f.delivery_radius_km);
END $function$;

CREATE OR REPLACE FUNCTION public.food_place_order(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_uid uuid := auth.uid(); v_mode text := p->>'mode'; v_at timestamptz := NULLIF(p->>'scheduled_for', '')::timestamptz;
        r jsonb; q jsonb; v_fee numeric := 0; v_sub numeric; v_reward numeric := 0; v_dep numeric := 0; v_pass numeric := 0; v_pay numeric;
        lo food_loyalty; pw food_pass_wallets; rs food_reservations; v_id uuid := gen_random_uuid(); v_ref text := public._food_ref('RS');
        v_later boolean := COALESCE((p->>'pay_later')::boolean, false); v_pct numeric; v_prep int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour commander'; END IF;
  IF NOT public.hit_rate_limit('food_order:' || v_uid, 30, 3600) THEN RAISE EXCEPTION 'Trop de commandes, réessayez plus tard'; END IF;
  SELECT * INTO f FROM food_places WHERE id = (p->>'place_id')::uuid AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF f.owner_id = v_uid THEN RAISE EXCEPTION 'Vous ne pouvez pas commander dans votre propre restaurant'; END IF;
  IF v_mode IS NULL OR NOT (v_mode = ANY (f.modes)) THEN RAISE EXCEPTION 'Ce mode n''est pas proposé par ce restaurant'; END IF;
  IF v_at IS NOT NULL THEN
    IF NOT f.accepts_preorder THEN RAISE EXCEPTION 'Ce restaurant ne prend pas de précommande'; END IF;
    IF v_at < now() + interval '20 minutes' OR v_at > now() + interval '7 days' THEN RAISE EXCEPTION 'Choisissez une heure entre 20 minutes et 7 jours'; END IF;
    IF NOT public._food_is_open(f, v_at) THEN RAISE EXCEPTION 'Le restaurant est fermé à l''heure choisie'; END IF;
  ELSIF NOT public._food_is_open(f) THEN
    RAISE EXCEPTION 'Le restaurant est fermé ou ne prend pas de commande en ce moment';
  END IF;
  IF v_later AND (v_mode <> 'sur_place' OR NOT f.allow_pay_later) THEN RAISE EXCEPTION 'Le paiement à la fin n''est possible que sur place'; END IF;

  r := public._food_price_lines(f, p->'items', COALESCE(v_at, now()), true);
  v_sub := (r->>'subtotal')::numeric;
  IF v_sub < f.min_order THEN RAISE EXCEPTION 'Commande minimum : % FCFA', round(f.min_order); END IF;

  IF v_mode = 'livraison' THEN
    IF char_length(btrim(COALESCE(p->>'address', ''))) < 3 THEN RAISE EXCEPTION 'Indiquez votre adresse de livraison'; END IF;
    q := public.quote_parcel(f.address || ', ' || f.city, p->>'address', f.vehicle, f.lat, f.lng, NULLIF(p->>'lat', '')::double precision, NULLIF(p->>'lng', '')::double precision);
    IF (q->>'distance_km')::numeric > f.delivery_radius_km * 1.3 THEN RAISE EXCEPTION 'Adresse trop loin : ce restaurant livre à % km au plus', f.delivery_radius_km; END IF;
    v_fee := (q->>'price')::numeric;
  END IF;

  -- Restaurant-funded discounts: stamp card reward, booking deposit already paid. Prepaid: one meal of a pass.
  IF COALESCE((p->>'use_reward')::boolean, false) THEN
    SELECT * INTO lo FROM food_loyalty WHERE place_id = f.id AND user_id = v_uid FOR UPDATE;
    IF lo.rewards IS NULL OR lo.rewards < 1 OR f.loyalty_value <= 0 THEN RAISE EXCEPTION 'Pas de récompense fidélité disponible'; END IF;
    v_reward := LEAST(f.loyalty_value, v_sub);
    UPDATE food_loyalty SET rewards = rewards - 1, updated_at = now() WHERE place_id = f.id AND user_id = v_uid;
  END IF;
  IF v_mode = 'sur_place' THEN
    SELECT * INTO rs FROM food_reservations WHERE place_id = f.id AND customer_id = v_uid AND status = 'seated' AND credit_left > 0
      AND public._food_local(f.country, at)::date = public._food_local(f.country)::date ORDER BY at DESC LIMIT 1 FOR UPDATE;
    IF rs.id IS NOT NULL THEN
      v_dep := LEAST(rs.credit_left, v_sub - v_reward);
      UPDATE food_reservations SET credit_left = credit_left - v_dep, updated_at = now() WHERE id = rs.id;
    END IF;
  END IF;
  IF NULLIF(p->>'pass_id', '') IS NOT NULL THEN
    SELECT * INTO pw FROM food_pass_wallets WHERE id = (p->>'pass_id')::uuid AND user_id = v_uid AND place_id = f.id FOR UPDATE;
    IF pw.id IS NULL OR pw.status <> 'active' OR pw.meals_left < 1 OR pw.expires_at < now() THEN RAISE EXCEPTION 'Carnet de repas épuisé ou expiré'; END IF;
    v_pass := LEAST(pw.meal_value, v_sub - v_reward - v_dep);
    UPDATE food_pass_wallets SET meals_left = meals_left - 1, status = CASE WHEN meals_left - 1 = 0 THEN 'used' ELSE status END WHERE id = pw.id;
  END IF;

  v_pay := v_sub - v_reward - v_dep - v_pass + v_fee;
  IF NOT v_later THEN PERFORM public._re_debit(v_uid, v_pay, 'purchase', 'Repas ' || v_ref || ' · ' || f.name, v_id); END IF;
  v_pct := CASE WHEN v_mode = 'sur_place' THEN public.food_num('food_dinein_commission_pct', 2) ELSE public.food_num('food_commission_pct', 5) END;
  v_prep := GREATEST(public._food_prep(f), (r->>'prep')::int);

  INSERT INTO food_orders (id, ref, place_id, customer_id, mode, table_label, scheduled_for, payment_status, items, subtotal, reward_discount, deposit_discount,
    reservation_id, pass_wallet_id, pass_value, delivery_fee, delivery_quote, total_paid, commission_pct, note, delivery_address, delivery_lat, delivery_lng,
    delivery_instructions, pickup_code, eta)
  VALUES (v_id, v_ref, f.id, v_uid, v_mode, left(NULLIF(btrim(COALESCE(p->>'table', '')), ''), 20), v_at, CASE WHEN v_later THEN 'due' ELSE 'held' END,
    r->'lines', v_sub, v_reward, v_dep, rs.id, pw.id, v_pass, v_fee, q, CASE WHEN v_later THEN 0 ELSE v_pay END, v_pct,
    left(NULLIF(btrim(COALESCE(p->>'note', '')), ''), 300), CASE WHEN v_mode = 'livraison' THEN left(btrim(p->>'address'), 300) END,
    CASE WHEN v_mode = 'livraison' THEN COALESCE((q->'dropoff'->>'lat')::double precision, NULLIF(p->>'lat', '')::double precision) END,
    CASE WHEN v_mode = 'livraison' THEN COALESCE((q->'dropoff'->>'lng')::double precision, NULLIF(p->>'lng', '')::double precision) END,
    left(NULLIF(btrim(COALESCE(p->>'instructions', '')), ''), 300), lpad((floor(random() * 10000))::int::text, 4, '0'),
    COALESCE(v_at, now()) + make_interval(mins => v_prep + COALESCE((q->>'minutes')::int, 0)));

  PERFORM public._food_notify_staff(f.id, CASE v_mode WHEN 'sur_place' THEN 'Nouvelle commande table ' || COALESCE(NULLIF(btrim(p->>'table'), ''), '?') || ' 🍽️'
      WHEN 'emporter' THEN 'Nouvelle commande à emporter 🥡' ELSE 'Nouvelle commande à livrer 🛵' END,
    v_ref || ' · ' || round(v_sub) || ' FCFA' || CASE WHEN v_at IS NOT NULL THEN ' · pour ' || to_char(public._food_local(f.country, v_at), 'DD/MM HH24:MI') ELSE '' END ||
    CASE WHEN v_later THEN ' · paiement dans l''app à la fin' ELSE ' · payée dans l''app' END, '/restaurants/gestion?onglet=commandes');
  RETURN jsonb_build_object('success', true, 'order_id', v_id, 'ref', v_ref, 'paid', CASE WHEN v_later THEN 0 ELSE v_pay END, 'due', CASE WHEN v_later THEN v_pay ELSE 0 END,
    'payment_status', CASE WHEN v_later THEN 'due' ELSE 'held' END);
END $function$;

-- Gives the money back and the restaurant-funded perks (portions, reward, deposit credit, pass meal).
CREATE OR REPLACE FUNCTION public._food_refund(o public.food_orders, p_reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ln jsonb; v_day date;
BEGIN
  IF o.payment_status = 'held' AND o.total_paid > 0 THEN
    PERFORM public._re_credit(o.customer_id, o.total_paid, 'refund', 'Remboursement repas ' || o.ref || ' · ' || p_reason, o.id);
  END IF;
  SELECT public._food_local(country, o.created_at)::date INTO v_day FROM food_places WHERE id = o.place_id;
  FOR ln IN SELECT * FROM jsonb_array_elements(o.items) LOOP
    IF ln->>'special_id' IS NOT NULL THEN UPDATE food_specials SET sold = GREATEST(sold - (ln->>'qty')::int, 0) WHERE id = (ln->>'special_id')::uuid;
    ELSIF ln->>'item_id' IS NOT NULL THEN UPDATE food_items SET sold_count = GREATEST(sold_count - (ln->>'qty')::int, 0) WHERE id = (ln->>'item_id')::uuid AND sold_on = v_day; END IF;
  END LOOP;
  IF o.reward_discount > 0 THEN UPDATE food_loyalty SET rewards = rewards + 1, updated_at = now() WHERE place_id = o.place_id AND user_id = o.customer_id; END IF;
  IF o.deposit_discount > 0 AND o.reservation_id IS NOT NULL THEN UPDATE food_reservations SET credit_left = credit_left + o.deposit_discount WHERE id = o.reservation_id; END IF;
  IF o.pass_wallet_id IS NOT NULL THEN UPDATE food_pass_wallets SET meals_left = meals_left + 1, status = 'active' WHERE id = o.pass_wallet_id AND status IN ('active','used'); END IF;
  -- delivery not yet picked up: called off (the courier has not travelled with the meal)
  IF o.delivery_id IS NOT NULL THEN
    PERFORM set_config('miyashi.food_op', '1', true);
    UPDATE delivery_requests SET status = 'cancelled', cancelled_at = now(), fee_held = false WHERE id = o.delivery_id AND status IN ('pending','accepted');
    UPDATE parcels SET status = 'cancelled', cancelled_at = now() WHERE id = o.parcel_id AND status IN ('pending','accepted');
    PERFORM set_config('miyashi.food_op', '0', true);
  END IF;
  UPDATE food_orders SET payment_status = CASE WHEN payment_status = 'held' THEN 'refunded' ELSE payment_status END, updated_at = now() WHERE id = o.id;
END $function$;

-- Meal handed over: the restaurant is paid (commission taken), stamp card filled.
CREATE OR REPLACE FUNCTION public._food_complete(p_order uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; f food_places; v_gross numeric; v_comm numeric := 0; lo food_loyalty;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order FOR UPDATE;
  IF o.status IN ('completed','cancelled','rejected') THEN RETURN; END IF;
  IF o.payment_status <> 'held' THEN RAISE EXCEPTION 'Commande pas encore payée dans l''app'; END IF;
  SELECT * INTO f FROM food_places WHERE id = o.place_id;
  -- the deposit credit was already paid to the restaurant when the guests sat down
  v_gross := o.subtotal - o.reward_discount - o.deposit_discount;
  v_comm := public._re_release(f.owner_id, v_gross, o.commission_pct, 'Repas ' || o.ref, o.id);
  UPDATE food_orders SET status = 'completed', payment_status = 'released', commission = v_comm, completed_at = now(), updated_at = now() WHERE id = o.id;
  UPDATE food_places SET orders_count = orders_count + 1 WHERE id = f.id;
  IF f.loyalty_every IS NOT NULL AND o.subtotal >= 500 AND o.reward_discount = 0 THEN
    INSERT INTO food_loyalty (place_id, user_id, stamps) VALUES (f.id, o.customer_id, 1)
    ON CONFLICT (place_id, user_id) DO UPDATE SET stamps = food_loyalty.stamps + 1, updated_at = now() RETURNING * INTO lo;
    IF lo.stamps >= f.loyalty_every THEN
      UPDATE food_loyalty SET stamps = stamps - f.loyalty_every, rewards = rewards + 1 WHERE place_id = f.id AND user_id = o.customer_id;
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.customer_id, 'promotion', 'Repas offert gagné 🎉',
        f.name || ' vous offre ' || round(f.loyalty_value) || ' FCFA sur votre prochaine commande (carte de fidélité).', jsonb_build_object('link', '/restaurant/' || f.slug));
    END IF;
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.customer_id, 'order', 'Bon appétit ! 😋',
    'Commande ' || o.ref || ' chez ' || f.name || ' terminée. Donnez votre avis en un clic.', jsonb_build_object('link', '/restaurants/commandes?commande=' || o.id));
END $function$;

-- Sends the meal with a MIYASHI courier: a parcel paid by the customer (already in escrow), picked up at the restaurant.
CREATE OR REPLACE FUNCTION public._food_dispatch(p_order uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; f food_places; q jsonb; v_pid uuid; v_did uuid; v_phone text; pr record;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order FOR UPDATE;
  IF o.mode <> 'livraison' OR o.parcel_id IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO f FROM food_places WHERE id = o.place_id;
  q := o.delivery_quote;
  SELECT regexp_replace(COALESCE(phone, ''), '[^0-9+]', '', 'g') INTO v_phone FROM profiles WHERE user_id = o.customer_id;
  INSERT INTO parcels (sender_id, description, size, fragile, pickup_address, pickup_lat, pickup_lng, pickup_instructions, recipient_name, recipient_phone,
    dropoff_address, dropoff_lat, dropoff_lng, dropoff_instructions, vehicle_type, payer, distance_km, price, paid_by, paid_at)
  VALUES (o.customer_id, left('Repas ' || f.name || ' · ' || o.ref, 200), 'petit', true, left(f.address || ', ' || f.city, 300), f.lat, f.lng,
    left(COALESCE('Restaurant ' || f.name || COALESCE(' · ' || f.landmark, ''), ''), 300), left(COALESCE(public.first_name_of(o.customer_id), 'Client'), 120),
    left(COALESCE(NULLIF(v_phone, ''), '00000000'), 30), o.delivery_address, o.delivery_lat, o.delivery_lng, o.delivery_instructions, f.vehicle, 'wallet',
    (q->>'distance_km')::numeric, o.delivery_fee, o.customer_id, now())
  RETURNING id INTO v_pid;
  SELECT * INTO pr FROM public.delivery_tariff((q->>'distance_km')::numeric, f.vehicle, COALESCE((q->>'out_of_city')::boolean, false), COALESCE((q->>'night')::boolean, false));
  INSERT INTO delivery_requests (parcel_id, driver_id, buyer_id, seller_id, status, vehicle_type, distance_km, base_price, commission, night_surcharge, surcharge_amount,
    total_delivery_price, pickup_address, delivery_address, pickup_location, delivery_location, cash_to_collect, pickup_cash, fee_held)
  VALUES (v_pid, NULL, o.customer_id, f.owner_id, 'pending', f.vehicle, (q->>'distance_km')::numeric, pr.base_price, COALESCE((q->>'commission')::numeric, pr.commission),
    COALESCE((q->>'night')::boolean, false), pr.surcharge, o.delivery_fee, left(f.address || ', ' || f.city, 300), o.delivery_address,
    COALESCE(q->'pickup', jsonb_build_object('lat', f.lat, 'lng', f.lng)), COALESCE(q->'dropoff', jsonb_build_object('lat', o.delivery_lat, 'lng', o.delivery_lng)), 0, 0, true)
  RETURNING id INTO v_did;
  UPDATE food_orders SET parcel_id = v_pid, delivery_id = v_did WHERE id = o.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT dp.user_id, 'delivery_request', 'Repas à livrer 🍲', f.name || ' · ' || (q->>'distance_km') || ' km · ' || round(o.delivery_fee) || ' FCFA · payé dans l''app',
    jsonb_build_object('delivery_id', v_did, 'parcel_id', v_pid)
  FROM driver_profiles dp WHERE dp.is_available AND dp.photo_url IS NOT NULL AND dp.user_id NOT IN (o.customer_id, f.owner_id) LIMIT 200;
END $function$;

CREATE OR REPLACE FUNCTION public.food_update_order(p_order uuid, p_action text, p_minutes integer DEFAULT NULL, p_reason text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; f food_places; v_msg text;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR NOT public._food_can(o.place_id) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO f FROM food_places WHERE id = o.place_id;
  CASE p_action
  WHEN 'accept' THEN
    IF o.status <> 'placed' THEN RAISE EXCEPTION 'Commande déjà traitée'; END IF;
    UPDATE food_orders SET status = 'accepted', accepted_at = now(), handled_by = auth.uid(), updated_at = now(),
      eta = GREATEST(COALESCE(scheduled_for, now()), now()) + make_interval(mins => COALESCE(p_minutes, public._food_prep(f)) + COALESCE((delivery_quote->>'minutes')::int, 0))
    WHERE id = o.id RETURNING * INTO o;
    -- courier called now for immediate orders (he arrives while the meal cooks); for later orders the job runs 30 min before
    IF o.mode = 'livraison' AND (o.scheduled_for IS NULL OR o.scheduled_for <= now() + interval '40 minutes') THEN PERFORM public._food_dispatch(o.id); END IF;
    v_msg := 'Commande acceptée ✅ : prête vers ' || to_char(public._food_local(f.country, o.eta), 'HH24:MI');
  WHEN 'preparing' THEN
    IF o.status NOT IN ('accepted','placed') THEN RAISE EXCEPTION 'Étape impossible'; END IF;
    IF o.status = 'placed' THEN UPDATE food_orders SET accepted_at = now() WHERE id = o.id; END IF;
    UPDATE food_orders SET status = 'preparing', updated_at = now() WHERE id = o.id RETURNING * INTO o;
    IF o.mode = 'livraison' THEN PERFORM public._food_dispatch(o.id); END IF;
    v_msg := 'En cuisine 👩🏾‍🍳';
  WHEN 'ready' THEN
    IF o.status NOT IN ('accepted','preparing') THEN RAISE EXCEPTION 'Étape impossible'; END IF;
    UPDATE food_orders SET status = 'ready', ready_at = now(), updated_at = now() WHERE id = o.id RETURNING * INTO o;
    v_msg := CASE o.mode WHEN 'emporter' THEN 'Votre commande est prête 🥡 : montrez le code ' || o.pickup_code || ' au comptoir'
      WHEN 'sur_place' THEN 'Servi à votre table 🍽️' || CASE WHEN o.payment_status = 'due' THEN ' : réglez l''addition dans l''app quand vous voulez' ELSE '' END
      ELSE 'Repas prêt : le livreur arrive 🛵' END;
  WHEN 'complete' THEN
    IF o.mode = 'livraison' THEN RAISE EXCEPTION 'La livraison se clôture à la remise par le livreur (code du client)'; END IF;
    IF o.mode = 'emporter' THEN RAISE EXCEPTION 'Demandez le code de retrait du client'; END IF;
    IF o.status NOT IN ('ready','preparing','accepted') THEN RAISE EXCEPTION 'Étape impossible'; END IF;
    IF o.payment_status = 'due' THEN RAISE EXCEPTION 'Le client n''a pas encore réglé l''addition dans l''app'; END IF;
    PERFORM public._food_complete(o.id);
    RETURN jsonb_build_object('success', true, 'status', 'completed');
  WHEN 'reject', 'cancel' THEN
    IF o.status IN ('completed','cancelled','rejected','delivering') THEN RAISE EXCEPTION 'Commande déjà clôturée ou en route'; END IF;
    IF p_action = 'reject' AND o.status <> 'placed' THEN RAISE EXCEPTION 'Commande déjà acceptée : utilisez « Annuler »'; END IF;
    IF o.delivery_id IS NOT NULL AND EXISTS (SELECT 1 FROM delivery_requests WHERE id = o.delivery_id AND status IN ('picked_up','delivered')) THEN
      RAISE EXCEPTION 'Le livreur a déjà le repas';
    END IF;
    PERFORM public._food_refund(o, COALESCE(NULLIF(btrim(p_reason), ''), 'refusée par le restaurant'));
    UPDATE food_orders SET status = CASE WHEN p_action = 'reject' THEN 'rejected' ELSE 'cancelled' END, cancelled_at = now(),
      cancel_reason = left(COALESCE(NULLIF(btrim(p_reason), ''), 'Restaurant indisponible'), 300), handled_by = auth.uid(), updated_at = now() WHERE id = o.id;
    v_msg := 'Commande ' || CASE WHEN p_action = 'reject' THEN 'refusée' ELSE 'annulée' END || ' par le restaurant' || COALESCE(' : ' || left(btrim(p_reason), 120), '') ||
      CASE WHEN o.payment_status = 'held' THEN '. Vous êtes remboursé dans l''app.' ELSE '.' END;
  ELSE RAISE EXCEPTION 'Action inconnue';
  END CASE;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.customer_id, 'order', f.name, o.ref || ' · ' || v_msg,
    jsonb_build_object('link', '/restaurants/commandes?commande=' || o.id));
  RETURN jsonb_build_object('success', true);
END $function$;

-- Take-away: the counter types the customer's 4-digit code.
CREATE OR REPLACE FUNCTION public.food_collect(p_order uuid, p_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order;
  IF NOT FOUND OR NOT public._food_can(o.place_id) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF NOT public.hit_rate_limit('food_collect:' || o.id, 6, 3600) THEN RAISE EXCEPTION 'Trop d''essais : demandez au client de valider sur son téléphone'; END IF;
  IF o.mode <> 'emporter' OR o.status NOT IN ('accepted','preparing','ready') THEN RAISE EXCEPTION 'Commande non retirable'; END IF;
  IF btrim(COALESCE(p_code, '')) <> o.pickup_code THEN RETURN jsonb_build_object('success', false, 'error', 'Code incorrect : ne remettez pas la commande'); END IF;
  PERFORM public._food_complete(o.id);
  RETURN jsonb_build_object('success', true);
END $function$;

-- Courier pick-up at the restaurant (agent code shown by the courier), by any staff member.
CREATE OR REPLACE FUNCTION public.food_handover(p_order uuid, p_agent_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; d delivery_requests; v_code text := upper(regexp_replace(btrim(COALESCE(p_agent_code, '')), '^.*[/-]', ''));
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order;
  IF NOT FOUND OR NOT public._food_can(o.place_id) OR o.delivery_id IS NULL THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF NOT public.hit_rate_limit('handover:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO d FROM delivery_requests WHERE id = o.delivery_id;
  IF d.status = 'picked_up' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF d.status <> 'accepted' OR d.driver_id IS NULL THEN RAISE EXCEPTION 'Aucun livreur n''a encore accepté la course'; END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = d.driver_id AND agent_code = v_code) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ce code ne correspond pas au livreur de la course. Ne lui remettez pas le repas.');
  END IF;
  RETURN public._pickup_delivery(d.id, auth.uid(), 'agent_code');
END $function$;

-- Customer side: cancel before the restaurant accepts, confirm a take-away, pay the bill at the end (in the app).
CREATE OR REPLACE FUNCTION public.food_customer_action(p_order uuid, p_action text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; f food_places; v_pay numeric;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order AND customer_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  SELECT * INTO f FROM food_places WHERE id = o.place_id;
  IF p_action = 'cancel' THEN
    IF o.status <> 'placed' THEN RAISE EXCEPTION 'Le restaurant a déjà accepté : demandez-lui d''annuler depuis la commande'; END IF;
    PERFORM public._food_refund(o, 'annulée par vous');
    UPDATE food_orders SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'Annulée par le client', updated_at = now() WHERE id = o.id;
    PERFORM public._food_notify_staff(f.id, 'Commande annulée par le client', o.ref, '/restaurants/gestion?onglet=commandes');
  ELSIF p_action = 'pay' THEN
    IF o.payment_status <> 'due' OR o.status IN ('cancelled','rejected') THEN RAISE EXCEPTION 'Rien à payer'; END IF;
    v_pay := o.subtotal - o.reward_discount - o.deposit_discount - o.pass_value + o.delivery_fee;
    PERFORM public._re_debit(auth.uid(), v_pay, 'purchase', 'Addition ' || o.ref || ' · ' || f.name, o.id);
    UPDATE food_orders SET payment_status = 'held', total_paid = v_pay, updated_at = now() WHERE id = o.id;
    PERFORM public._food_notify_staff(f.id, 'Addition réglée dans l''app 💳', o.ref || COALESCE(' · table ' || o.table_label, '') || ' · ' || round(v_pay) || ' FCFA', '/restaurants/gestion?onglet=commandes');
    IF o.status = 'ready' THEN PERFORM public._food_complete(o.id); END IF;
  ELSIF p_action = 'received' THEN
    IF o.mode = 'livraison' THEN RAISE EXCEPTION 'Donnez votre code au livreur à la remise'; END IF;
    IF o.status NOT IN ('ready','preparing','accepted') OR o.payment_status <> 'held' THEN RAISE EXCEPTION 'Commande pas encore prête'; END IF;
    PERFORM public._food_complete(o.id);
  ELSE RAISE EXCEPTION 'Action inconnue';
  END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.food_review(p_order uuid, p_rating integer, p_comment text DEFAULT NULL, p_taste integer DEFAULT NULL, p_speed integer DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders;
BEGIN
  SELECT * INTO o FROM food_orders WHERE id = p_order AND customer_id = auth.uid();
  IF NOT FOUND OR o.status <> 'completed' THEN RAISE EXCEPTION 'Notez une commande terminée'; END IF;
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Note entre 1 et 5'; END IF;
  INSERT INTO food_reviews (order_id, place_id, customer_id, rating, taste, speed, comment)
  VALUES (o.id, o.place_id, o.customer_id, p_rating, p_taste, p_speed, left(NULLIF(btrim(COALESCE(p_comment, '')), ''), 600))
  ON CONFLICT (order_id) DO UPDATE SET rating = EXCLUDED.rating, taste = EXCLUDED.taste, speed = EXCLUDED.speed, comment = EXCLUDED.comment;
  UPDATE food_places SET rating = (SELECT avg(rating) FROM food_reviews WHERE place_id = o.place_id AND NOT hidden),
    reviews_count = (SELECT count(*) FROM food_reviews WHERE place_id = o.place_id AND NOT hidden) WHERE id = o.place_id;
END $function$;

CREATE OR REPLACE FUNCTION public.food_reply_review(p_review uuid, p_reply text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v food_reviews;
BEGIN
  SELECT * INTO v FROM food_reviews WHERE id = p_review;
  IF NOT FOUND OR NOT public._food_can(v.place_id, ARRAY['manager']) THEN RAISE EXCEPTION 'Avis introuvable'; END IF;
  UPDATE food_reviews SET reply = left(NULLIF(btrim(p_reply), ''), 600) WHERE id = p_review;
END $function$;

-- Parcel delivered / picked up / cancelled: the meal order follows.
CREATE OR REPLACE FUNCTION public._food_on_parcel()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders;
BEGIN
  SELECT * INTO o FROM food_orders WHERE parcel_id = NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status <> 'cancelled' AND COALESCE(current_setting('miyashi.food_op', true), '0') <> '1' THEN
    RAISE EXCEPTION 'Livraison d''un repas : l''annulation se fait depuis la commande du restaurant';
  END IF;
  IF NEW.status = 'picked_up' AND OLD.status <> 'picked_up' THEN
    UPDATE food_orders SET status = 'delivering', ready_at = COALESCE(ready_at, now()), updated_at = now() WHERE id = o.id AND status IN ('accepted','preparing','ready');
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.customer_id, 'delivery', 'Votre repas est en route 🛵',
      o.ref || ' : donnez votre code de remise au livreur, et seulement à la réception.', jsonb_build_object('link', '/restaurants/commandes?commande=' || o.id));
  ELSIF NEW.status = 'delivered' AND OLD.status <> 'delivered' THEN
    PERFORM public._food_complete(o.id);
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS food_parcel_sync ON public.parcels;
CREATE TRIGGER food_parcel_sync BEFORE UPDATE OF status ON public.parcels FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public._food_on_parcel();

-- 6. Bookings ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_reserve(p_place uuid, p_at timestamptz, p_party integer, p_note text DEFAULT NULL, p_occasion text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_id uuid := gen_random_uuid(); v_ref text := public._food_ref('TB');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour réserver'; END IF;
  IF NOT public.hit_rate_limit('food_reserve:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop de réservations, réessayez plus tard'; END IF;
  SELECT * INTO f FROM food_places WHERE id = p_place AND status = 'published';
  IF NOT FOUND OR NOT f.takes_reservations THEN RAISE EXCEPTION 'Ce restaurant ne prend pas de réservation'; END IF;
  IF f.owner_id = auth.uid() THEN RAISE EXCEPTION 'Réservation impossible dans votre propre restaurant'; END IF;
  IF p_at < now() + interval '30 minutes' OR p_at > now() + interval '60 days' THEN RAISE EXCEPTION 'Choisissez une date entre 30 minutes et 60 jours'; END IF;
  IF p_party NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Nombre de personnes invalide'; END IF;
  IF NOT public._food_is_open(f, p_at) AND NOT (f.status = 'published' AND f.opening_hours = '{}'::jsonb) THEN RAISE EXCEPTION 'Le restaurant est fermé à cette heure'; END IF;
  IF f.reservation_deposit > 0 THEN PERFORM public._re_debit(auth.uid(), f.reservation_deposit, 'purchase', 'Acompte réservation ' || v_ref || ' · ' || f.name, v_id); END IF;
  INSERT INTO food_reservations (id, ref, place_id, customer_id, at, party, note, occasion, deposit, deposit_status)
  VALUES (v_id, v_ref, f.id, auth.uid(), p_at, p_party, left(NULLIF(btrim(COALESCE(p_note, '')), ''), 500), left(NULLIF(btrim(COALESCE(p_occasion, '')), ''), 60),
    f.reservation_deposit, CASE WHEN f.reservation_deposit > 0 THEN 'held' ELSE 'none' END);
  PERFORM public._food_notify_staff(f.id, 'Nouvelle réservation 📅', v_ref || ' · ' || p_party || ' pers. · ' || to_char(public._food_local(f.country, p_at), 'DD/MM à HH24:MI'),
    '/restaurants/gestion?onglet=reservations', ARRAY['manager','cashier','waiter']);
  RETURN jsonb_build_object('success', true, 'id', v_id, 'ref', v_ref, 'deposit', f.reservation_deposit);
END $function$;

CREATE OR REPLACE FUNCTION public.food_answer_reservation(p_id uuid, p_action text, p_note text DEFAULT NULL, p_table text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r food_reservations; f food_places; v_msg text;
BEGIN
  SELECT * INTO r FROM food_reservations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Réservation introuvable'; END IF;
  SELECT * INTO f FROM food_places WHERE id = r.place_id;
  IF r.customer_id = auth.uid() AND p_action = 'cancel' THEN
    IF r.status NOT IN ('requested','confirmed') THEN RAISE EXCEPTION 'Réservation déjà clôturée'; END IF;
    -- free cancellation up to 3 hours before; later, the deposit goes to the restaurant (table kept for you)
    IF r.deposit_status = 'held' THEN
      IF r.at - now() >= interval '3 hours' OR r.status = 'requested' THEN
        PERFORM public._re_credit(r.customer_id, r.deposit, 'refund', 'Acompte remboursé ' || r.ref, r.id);
        UPDATE food_reservations SET deposit_status = 'refunded' WHERE id = r.id;
      ELSE
        PERFORM public._re_release(f.owner_id, r.deposit, public.food_num('food_dinein_commission_pct', 2), 'Acompte conservé ' || r.ref, r.id);
        UPDATE food_reservations SET deposit_status = 'released' WHERE id = r.id;
      END IF;
    END IF;
    UPDATE food_reservations SET status = 'cancelled', updated_at = now() WHERE id = r.id;
    PERFORM public._food_notify_staff(f.id, 'Réservation annulée', r.ref || ' · ' || r.party || ' pers.', '/restaurants/gestion?onglet=reservations', ARRAY['manager','cashier','waiter']);
    RETURN jsonb_build_object('success', true);
  END IF;
  IF NOT public._food_can(r.place_id, ARRAY['manager','cashier','waiter']) THEN RAISE EXCEPTION 'Réservation introuvable'; END IF;
  CASE p_action
  WHEN 'confirm' THEN
    IF r.status <> 'requested' THEN RAISE EXCEPTION 'Déjà traitée'; END IF;
    UPDATE food_reservations SET status = 'confirmed', answer_note = left(p_note, 300), table_label = left(p_table, 20), updated_at = now() WHERE id = r.id;
    v_msg := 'Réservation confirmée ✅ pour le ' || to_char(public._food_local(f.country, r.at), 'DD/MM à HH24:MI');
  WHEN 'decline' THEN
    IF r.status NOT IN ('requested','confirmed') THEN RAISE EXCEPTION 'Déjà traitée'; END IF;
    IF r.deposit_status = 'held' THEN
      PERFORM public._re_credit(r.customer_id, r.deposit, 'refund', 'Acompte remboursé ' || r.ref, r.id);
      UPDATE food_reservations SET deposit_status = 'refunded' WHERE id = r.id;
    END IF;
    UPDATE food_reservations SET status = 'declined', answer_note = left(p_note, 300), updated_at = now() WHERE id = r.id;
    v_msg := 'Réservation impossible' || COALESCE(' : ' || left(p_note, 150), '') || CASE WHEN r.deposit_status = 'held' THEN '. Acompte remboursé dans l''app.' ELSE '.' END;
  WHEN 'seated' THEN
    IF r.status NOT IN ('requested','confirmed') THEN RAISE EXCEPTION 'Déjà traitée'; END IF;
    -- the deposit goes to the restaurant now and is deducted from the bill ordered in the app today
    IF r.deposit_status = 'held' THEN
      PERFORM public._re_release(f.owner_id, r.deposit, public.food_num('food_dinein_commission_pct', 2), 'Acompte réservation ' || r.ref, r.id);
      UPDATE food_reservations SET deposit_status = 'released', credit_left = r.deposit WHERE id = r.id;
    END IF;
    UPDATE food_reservations SET status = 'seated', table_label = COALESCE(left(p_table, 20), table_label), updated_at = now() WHERE id = r.id;
    v_msg := 'Bienvenue ! Commandez depuis votre table dans l''app' || CASE WHEN r.deposit > 0 THEN ' : votre acompte de ' || round(r.deposit) || ' FCFA sera déduit.' ELSE '.' END;
  WHEN 'no_show' THEN
    IF r.status NOT IN ('requested','confirmed') OR r.at > now() - interval '30 minutes' THEN RAISE EXCEPTION 'Attendez 30 minutes après l''heure prévue'; END IF;
    IF r.deposit_status = 'held' THEN
      PERFORM public._re_release(f.owner_id, r.deposit, public.food_num('food_dinein_commission_pct', 2), 'Acompte (absence) ' || r.ref, r.id);
      UPDATE food_reservations SET deposit_status = 'released' WHERE id = r.id;
    END IF;
    UPDATE food_reservations SET status = 'no_show', updated_at = now() WHERE id = r.id;
    v_msg := 'Absence constatée à votre réservation' || CASE WHEN r.deposit > 0 THEN ' : l''acompte revient au restaurant.' ELSE '.' END;
  ELSE RAISE EXCEPTION 'Action inconnue';
  END CASE;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (r.customer_id, 'order', f.name, r.ref || ' · ' || v_msg, jsonb_build_object('link', '/restaurants/commandes?onglet=reservations'));
  RETURN jsonb_build_object('success', true);
END $function$;

-- 7. Catering (weddings, baptisms, funerals, seminars) -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_catering_request(p_place uuid, p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_id uuid; v_ref text := public._food_ref('TR');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour demander un devis'; END IF;
  IF NOT public.hit_rate_limit('food_catering:' || auth.uid(), 10, 86400) THEN RAISE EXCEPTION 'Trop de demandes aujourd''hui'; END IF;
  SELECT * INTO f FROM food_places WHERE id = p_place AND status = 'published';
  IF NOT FOUND OR NOT f.does_catering THEN RAISE EXCEPTION 'Ce restaurant ne fait pas traiteur'; END IF;
  IF f.owner_id = auth.uid() THEN RAISE EXCEPTION 'Action impossible'; END IF;
  IF (p->>'event_date')::date < current_date + 1 THEN RAISE EXCEPTION 'Date de l''événement trop proche'; END IF;
  INSERT INTO food_catering (ref, place_id, customer_id, event_type, event_date, guests, budget, details, event_address)
  VALUES (v_ref, f.id, auth.uid(), btrim(p->>'event_type'), (p->>'event_date')::date, (p->>'guests')::int, NULLIF(p->>'budget', '')::numeric,
    btrim(p->>'details'), NULLIF(btrim(COALESCE(p->>'event_address', '')), ''))
  RETURNING id INTO v_id;
  PERFORM public._food_notify_staff(f.id, 'Demande traiteur 🎉', v_ref || ' · ' || btrim(p->>'event_type') || ' · ' || (p->>'guests') || ' invités · ' || to_char((p->>'event_date')::date, 'DD/MM/YYYY'),
    '/restaurants/gestion?onglet=traiteur', ARRAY['manager']);
  RETURN jsonb_build_object('success', true, 'id', v_id, 'ref', v_ref);
END $function$;

CREATE OR REPLACE FUNCTION public.food_catering_action(p_id uuid, p_action text, p_amount numeric DEFAULT NULL, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c food_catering; f food_places; v_mine boolean; v_comm numeric;
BEGIN
  SELECT * INTO c FROM food_catering WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  SELECT * INTO f FROM food_places WHERE id = c.place_id;
  v_mine := c.customer_id = auth.uid();
  IF NOT v_mine AND NOT public._food_can(c.place_id, ARRAY['manager']) THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  CASE p_action
  WHEN 'quote' THEN
    IF v_mine OR c.status NOT IN ('sent','quoted') THEN RAISE EXCEPTION 'Devis impossible'; END IF;
    IF COALESCE(p_amount, 0) <= 0 THEN RAISE EXCEPTION 'Indiquez le montant du devis'; END IF;
    UPDATE food_catering SET status = 'quoted', quote_amount = round(p_amount), quote_note = left(p_note, 1500), quoted_at = now(), updated_at = now() WHERE id = c.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (c.customer_id, 'order', 'Devis traiteur reçu 📄',
      f.name || ' · ' || c.ref || ' : ' || round(p_amount) || ' FCFA. Acceptez et payez dans l''app (argent gardé jusqu''après l''événement).', jsonb_build_object('link', '/restaurants/commandes?onglet=traiteur'));
  WHEN 'decline' THEN
    IF c.status NOT IN ('sent','quoted') THEN RAISE EXCEPTION 'Déjà traitée'; END IF;
    UPDATE food_catering SET status = CASE WHEN v_mine THEN 'cancelled' ELSE 'declined' END, quote_note = COALESCE(left(p_note, 1500), quote_note), updated_at = now() WHERE id = c.id;
  WHEN 'pay' THEN
    IF NOT v_mine OR c.status <> 'quoted' THEN RAISE EXCEPTION 'Aucun devis à payer'; END IF;
    PERFORM public._re_debit(auth.uid(), c.quote_amount, 'purchase', 'Traiteur ' || c.ref || ' · ' || f.name, c.id);
    UPDATE food_catering SET status = 'paid', paid_amount = c.quote_amount, updated_at = now() WHERE id = c.id;
    PERFORM public._food_notify_staff(f.id, 'Devis traiteur payé ✅', c.ref || ' · ' || round(c.quote_amount) || ' FCFA gardés par MIYASHI, versés après l''événement.', '/restaurants/gestion?onglet=traiteur', ARRAY['manager']);
  WHEN 'done' THEN
    IF NOT v_mine OR c.status <> 'paid' THEN RAISE EXCEPTION 'Rien à valider'; END IF;
    v_comm := public._re_release(f.owner_id, c.paid_amount, public.food_num('food_catering_commission_pct', 5), 'Traiteur ' || c.ref, c.id);
    UPDATE food_catering SET status = 'done', commission = v_comm, updated_at = now() WHERE id = c.id;
    PERFORM public._food_notify_staff(f.id, 'Paiement traiteur versé 💰', c.ref, '/restaurants/gestion?onglet=traiteur', ARRAY['manager']);
  WHEN 'cancel' THEN
    IF c.status <> 'paid' THEN RAISE EXCEPTION 'Rien à annuler'; END IF;
    -- the caterer can always cancel (full refund); the customer, up to 7 days before the event
    IF v_mine AND c.event_date < current_date + 7 THEN RAISE EXCEPTION 'Moins de 7 jours avant l''événement : ouvrez un litige si besoin'; END IF;
    PERFORM public._re_credit(c.customer_id, c.paid_amount, 'refund', 'Remboursement traiteur ' || c.ref, c.id);
    UPDATE food_catering SET status = 'refunded', updated_at = now() WHERE id = c.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (CASE WHEN v_mine THEN f.owner_id ELSE c.customer_id END, 'order', 'Traiteur annulé',
      c.ref || ' annulé' || CASE WHEN v_mine THEN ' par le client.' ELSE ' par le traiteur : remboursé dans l''app.' END, jsonb_build_object('link', '/restaurants/commandes?onglet=traiteur'));
  WHEN 'dispute' THEN
    IF NOT v_mine OR c.status <> 'paid' THEN RAISE EXCEPTION 'Litige impossible'; END IF;
    UPDATE food_catering SET status = 'disputed', dispute_reason = left(COALESCE(p_note, 'Litige'), 1000), updated_at = now() WHERE id = c.id;
    PERFORM public._notify_staff('Litige traiteur', c.ref || ' · ' || left(COALESCE(p_note, ''), 200), '/admin?onglet=restauration');
  ELSE RAISE EXCEPTION 'Action inconnue';
  END CASE;
  RETURN jsonb_build_object('success', true);
END $function$;

-- 8. Meal passes (cantine: 10 or 20 meals paid in advance at a lower price) --------------------------------
CREATE OR REPLACE FUNCTION public.food_save_pass(p jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_place uuid := (p->>'place_id')::uuid; v_id uuid := NULLIF(p->>'id', '')::uuid;
BEGIN
  IF v_place IS NULL OR NOT public._food_can(v_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO food_passes (place_id, name, meals, price, valid_days, description)
    VALUES (v_place, btrim(p->>'name'), (p->>'meals')::int, (p->>'price')::numeric, COALESCE(NULLIF(p->>'valid_days', '')::int, 30), NULLIF(btrim(COALESCE(p->>'description', '')), ''))
    RETURNING id INTO v_id;
  ELSE
    -- price and meals stay as sold: only the name, text, length and sale on/off change
    UPDATE food_passes SET name = btrim(COALESCE(p->>'name', name)), description = NULLIF(btrim(COALESCE(p->>'description', '')), ''),
      valid_days = COALESCE(NULLIF(p->>'valid_days', '')::int, valid_days), active = COALESCE((p->>'active')::boolean, active)
    WHERE id = v_id AND place_id = v_place;
    IF NOT FOUND THEN RAISE EXCEPTION 'Carnet introuvable'; END IF;
  END IF;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.food_buy_pass(p_pass uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE x food_passes; f food_places; v_id uuid := gen_random_uuid();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous'; END IF;
  SELECT * INTO x FROM food_passes WHERE id = p_pass AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carnet indisponible'; END IF;
  SELECT * INTO f FROM food_places WHERE id = x.place_id AND status = 'published';
  IF NOT FOUND OR f.owner_id = auth.uid() THEN RAISE EXCEPTION 'Carnet indisponible'; END IF;
  IF (SELECT count(*) FROM food_pass_wallets WHERE user_id = auth.uid() AND place_id = f.id AND status = 'active') >= 3 THEN RAISE EXCEPTION 'Vous avez déjà 3 carnets actifs ici'; END IF;
  -- kept by MIYASHI and paid to the restaurant meal by meal; meals not eaten by the end date are refunded
  PERFORM public._re_debit(auth.uid(), x.price, 'purchase', 'Carnet ' || x.name || ' · ' || f.name, v_id);
  INSERT INTO food_pass_wallets (id, pass_id, place_id, user_id, meals_total, meals_left, meal_value, paid, expires_at)
  VALUES (v_id, x.id, f.id, auth.uid(), x.meals, x.meals, x.price / x.meals, x.price, now() + make_interval(days => x.valid_days));
  PERFORM public._food_notify_staff(f.id, 'Carnet de repas vendu 🎟️', x.name || ' · ' || round(x.price) || ' FCFA', '/restaurants/gestion?onglet=carnets', ARRAY['manager']);
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $function$;

-- 9. Spaces ----------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_my_space()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'orders', (SELECT COALESCE(jsonb_agg(x ORDER BY x->>'created_at' DESC), '[]') FROM (
      SELECT to_jsonb(o) - 'commission' - 'commission_pct' - 'handled_by' - 'delivery_quote' || jsonb_build_object('place', jsonb_build_object('name', f.name, 'slug', f.slug, 'logo_url', f.logo_url, 'country', f.country),
        'reviewed', EXISTS (SELECT 1 FROM food_reviews r WHERE r.order_id = o.id),
        'delivery_code', CASE WHEN o.mode = 'livraison' THEN (SELECT p.handover_code FROM parcels p WHERE p.id = o.parcel_id) END,
        'track_token', CASE WHEN o.mode = 'livraison' THEN (SELECT p.track_token FROM parcels p WHERE p.id = o.parcel_id) END,
        'courier', CASE WHEN o.delivery_id IS NOT NULL THEN (SELECT jsonb_build_object('status', d.status, 'name', public.first_name_of(d.driver_id), 'due_at', d.due_at)
          FROM delivery_requests d WHERE d.id = o.delivery_id) END,
        'due_now', CASE WHEN o.payment_status = 'due' THEN o.subtotal - o.reward_discount - o.deposit_discount - o.pass_value + o.delivery_fee ELSE 0 END) x
      FROM food_orders o JOIN food_places f ON f.id = o.place_id WHERE o.customer_id = auth.uid() ORDER BY o.created_at DESC LIMIT 60) q),
    'reservations', (SELECT COALESCE(jsonb_agg(to_jsonb(r) || jsonb_build_object('place', jsonb_build_object('name', f.name, 'slug', f.slug)) ORDER BY r.at DESC), '[]')
      FROM food_reservations r JOIN food_places f ON f.id = r.place_id WHERE r.customer_id = auth.uid() AND r.created_at > now() - interval '180 days'),
    'passes', (SELECT COALESCE(jsonb_agg(to_jsonb(w) || jsonb_build_object('name', x.name, 'place', jsonb_build_object('name', f.name, 'slug', f.slug)) ORDER BY w.created_at DESC), '[]')
      FROM food_pass_wallets w JOIN food_passes x ON x.id = w.pass_id JOIN food_places f ON f.id = w.place_id WHERE w.user_id = auth.uid()),
    'catering', (SELECT COALESCE(jsonb_agg(to_jsonb(c) - 'commission' || jsonb_build_object('place', jsonb_build_object('name', f.name, 'slug', f.slug)) ORDER BY c.created_at DESC), '[]')
      FROM food_catering c JOIN food_places f ON f.id = c.place_id WHERE c.customer_id = auth.uid()),
    'loyalty', (SELECT COALESCE(jsonb_agg(jsonb_build_object('stamps', l.stamps, 'rewards', l.rewards, 'every', f.loyalty_every, 'value', f.loyalty_value, 'name', f.name, 'slug', f.slug)), '[]')
      FROM food_loyalty l JOIN food_places f ON f.id = l.place_id WHERE l.user_id = auth.uid() AND f.loyalty_every IS NOT NULL),
    'follows', (SELECT COALESCE(jsonb_agg(public._food_card(f)), '[]') FROM food_follows w JOIN food_places f ON f.id = w.place_id WHERE w.user_id = auth.uid() AND f.status = 'published'))
$function$;

CREATE OR REPLACE FUNCTION public.food_manager_space(p_place uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); f food_places; v_role text; v_today date;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT x.* INTO f FROM food_places x WHERE (p_place IS NULL OR x.id = p_place)
    AND (x.owner_id = me OR EXISTS (SELECT 1 FROM food_staff s WHERE s.place_id = x.id AND s.user_id = me)) ORDER BY (x.owner_id = me) DESC, x.created_at LIMIT 1;
  IF f.id IS NULL THEN RETURN jsonb_build_object('places', '[]'::jsonb, 'place', NULL); END IF;
  v_role := CASE WHEN f.owner_id = me THEN 'owner' ELSE (SELECT role FROM food_staff WHERE place_id = f.id AND user_id = me) END;
  v_today := public._food_local(f.country)::date;
  RETURN jsonb_build_object(
    'places', (SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'slug', x.slug, 'status', x.status, 'role', CASE WHEN x.owner_id = me THEN 'owner' ELSE s.role END) ORDER BY x.name)
      FROM food_places x LEFT JOIN food_staff s ON s.place_id = x.id AND s.user_id = me WHERE x.owner_id = me OR s.user_id IS NOT NULL),
    'role', v_role, 'today', v_today,
    'place', to_jsonb(f) - 'admin_note' || jsonb_build_object('is_open', public._food_is_open(f), 'prep_now', public._food_prep(f), 'busy', f.busy_until > now()),
    'categories', (SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.position, c.name), '[]') FROM food_categories c WHERE c.place_id = f.id),
    'items', (SELECT COALESCE(jsonb_agg(to_jsonb(i) || jsonb_build_object('on_now', public._food_item_on(i, f.country),
        'left_today', CASE WHEN i.daily_limit IS NULL THEN NULL WHEN i.sold_on = v_today THEN GREATEST(i.daily_limit - i.sold_count, 0) ELSE i.daily_limit END) ORDER BY i.position, i.name), '[]')
      FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL),
    'specials', (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.day, s.created_at), '[]') FROM food_specials s WHERE s.place_id = f.id AND s.day >= v_today - 1),
    'plans', (SELECT COALESCE(jsonb_agg(to_jsonb(w) ORDER BY w.weekday, w.name), '[]') FROM food_special_plans w WHERE w.place_id = f.id),
    'passes', (SELECT COALESCE(jsonb_agg(to_jsonb(x) || jsonb_build_object('sold', (SELECT count(*) FROM food_pass_wallets w WHERE w.pass_id = x.id),
        'active_holders', (SELECT count(*) FROM food_pass_wallets w WHERE w.pass_id = x.id AND w.status = 'active')) ORDER BY x.created_at), '[]') FROM food_passes x WHERE x.place_id = f.id),
    'staff', CASE WHEN v_role IN ('owner','manager') THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', public.first_name_of(s.user_id), 'role', s.role, 'joined_at', s.joined_at)), '[]')
      FROM food_staff s WHERE s.place_id = f.id) END,
    'invites', CASE WHEN v_role = 'owner' THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('code', i.code, 'role', i.role, 'expires_at', i.expires_at)), '[]')
      FROM food_invites i WHERE i.place_id = f.id AND i.used_by IS NULL AND i.expires_at > now()) END,
    'reservations', (SELECT COALESCE(jsonb_agg(to_jsonb(r) || jsonb_build_object('name', public.first_name_of(r.customer_id)) ORDER BY r.at), '[]')
      FROM food_reservations r WHERE r.place_id = f.id AND (r.at > now() - interval '1 day' OR r.status = 'requested')),
    'catering', CASE WHEN v_role IN ('owner','manager') THEN (SELECT COALESCE(jsonb_agg(to_jsonb(c) || jsonb_build_object('name', public.first_name_of(c.customer_id)) ORDER BY c.created_at DESC), '[]')
      FROM food_catering c WHERE c.place_id = f.id AND c.created_at > now() - interval '180 days') END,
    'reviews', (SELECT COALESCE(jsonb_agg(to_jsonb(v) || jsonb_build_object('name', public.first_name_of(v.customer_id)) ORDER BY v.created_at DESC), '[]')
      FROM (SELECT * FROM food_reviews WHERE place_id = f.id ORDER BY created_at DESC LIMIT 50) v),
    'followers', (SELECT count(*) FROM food_follows WHERE place_id = f.id));
END $function$;

-- Kitchen board: live orders (and the day's bookings), polled every few seconds.
CREATE OR REPLACE FUNCTION public.food_kitchen(p_place uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places;
BEGIN
  SELECT * INTO f FROM food_places WHERE id = p_place;
  IF NOT FOUND OR NOT public._food_can(p_place) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  RETURN jsonb_build_object('now', now(), 'is_open', public._food_is_open(f), 'paused', f.paused, 'prep_now', public._food_prep(f), 'busy', f.busy_until > now(),
    'orders', (SELECT COALESCE(jsonb_agg(to_jsonb(o) - 'commission' - 'delivery_quote' - 'pickup_code' || jsonb_build_object('customer', public.first_name_of(o.customer_id),
        'courier', CASE WHEN o.delivery_id IS NOT NULL THEN (SELECT jsonb_build_object('status', d.status, 'name', public.first_name_of(d.driver_id)) FROM delivery_requests d WHERE d.id = o.delivery_id) END)
        ORDER BY COALESCE(o.scheduled_for, o.created_at)), '[]')
      FROM food_orders o WHERE o.place_id = p_place AND (o.status IN ('placed','accepted','preparing','ready','delivering') OR (o.payment_status = 'due' AND o.status NOT IN ('cancelled','rejected')))),
    'done_today', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'ref', o.ref, 'status', o.status, 'mode', o.mode, 'subtotal', o.subtotal, 'table_label', o.table_label,
        'completed_at', COALESCE(o.completed_at, o.cancelled_at)) ORDER BY COALESCE(o.completed_at, o.cancelled_at) DESC), '[]')
      FROM food_orders o WHERE o.place_id = p_place AND o.status IN ('completed','cancelled','rejected') AND public._food_local(f.country, o.created_at)::date = public._food_local(f.country)::date),
    'bookings_today', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'ref', r.ref, 'at', r.at, 'party', r.party, 'status', r.status, 'table_label', r.table_label,
        'name', public.first_name_of(r.customer_id), 'occasion', r.occasion) ORDER BY r.at), '[]')
      FROM food_reservations r WHERE r.place_id = p_place AND public._food_local(f.country, r.at)::date = public._food_local(f.country)::date AND r.status IN ('requested','confirmed','seated')));
END $function$;

CREATE OR REPLACE FUNCTION public.food_stats(p_place uuid, p_days integer DEFAULT 30)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places; v_from timestamptz := now() - make_interval(days => LEAST(GREATEST(p_days, 1), 365));
BEGIN
  SELECT * INTO f FROM food_places WHERE id = p_place;
  IF NOT FOUND OR NOT public._food_can(p_place, ARRAY['manager']) THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  RETURN jsonb_build_object(
    'revenue', (SELECT COALESCE(sum(subtotal - reward_discount - deposit_discount), 0) FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from),
    'commission', (SELECT COALESCE(sum(commission), 0) FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from),
    'orders', (SELECT count(*) FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from),
    'cancelled', (SELECT count(*) FROM food_orders WHERE place_id = p_place AND status IN ('cancelled','rejected') AND created_at >= v_from),
    'avg_ticket', (SELECT round(COALESCE(avg(subtotal), 0)) FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from),
    'avg_prep_minutes', (SELECT round(avg(extract(epoch FROM ready_at - accepted_at) / 60)) FROM food_orders WHERE place_id = p_place AND ready_at IS NOT NULL AND accepted_at IS NOT NULL AND created_at >= v_from),
    'by_mode', (SELECT COALESCE(jsonb_object_agg(mode, n), '{}') FROM (SELECT mode, count(*) n FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from GROUP BY mode) m),
    'by_day', (SELECT COALESCE(jsonb_agg(jsonb_build_object('day', d, 'revenue', r, 'orders', n) ORDER BY d), '[]') FROM (
      SELECT public._food_local(f.country, completed_at)::date d, sum(subtotal - reward_discount - deposit_discount) r, count(*) n
      FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from GROUP BY 1) x),
    'by_hour', (SELECT COALESCE(jsonb_agg(jsonb_build_object('hour', h, 'orders', n) ORDER BY h), '[]') FROM (
      SELECT extract(hour FROM public._food_local(f.country, created_at))::int h, count(*) n FROM food_orders WHERE place_id = p_place AND status = 'completed' AND created_at >= v_from GROUP BY 1) x),
    'top', (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'revenue', rev) ORDER BY qty DESC), '[]') FROM (
      SELECT l->>'name' name, sum((l->>'qty')::int) qty, sum((l->>'qty')::int * (l->>'unit_price')::numeric) rev
      FROM food_orders o, jsonb_array_elements(o.items) l WHERE o.place_id = p_place AND o.status = 'completed' AND o.completed_at >= v_from GROUP BY 1 ORDER BY 2 DESC LIMIT 10) t),
    'repeat_customers', (SELECT count(*) FROM (SELECT customer_id FROM food_orders WHERE place_id = p_place AND status = 'completed' AND completed_at >= v_from GROUP BY 1 HAVING count(*) > 1) r),
    'rating', round(f.rating, 1), 'reviews_count', f.reviews_count, 'followers', (SELECT count(*) FROM food_follows WHERE place_id = p_place));
END $function$;

-- 10. Admin --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.food_admin_list(p_filter text DEFAULT 'all')
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('moderator') OR public.is_staff('support')) THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  RETURN jsonb_build_object(
    'places', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'slug', f.slug, 'city', f.city, 'kind', f.kind, 'status', f.status,
        'hygiene_status', f.hygiene_status, 'hygiene_doc_path', f.hygiene_doc_path, 'rating', round(f.rating, 1), 'orders_count', f.orders_count, 'created_at', f.created_at,
        'owner', public.first_name_of(f.owner_id), 'admin_note', f.admin_note,
        'reports', (SELECT count(*) FROM reports r WHERE r.target_type = 'restaurant' AND r.target_id = f.id AND r.status = 'pending'),
        'cancel_rate', (SELECT round(100.0 * count(*) FILTER (WHERE o.status IN ('cancelled','rejected')) / NULLIF(count(*), 0)) FROM food_orders o WHERE o.place_id = f.id AND o.created_at > now() - interval '30 days'))
        ORDER BY (f.hygiene_status = 'pending') DESC, f.created_at DESC), '[]')
      FROM food_places f WHERE p_filter = 'all' OR (p_filter = 'hygiene' AND f.hygiene_status = 'pending') OR (p_filter = 'reported' AND EXISTS (SELECT 1 FROM reports r WHERE r.target_type = 'restaurant' AND r.target_id = f.id AND r.status = 'pending'))),
    'disputes', (SELECT COALESCE(jsonb_agg(to_jsonb(c) || jsonb_build_object('place', (SELECT name FROM food_places WHERE id = c.place_id))), '[]') FROM food_catering c WHERE c.status = 'disputed'),
    'totals', jsonb_build_object('published', (SELECT count(*) FROM food_places WHERE status = 'published'),
      'orders_7d', (SELECT count(*) FROM food_orders WHERE created_at > now() - interval '7 days'),
      'gmv_7d', (SELECT COALESCE(sum(subtotal), 0) FROM food_orders WHERE status = 'completed' AND completed_at > now() - interval '7 days'),
      'commission_7d', (SELECT COALESCE(sum(commission), 0) FROM food_orders WHERE status = 'completed' AND completed_at > now() - interval '7 days')));
END $function$;

CREATE OR REPLACE FUNCTION public.food_admin_action(p_place uuid, p_action text, p_note text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE f food_places;
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('moderator')) THEN RAISE EXCEPTION 'Réservé à la modération'; END IF;
  SELECT * INTO f FROM food_places WHERE id = p_place FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant introuvable'; END IF;
  CASE p_action
  WHEN 'hygiene_ok' THEN UPDATE food_places SET hygiene_status = 'verified', hygiene_note = left(p_note, 300) WHERE id = p_place;
  WHEN 'hygiene_ko' THEN UPDATE food_places SET hygiene_status = 'rejected', hygiene_note = left(COALESCE(p_note, 'Document illisible ou expiré'), 300) WHERE id = p_place;
  WHEN 'suspend' THEN UPDATE food_places SET status = 'suspended', paused = true, admin_note = left(p_note, 500) WHERE id = p_place;
  WHEN 'restore' THEN UPDATE food_places SET status = 'published', paused = false, admin_note = left(p_note, 500) WHERE id = p_place;
  ELSE RAISE EXCEPTION 'Action inconnue';
  END CASE;
  UPDATE reports SET status = 'resolved', admin_notes = left(p_note, 500), updated_at = now() WHERE target_type = 'restaurant' AND target_id = p_place AND status = 'pending' AND p_action IN ('suspend','restore');
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (f.owner_id, 'system',
    CASE p_action WHEN 'hygiene_ok' THEN 'Hygiène vérifiée ✅' WHEN 'hygiene_ko' THEN 'Certificat d''hygiène refusé' WHEN 'suspend' THEN 'Restaurant suspendu' ELSE 'Restaurant rétabli' END,
    f.name || COALESCE(' : ' || left(p_note, 200), ''), jsonb_build_object('link', '/restaurants/gestion?onglet=reglages'));
END $function$;

CREATE OR REPLACE FUNCTION public.food_admin_resolve_catering(p_id uuid, p_refund numeric, p_note text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c food_catering; f food_places; v_rest numeric;
BEGIN
  IF NOT (public.is_admin() OR public.is_staff('support')) THEN RAISE EXCEPTION 'Réservé au support'; END IF;
  SELECT * INTO c FROM food_catering WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR c.status <> 'disputed' THEN RAISE EXCEPTION 'Aucun litige ouvert'; END IF;
  IF p_refund < 0 OR p_refund > c.paid_amount THEN RAISE EXCEPTION 'Montant invalide'; END IF;
  SELECT * INTO f FROM food_places WHERE id = c.place_id;
  PERFORM public._re_credit(c.customer_id, p_refund, 'refund', 'Litige traiteur ' || c.ref, c.id);
  v_rest := c.paid_amount - p_refund;
  PERFORM public._re_release(f.owner_id, v_rest, public.food_num('food_catering_commission_pct', 5), 'Traiteur (litige) ' || c.ref, c.id);
  UPDATE food_catering SET status = CASE WHEN v_rest = 0 THEN 'refunded' ELSE 'done' END, dispute_reason = dispute_reason || ' · Décision : ' || COALESCE(left(p_note, 300), ''), updated_at = now() WHERE id = c.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT u, 'order', 'Litige traiteur tranché', c.ref || ' : ' || round(p_refund) || ' FCFA remboursés au client, ' || round(v_rest) || ' FCFA au traiteur.', jsonb_build_object('link', '/restaurants/commandes?onglet=traiteur')
  FROM unnest(ARRAY[c.customer_id, f.owner_id]) u;
END $function$;

-- 11. Schedules -----------------------------------------------------------------------------------------
-- Every 5 minutes: unanswered orders refunded, couriers called for pre-orders, finished orders closed.
CREATE OR REPLACE FUNCTION public.food_tick()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o food_orders; n_rej int := 0; n_disp int := 0; n_done int := 0; f food_places;
BEGIN
  FOR o IN SELECT * FROM food_orders WHERE status = 'placed'
      AND COALESCE(scheduled_for - interval '60 minutes', created_at) < now() - make_interval(mins => public.food_num('food_accept_minutes', 15)::int)
      FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._food_refund(o, 'pas de réponse du restaurant');
    UPDATE food_orders SET status = 'rejected', cancelled_at = now(), cancel_reason = 'Pas de réponse du restaurant', updated_at = now() WHERE id = o.id;
    SELECT * INTO f FROM food_places WHERE id = o.place_id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.customer_id, 'order', 'Commande non acceptée',
      o.ref || ' · ' || f.name || ' n''a pas répondu à temps.' || CASE WHEN o.payment_status = 'held' THEN ' Vous êtes remboursé dans l''app.' ELSE '' END,
      jsonb_build_object('link', '/restaurants/commandes?commande=' || o.id));
    PERFORM public._food_notify_staff(o.place_id, 'Commande perdue ⚠️', o.ref || ' n''a pas été acceptée à temps : client remboursé.', '/restaurants/gestion?onglet=commandes', ARRAY['manager']);
    n_rej := n_rej + 1;
  END LOOP;
  FOR o IN SELECT * FROM food_orders WHERE mode = 'livraison' AND parcel_id IS NULL AND status IN ('accepted','preparing') AND scheduled_for <= now() + interval '40 minutes' LOOP
    PERFORM public._food_dispatch(o.id); n_disp := n_disp + 1;
  END LOOP;
  FOR o IN SELECT * FROM food_orders WHERE mode IN ('emporter','sur_place') AND status = 'ready' AND payment_status = 'held'
      AND ready_at < now() - make_interval(hours => public.food_num('food_auto_complete_hours', 6)::int) FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._food_complete(o.id); n_done := n_done + 1;
  END LOOP;
  RETURN jsonb_build_object('rejected', n_rej, 'dispatched', n_disp, 'completed', n_done);
END $function$;

-- Every morning: dishes of the day from the weekly plans, followers told, expired passes refunded,
-- catering paid after the event, forgotten bookings closed.
CREATE OR REPLACE FUNCTION public.food_daily()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE n_sp int := 0; n_fol int := 0; n_pass int := 0; n_cat int := 0; w food_pass_wallets; c food_catering; f food_places; r food_reservations;
BEGIN
  INSERT INTO food_specials (place_id, plan_id, day, name, description, photo_url, price, portions)
  SELECT pl.place_id, pl.id, public._food_local(fp.country)::date, pl.name, pl.description, pl.photo_url, pl.price, pl.portions
  FROM food_special_plans pl JOIN food_places fp ON fp.id = pl.place_id
  WHERE pl.active AND fp.status = 'published' AND pl.weekday = extract(dow FROM public._food_local(fp.country))::int
  ON CONFLICT (plan_id, day) WHERE plan_id IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS n_sp = ROW_COUNT;

  WITH today AS (
    SELECT fp.id, fp.name, fp.slug, string_agg(s.name || ' ' || round(s.price) || ' F', ', ' ORDER BY s.price) AS dishes
    FROM food_places fp JOIN food_specials s ON s.place_id = fp.id AND s.day = public._food_local(fp.country)::date
    WHERE fp.status = 'published' GROUP BY fp.id, fp.name, fp.slug),
  upd AS (UPDATE food_follows fo SET notified_on = current_date FROM today t WHERE fo.place_id = t.id AND fo.notified_on IS DISTINCT FROM current_date
    RETURNING fo.user_id, t.name, t.slug, t.dishes)
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT user_id, 'promotion', 'Plat du jour chez ' || name || ' 🍲', left(dishes, 200), jsonb_build_object('link', '/restaurant/' || slug) FROM upd;
  GET DIAGNOSTICS n_fol = ROW_COUNT;

  FOR w IN SELECT * FROM food_pass_wallets WHERE status IN ('active') AND expires_at < now() FOR UPDATE SKIP LOCKED LOOP
    IF w.meals_left > 0 THEN PERFORM public._re_credit(w.user_id, round(w.meals_left * w.meal_value), 'refund', 'Repas non consommés du carnet (' || w.meals_left || ')', w.id); END IF;
    UPDATE food_pass_wallets SET status = CASE WHEN w.meals_left > 0 THEN 'refunded' ELSE 'expired' END WHERE id = w.id;
    n_pass := n_pass + 1;
  END LOOP;

  FOR c IN SELECT * FROM food_catering WHERE status = 'paid' AND event_date + public.food_num('food_catering_release_days', 2)::int <= current_date FOR UPDATE SKIP LOCKED LOOP
    SELECT * INTO f FROM food_places WHERE id = c.place_id;
    UPDATE food_catering SET status = 'done', commission = public._re_release(f.owner_id, c.paid_amount, public.food_num('food_catering_commission_pct', 5), 'Traiteur ' || c.ref, c.id), updated_at = now() WHERE id = c.id;
    n_cat := n_cat + 1;
  END LOOP;

  FOR r IN SELECT * FROM food_reservations WHERE status = 'requested' AND at < now() FOR UPDATE SKIP LOCKED LOOP
    IF r.deposit_status = 'held' THEN
      PERFORM public._re_credit(r.customer_id, r.deposit, 'refund', 'Acompte remboursé ' || r.ref || ' (pas de réponse)', r.id);
      UPDATE food_reservations SET deposit_status = 'refunded' WHERE id = r.id;
    END IF;
    UPDATE food_reservations SET status = 'expired', updated_at = now() WHERE id = r.id;
  END LOOP;
  -- deposit credit not used the day of the booking: nothing to do (already the restaurant's); credit cleared
  UPDATE food_reservations SET credit_left = 0 WHERE status = 'seated' AND credit_left > 0 AND at < now() - interval '1 day';
  RETURN jsonb_build_object('specials', n_sp, 'followers_told', n_fol, 'passes_closed', n_pass, 'catering_released', n_cat);
END $function$;

-- Live updates for the kitchen screen and the customer's order page.
DROP POLICY IF EXISTS "food orders parties" ON public.food_orders;
CREATE POLICY "food orders parties" ON public.food_orders FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR (SELECT public._food_can(place_id)));

-- 12. Grants -------------------------------------------------------------------------------------------
REVOKE ALL ON public.food_places, public.food_staff, public.food_invites, public.food_categories, public.food_items, public.food_special_plans, public.food_specials,
  public.food_passes, public.food_pass_wallets, public.food_reservations, public.food_orders, public.food_reviews, public.food_loyalty, public.food_follows, public.food_catering FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.food_places, public.food_staff, public.food_invites, public.food_categories, public.food_items, public.food_special_plans, public.food_specials,
  public.food_passes, public.food_pass_wallets, public.food_reservations, public.food_orders, public.food_reviews, public.food_loyalty, public.food_follows, public.food_catering FROM authenticated;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.food_num(text, numeric)', 'public._food_local(text, timestamptz)', 'public._food_is_open(public.food_places, timestamptz)',
    'public._food_prep(public.food_places)', 'public._food_item_on(public.food_items, text, timestamptz)', 'public._food_slug(text)', 'public._food_ref(text)',
    'public._food_notify_staff(uuid, text, text, text, text[])', 'public._food_card(public.food_places, double precision, double precision)',
    'public._food_clean_options(jsonb)', 'public._food_media(text, text)', 'public._food_price_lines(public.food_places, jsonb, timestamptz, boolean)', 'public._food_refund(public.food_orders, text)',
    'public._food_complete(uuid)', 'public._food_dispatch(uuid)', 'public._food_on_parcel()', 'public.food_tick()', 'public.food_daily()'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
  END LOOP;
  -- RLS policy helper: needs to be callable by signed-in users (it only answers about the caller).
  EXECUTE 'REVOKE EXECUTE ON FUNCTION public._food_can(uuid, text[]) FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public._food_can(uuid, text[]) TO authenticated';
  FOREACH f IN ARRAY ARRAY['public.food_save_place(jsonb)', 'public.food_set_service(uuid, boolean, integer)', 'public.food_save_category(uuid, text, uuid, integer)',
    'public.food_delete_category(uuid)', 'public.food_save_item(jsonb)', 'public.food_item_status(uuid, boolean, boolean)', 'public.food_save_special(jsonb)',
    'public.food_delete_special(uuid)', 'public.food_save_plan(jsonb)', 'public.food_invite(uuid, text)', 'public.food_join(text)', 'public.food_remove_staff(uuid, uuid)',
    'public.food_submit_hygiene(uuid, text)', 'public.food_follow(uuid)', 'public.food_report(uuid, text, text)', 'public.food_quote(jsonb)', 'public.food_place_order(jsonb)',
    'public.food_update_order(uuid, text, integer, text)', 'public.food_collect(uuid, text)', 'public.food_handover(uuid, text)', 'public.food_customer_action(uuid, text)',
    'public.food_review(uuid, integer, text, integer, integer)', 'public.food_reply_review(uuid, text)',
    'public.food_reserve(uuid, timestamptz, integer, text, text)', 'public.food_answer_reservation(uuid, text, text, text)',
    'public.food_catering_request(uuid, jsonb)', 'public.food_catering_action(uuid, text, numeric, text)', 'public.food_save_pass(jsonb)', 'public.food_buy_pass(uuid)',
    'public.food_my_space()', 'public.food_manager_space(uuid)', 'public.food_kitchen(uuid)', 'public.food_stats(uuid, integer)',
    'public.food_admin_list(text)', 'public.food_admin_action(uuid, text, text)', 'public.food_admin_resolve_catering(uuid, numeric, text)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO authenticated';
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.food_search(jsonb)', 'public.food_specials_today(jsonb)', 'public.food_place_public(text)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO anon, authenticated';
  END LOOP;
END $$;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('miyashi-food-tick', 'miyashi-food-daily');
SELECT cron.schedule('miyashi-food-tick', '*/5 * * * *', 'SELECT public.food_tick()');
SELECT cron.schedule('miyashi-food-daily', '17 5 * * *', 'SELECT public.food_daily()');
