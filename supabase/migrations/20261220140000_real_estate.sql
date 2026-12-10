-- MIYASHI Immo: detailed property listings (rent, sale, short stay, land, offices, shops), real estate agencies with
-- agents, visits, applications and offers, leases / stays / sale deposits paid in the app (escrow, never cash),
-- monthly rent paid in the app, check-in / check-out reports, documents checked by MIYASHI, alerts, favourites,
-- reports and moderation. Every write goes through a SECURITY DEFINER function; tables are read through RPCs.

-- 0. Settings -------------------------------------------------------------------------------------------
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('re_commission_pct', '3', 'Immobilier : commission MIYASHI (%) sur loyers, avances, frais d''agence et séjours'),
  ('re_sale_commission_pct', '1', 'Immobilier : commission MIYASHI (%) sur les acomptes de vente'),
  ('re_boost_price_week', '2000', 'Immobilier : prix d''une semaine de mise en avant (FCFA)'),
  ('re_listing_days', '90', 'Immobilier : durée de publication d''une annonce (jours)'),
  ('re_auto_release_days', '3', 'Immobilier : jours après l''entrée dans les lieux avant versement automatique au propriétaire')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.re_num(p_key text, p_default numeric)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT COALESCE((SELECT (value #>> '{}')::numeric FROM platform_settings WHERE key = p_key), p_default) $function$;

-- 1. Agencies ------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.re_agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  slug text NOT NULL UNIQUE,
  logo_url text, cover_url text, city text NOT NULL, country text NOT NULL DEFAULT 'TG', address text,
  description text, opening_hours text, license_number text, services text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  review_note text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.re_agencies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re agency owner or admin" ON public.re_agencies;
CREATE POLICY "re agency owner or admin" ON public.re_agencies FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.re_agency_members (
  agency_id uuid NOT NULL REFERENCES public.re_agencies ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'agent' CHECK (role IN ('agent','manager')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS re_agency_members_one ON public.re_agency_members (user_id) WHERE status = 'active';
ALTER TABLE public.re_agency_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re members read" ON public.re_agency_members;
CREATE POLICY "re members read" ON public.re_agency_members FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin())
  OR EXISTS (SELECT 1 FROM public.re_agencies a WHERE a.id = agency_id AND a.owner_id = (SELECT auth.uid())));

CREATE TABLE IF NOT EXISTS public.re_agency_invites (
  code text PRIMARY KEY, agency_id uuid NOT NULL REFERENCES public.re_agencies ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'agent' CHECK (role IN ('agent','manager')),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', used_by uuid REFERENCES auth.users ON DELETE SET NULL, used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS re_agency_invites_agency ON public.re_agency_invites (agency_id);
ALTER TABLE public.re_agency_invites ENABLE ROW LEVEL SECURITY;

-- 2. Listings ------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.re_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE DEFAULT ('IMM-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  owner_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  agency_id uuid REFERENCES public.re_agencies ON DELETE SET NULL,
  agent_id uuid REFERENCES auth.users ON DELETE SET NULL,
  transaction text NOT NULL CHECK (transaction IN ('rent','sale','short_stay')),
  property_type text NOT NULL CHECK (property_type IN ('apartment','house','villa','studio','room','land','office','shop','warehouse','building')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 8 AND 120),
  description text NOT NULL CHECK (char_length(description) BETWEEN 30 AND 5000),
  country text NOT NULL DEFAULT 'TG', city text NOT NULL, district text NOT NULL, landmark text,
  lat double precision CHECK (lat BETWEEN -90 AND 90), lng double precision CHECK (lng BETWEEN -180 AND 180),
  price numeric NOT NULL CHECK (price > 0),
  price_period text NOT NULL DEFAULT 'month' CHECK (price_period IN ('month','night','week','total')),
  negotiable boolean NOT NULL DEFAULT false,
  charges_monthly numeric NOT NULL DEFAULT 0 CHECK (charges_monthly >= 0),
  deposit_months numeric NOT NULL DEFAULT 0 CHECK (deposit_months BETWEEN 0 AND 12),
  advance_months numeric NOT NULL DEFAULT 0 CHECK (advance_months BETWEEN 0 AND 24),
  agency_fee numeric NOT NULL DEFAULT 0 CHECK (agency_fee >= 0),
  surface_m2 numeric CHECK (surface_m2 > 0), land_m2 numeric CHECK (land_m2 > 0),
  rooms smallint CHECK (rooms BETWEEN 0 AND 100), bedrooms smallint CHECK (bedrooms BETWEEN 0 AND 50), bathrooms smallint CHECK (bathrooms BETWEEN 0 AND 50),
  floor smallint, total_floors smallint, year_built smallint CHECK (year_built BETWEEN 1900 AND 2100),
  furnished text NOT NULL DEFAULT 'unfurnished' CHECK (furnished IN ('unfurnished','semi','furnished')),
  condition text NOT NULL DEFAULT 'good' CHECK (condition IN ('new','good','to_renovate','under_construction')),
  amenities text[] NOT NULL DEFAULT '{}',
  title_document text CHECK (title_document IN ('titre_foncier','permis_habiter','logement','convention','attestation_vente','bail','autre')),
  docs_verified boolean NOT NULL DEFAULT false,
  photos text[] NOT NULL DEFAULT '{}' CHECK (array_length(photos, 1) IS NULL OR array_length(photos, 1) <= 20),
  video_url text, floor_plan_url text,
  available_from date, min_stay_nights smallint CHECK (min_stay_nights BETWEEN 1 AND 365), max_guests smallint CHECK (max_guests BETWEEN 1 AND 50),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published','rejected','paused','rented','sold','expired','archived')),
  review_note text, views integer NOT NULL DEFAULT 0, contacts integer NOT NULL DEFAULT 0,
  boosted_until timestamptz, published_at timestamptz, expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS re_listings_search ON public.re_listings (status, transaction, property_type, city);
CREATE INDEX IF NOT EXISTS re_listings_owner ON public.re_listings (owner_id);
CREATE INDEX IF NOT EXISTS re_listings_agency ON public.re_listings (agency_id) WHERE agency_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS re_listings_agent ON public.re_listings (agent_id) WHERE agent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS re_listings_published ON public.re_listings (published_at DESC) WHERE status = 'published';
ALTER TABLE public.re_listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re listing managers" ON public.re_listings;
CREATE POLICY "re listing managers" ON public.re_listings FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()) OR agent_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.re_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.re_listings ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('titre_foncier','permis_habiter','logement','convention','attestation_vente','bail','mandat','identite','autre')),
  file_path text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note text, created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS re_documents_listing ON public.re_documents (listing_id);
CREATE INDEX IF NOT EXISTS re_documents_owner ON public.re_documents (owner_id);
ALTER TABLE public.re_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re docs owner" ON public.re_documents;
CREATE POLICY "re docs owner" ON public.re_documents FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()) OR (SELECT public.is_staff('moderator')));

CREATE TABLE IF NOT EXISTS public.re_favorites (
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.re_listings ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX IF NOT EXISTS re_favorites_listing ON public.re_favorites (listing_id);
ALTER TABLE public.re_favorites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re own favorites" ON public.re_favorites;
CREATE POLICY "re own favorites" ON public.re_favorites FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.re_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  criteria jsonb NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true,
  last_checked_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS re_alerts_user ON public.re_alerts (user_id);
ALTER TABLE public.re_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re own alerts" ON public.re_alerts;
CREATE POLICY "re own alerts" ON public.re_alerts FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- 3. Visits, applications, deals, rents, reports -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.re_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.re_listings ON DELETE CASCADE,
  visitor_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  at timestamptz NOT NULL, mode text NOT NULL DEFAULT 'in_person' CHECK (mode IN ('in_person','video')),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','declined','cancelled','done','no_show')),
  note text, host_note text, proposed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS re_visits_listing ON public.re_visits (listing_id);
CREATE INDEX IF NOT EXISTS re_visits_visitor ON public.re_visits (visitor_id);
CREATE INDEX IF NOT EXISTS re_visits_host ON public.re_visits (host_id, at);
ALTER TABLE public.re_visits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re visit parties" ON public.re_visits;
CREATE POLICY "re visit parties" ON public.re_visits FOR SELECT TO authenticated USING ((SELECT auth.uid()) IN (visitor_id, host_id) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.re_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.re_listings ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('rent','buy','stay')),
  message text, offer_amount numeric CHECK (offer_amount > 0), start_date date, end_date date,
  occupants smallint CHECK (occupants BETWEEN 1 AND 50), profession text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','declined','withdrawn','expired')),
  host_note text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS re_applications_one_open ON public.re_applications (listing_id, applicant_id) WHERE status = 'submitted';
CREATE INDEX IF NOT EXISTS re_applications_host ON public.re_applications (host_id, status);
CREATE INDEX IF NOT EXISTS re_applications_applicant ON public.re_applications (applicant_id);
ALTER TABLE public.re_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re application parties" ON public.re_applications;
CREATE POLICY "re application parties" ON public.re_applications FOR SELECT TO authenticated USING ((SELECT auth.uid()) IN (applicant_id, host_id) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.re_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE DEFAULT ('CTR-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  listing_id uuid NOT NULL REFERENCES public.re_listings ON DELETE RESTRICT,
  application_id uuid REFERENCES public.re_applications ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('lease','stay','sale')),
  tenant_id uuid NOT NULL REFERENCES auth.users ON DELETE RESTRICT,
  host_id uuid NOT NULL REFERENCES auth.users ON DELETE RESTRICT,
  agency_id uuid REFERENCES public.re_agencies ON DELETE SET NULL,
  start_date date NOT NULL, end_date date,
  monthly_rent numeric NOT NULL DEFAULT 0, deposit_amount numeric NOT NULL DEFAULT 0, advance_months numeric NOT NULL DEFAULT 0,
  advance_amount numeric NOT NULL DEFAULT 0, fee_amount numeric NOT NULL DEFAULT 0, stay_amount numeric NOT NULL DEFAULT 0,
  sale_price numeric NOT NULL DEFAULT 0, sale_deposit numeric NOT NULL DEFAULT 0,
  commission_pct numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','paid','active','ending','completed','cancelled','disputed')),
  escrow_held numeric NOT NULL DEFAULT 0 CHECK (escrow_held >= 0), deposit_held numeric NOT NULL DEFAULT 0 CHECK (deposit_held >= 0),
  paid_at timestamptz, keys_at timestamptz, ended_at timestamptz, next_rent_due date, reminded_for date,
  notice_end_date date, deposit_withheld numeric, withheld_reason text,
  dispute_reason text, resolution text, tenant_done boolean NOT NULL DEFAULT false, host_done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS re_deals_tenant ON public.re_deals (tenant_id);
CREATE INDEX IF NOT EXISTS re_deals_host ON public.re_deals (host_id);
CREATE INDEX IF NOT EXISTS re_deals_listing ON public.re_deals (listing_id);
CREATE INDEX IF NOT EXISTS re_deals_rent_due ON public.re_deals (next_rent_due) WHERE status = 'active';
ALTER TABLE public.re_deals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re deal parties" ON public.re_deals;
CREATE POLICY "re deal parties" ON public.re_deals FOR SELECT TO authenticated USING ((SELECT auth.uid()) IN (tenant_id, host_id) OR (SELECT public.is_admin()));

CREATE TABLE IF NOT EXISTS public.re_rent_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.re_deals ON DELETE CASCADE,
  period date NOT NULL, amount numeric NOT NULL CHECK (amount > 0), commission numeric NOT NULL DEFAULT 0,
  paid_by uuid REFERENCES auth.users ON DELETE SET NULL, paid_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, period)
);
ALTER TABLE public.re_rent_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re rent parties" ON public.re_rent_payments;
CREATE POLICY "re rent parties" ON public.re_rent_payments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.re_deals d WHERE d.id = deal_id
  AND ((SELECT auth.uid()) IN (d.tenant_id, d.host_id) OR (SELECT public.is_admin()))));

CREATE TABLE IF NOT EXISTS public.re_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.re_deals ON DELETE CASCADE,
  phase text NOT NULL CHECK (phase IN ('move_in','move_out')),
  made_by uuid REFERENCES auth.users ON DELETE SET NULL,
  rooms jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(rooms) = 'array' AND jsonb_array_length(rooms) <= 30),
  meters jsonb NOT NULL DEFAULT '{}', keys_count smallint CHECK (keys_count BETWEEN 0 AND 50),
  photos text[] NOT NULL DEFAULT '{}', remarks text,
  tenant_ok boolean, tenant_note text, tenant_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, phase)
);
ALTER TABLE public.re_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "re inspection parties" ON public.re_inspections;
CREATE POLICY "re inspection parties" ON public.re_inspections FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.re_deals d WHERE d.id = deal_id
  AND ((SELECT auth.uid()) IN (d.tenant_id, d.host_id) OR (SELECT public.is_admin()))));

ALTER TABLE public.moderation_flags DROP CONSTRAINT IF EXISTS moderation_flags_target_type_check;
ALTER TABLE public.moderation_flags ADD CONSTRAINT moderation_flags_target_type_check
  CHECK (target_type IN ('product','service','user','order','message','property'));

-- Private bucket for title deeds, permits and mandates (only the owner and MIYASHI moderators read them).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('property-documents', 'property-documents', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760, allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "Owners upload property documents" ON storage.objects;
CREATE POLICY "Owners upload property documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'property-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS "Owners and moderators read property documents" ON storage.objects;
CREATE POLICY "Owners and moderators read property documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'property-documents' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR public.is_staff('moderator')));
DROP POLICY IF EXISTS "Owners delete property documents" ON storage.objects;
CREATE POLICY "Owners delete property documents" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'property-documents' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

-- 4. Helpers -------------------------------------------------------------------------------------------
-- Who may manage a listing: its publisher, its agent, the agency owner or an active agency member.
CREATE OR REPLACE FUNCTION public._re_can_manage(l public.re_listings, p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p_user IS NOT NULL AND (l.owner_id = p_user OR l.agent_id IS NOT DISTINCT FROM p_user
    OR (l.agency_id IS NOT NULL AND (EXISTS (SELECT 1 FROM re_agencies a WHERE a.id = l.agency_id AND a.owner_id = p_user)
      OR EXISTS (SELECT 1 FROM re_agency_members m WHERE m.agency_id = l.agency_id AND m.user_id = p_user AND m.status = 'active'))))
$function$;

-- Who gets the money of a listing: the agency owner for agency listings, the publisher otherwise.
CREATE OR REPLACE FUNCTION public._re_payee(l public.re_listings)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT COALESCE((SELECT a.owner_id FROM re_agencies a WHERE a.id = l.agency_id AND a.status = 'approved'), l.owner_id) $function$;

-- Wallet moves (always in the app). Debit refuses when the balance is too low.
CREATE OR REPLACE FUNCTION public._re_debit(p_user uuid, p_amount numeric, p_type text, p_label text, p_ref uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN; END IF;
  UPDATE wallets SET balance = balance - p_amount, updated_at = now() WHERE user_id = p_user AND balance >= p_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant (% FCFA) : rechargez votre portefeuille dans l''app', round(p_amount); END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status) VALUES (p_user, p_type, -p_amount, p_label, p_ref, 'wallet', 'completed');
END $function$;

CREATE OR REPLACE FUNCTION public._re_credit(p_user uuid, p_amount numeric, p_type text, p_label text, p_ref uuid, p_earned boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN; END IF;
  INSERT INTO wallets (user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + p_amount, total_earned = total_earned + CASE WHEN p_earned THEN p_amount ELSE 0 END, updated_at = now() WHERE user_id = p_user;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status) VALUES (p_user, p_type, p_amount, p_label, p_ref, 'wallet', 'completed');
END $function$;

-- Pays the host out of escrow, MIYASHI commission taken. Returns the commission.
CREATE OR REPLACE FUNCTION public._re_release(p_host uuid, p_amount numeric, p_pct numeric, p_label text, p_ref uuid)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_comm numeric := round(COALESCE(p_amount, 0) * COALESCE(p_pct, 0) / 100);
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN 0; END IF;
  PERFORM public._re_credit(p_host, p_amount, 'escrow_release', p_label, p_ref, true);
  IF v_comm > 0 THEN
    UPDATE wallets SET balance = balance - v_comm, total_earned = GREATEST(total_earned - v_comm, 0), updated_at = now() WHERE user_id = p_host;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status) VALUES (p_host, 'commission', -v_comm, 'Commission MIYASHI · ' || p_label, p_ref, 'wallet', 'completed');
  END IF;
  RETURN v_comm;
END $function$;

-- Public card of a listing (no exact position: rounded to about 300 m, no phone, no street number).
CREATE OR REPLACE FUNCTION public._re_card(l public.re_listings)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('id', l.id, 'ref', l.ref, 'transaction', l.transaction, 'property_type', l.property_type, 'title', l.title,
    'city', l.city, 'district', l.district, 'country', l.country, 'price', l.price, 'price_period', l.price_period, 'negotiable', l.negotiable,
    'surface_m2', l.surface_m2, 'land_m2', l.land_m2, 'rooms', l.rooms, 'bedrooms', l.bedrooms, 'bathrooms', l.bathrooms, 'furnished', l.furnished,
    'photo', l.photos[1], 'photos_count', COALESCE(array_length(l.photos, 1), 0), 'docs_verified', l.docs_verified,
    'boosted', COALESCE(l.boosted_until > now(), false), 'published_at', l.published_at, 'status', l.status,
    'lat', round(l.lat::numeric, 3), 'lng', round(l.lng::numeric, 3),
    'agency', (SELECT jsonb_build_object('name', a.name, 'slug', a.slug, 'logo_url', a.logo_url) FROM re_agencies a WHERE a.id = l.agency_id AND a.status = 'approved'),
    'owner_verified', COALESCE((SELECT p.is_verified FROM profiles p WHERE p.user_id = l.owner_id), false))
$function$;

-- 5. Listings: save, publish rules, status, renew, boost, delete -----------------------------------------
CREATE OR REPLACE FUNCTION public.re_save_listing(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); l re_listings; v_id uuid := NULLIF(p->>'id', '')::uuid; v_title text; v_desc text; v_h1 int; v_h2 int;
  v_photos text[]; u text; v_agency uuid; v_submit boolean := COALESCE((p->>'submit')::boolean, true); v_status text; v_reasons jsonb := '[]';
  v_median numeric; v_verified boolean; v_amen text[]; v_old_photos text[] := '{}'; v_tx text; v_period text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF public.is_guest() THEN RAISE EXCEPTION 'Créez un compte pour publier une annonce'; END IF;
  IF NOT public.hit_rate_limit('re_save:' || me, 60, 3600) THEN RAISE EXCEPTION 'Trop de modifications, réessayez plus tard'; END IF;
  IF v_id IS NOT NULL THEN
    SELECT * INTO l FROM re_listings WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR NOT public._re_can_manage(l, me) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
    IF l.status IN ('archived','sold') THEN RAISE EXCEPTION 'Cette annonce est close'; END IF;
    v_old_photos := l.photos;
  ELSE
    IF (SELECT count(*) FROM re_listings WHERE owner_id = me AND status NOT IN ('archived','expired','rejected')) >= 200 THEN RAISE EXCEPTION '200 annonces actives au maximum'; END IF;
  END IF;
  v_tx := p->>'transaction';
  IF v_tx NOT IN ('rent','sale','short_stay') THEN RAISE EXCEPTION 'Choisissez location, vente ou courte durée'; END IF;
  v_period := CASE v_tx WHEN 'sale' THEN 'total' WHEN 'short_stay' THEN COALESCE(NULLIF(p->>'price_period', ''), 'night') ELSE 'month' END;
  IF v_tx = 'short_stay' AND v_period NOT IN ('night','week') THEN RAISE EXCEPTION 'Courte durée : prix par nuit ou par semaine'; END IF;
  IF p->>'property_type' = 'land' AND v_tx = 'short_stay' THEN RAISE EXCEPTION 'Un terrain ne se loue pas à la nuit'; END IF;
  -- no phone numbers, e-mails or links: contact and payment stay in the app
  SELECT masked, hits INTO v_title, v_h1 FROM public.mask_contacts(btrim(COALESCE(p->>'title', '')));
  SELECT masked, hits INTO v_desc, v_h2 FROM public.mask_contacts(btrim(COALESCE(p->>'description', '')));
  IF char_length(v_title) < 8 THEN RAISE EXCEPTION 'Titre trop court (8 caractères minimum)'; END IF;
  IF char_length(v_desc) < 30 THEN RAISE EXCEPTION 'Décrivez le bien en au moins 30 caractères'; END IF;
  IF char_length(btrim(COALESCE(p->>'city', ''))) < 2 OR char_length(btrim(COALESCE(p->>'district', ''))) < 2 THEN RAISE EXCEPTION 'Indiquez la ville et le quartier'; END IF;
  IF COALESCE(NULLIF(p->>'price', '')::numeric, 0) <= 0 THEN RAISE EXCEPTION 'Indiquez le prix'; END IF;
  SELECT array_agg(x) INTO v_photos FROM jsonb_array_elements_text(COALESCE(p->'photos', '[]')) x;
  v_photos := COALESCE(v_photos, '{}');
  IF array_length(v_photos, 1) > 20 THEN RAISE EXCEPTION '20 photos au maximum'; END IF;
  FOREACH u IN ARRAY v_photos LOOP
    IF NOT (public._own_upload(u) OR u = ANY (v_old_photos)) THEN RAISE EXCEPTION 'Envoyez les photos depuis l''application'; END IF;
  END LOOP;
  IF NOT (public._own_upload(p->>'floor_plan_url') OR p->>'floor_plan_url' IS NOT DISTINCT FROM l.floor_plan_url) THEN RAISE EXCEPTION 'Envoyez le plan depuis l''application'; END IF;
  IF NULLIF(p->>'video_url', '') IS NOT NULL AND p->>'video_url' !~ '^https://(www\.)?(youtube\.com|youtu\.be|[a-z0-9.-]+\.supabase\.co)/' THEN RAISE EXCEPTION 'Vidéo : lien YouTube ou vidéo envoyée dans l''app'; END IF;
  SELECT array_agg(DISTINCT x) INTO v_amen FROM jsonb_array_elements_text(COALESCE(p->'amenities', '[]')) x
    WHERE x IN ('eau_courante','forage','chateau_eau','electricite','compteur_prepaye','groupe_electrogene','solaire','climatisation','ventilateurs',
      'cuisine_equipee','placards','carrelage','plafond','douche_interne','wc_interne','balcon','terrasse','jardin','piscine','parking','garage',
      'cloture','portail','gardien','videosurveillance','ascenseur','internet','meuble','dependance','buanderie','route_bitumee','proche_ecole','proche_marche','proche_hopital');
  -- agency listing: only for owners / members of an approved agency
  v_agency := NULLIF(p->>'agency_id', '')::uuid;
  IF v_agency IS NOT NULL AND NOT EXISTS (SELECT 1 FROM re_agencies a WHERE a.id = v_agency AND a.status = 'approved'
       AND (a.owner_id = me OR EXISTS (SELECT 1 FROM re_agency_members m WHERE m.agency_id = a.id AND m.user_id = me AND m.status = 'active'))) THEN
    RAISE EXCEPTION 'Agence introuvable ou pas encore validée';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO re_listings (owner_id, transaction, property_type, title, description, city, district, price) VALUES
      (me, v_tx, p->>'property_type', v_title, v_desc, btrim(p->>'city'), btrim(p->>'district'), (p->>'price')::numeric) RETURNING * INTO l;
  END IF;
  UPDATE re_listings SET transaction = v_tx, property_type = p->>'property_type', title = left(v_title, 120), description = left(v_desc, 5000),
    country = COALESCE(NULLIF(p->>'country', ''), 'TG'), city = left(btrim(p->>'city'), 80), district = left(btrim(p->>'district'), 80),
    landmark = left(NULLIF(btrim((public.mask_contacts(COALESCE(p->>'landmark', ''))).masked), ''), 160),
    lat = NULLIF(p->>'lat', '')::double precision, lng = NULLIF(p->>'lng', '')::double precision,
    price = (p->>'price')::numeric, price_period = v_period, negotiable = COALESCE((p->>'negotiable')::boolean, false),
    charges_monthly = COALESCE(NULLIF(p->>'charges_monthly', '')::numeric, 0),
    deposit_months = CASE WHEN v_tx = 'rent' THEN COALESCE(NULLIF(p->>'deposit_months', '')::numeric, 0) ELSE 0 END,
    advance_months = CASE WHEN v_tx = 'rent' THEN COALESCE(NULLIF(p->>'advance_months', '')::numeric, 0) ELSE 0 END,
    agency_fee = COALESCE(NULLIF(p->>'agency_fee', '')::numeric, 0),
    surface_m2 = NULLIF(p->>'surface_m2', '')::numeric, land_m2 = NULLIF(p->>'land_m2', '')::numeric,
    rooms = NULLIF(p->>'rooms', '')::smallint, bedrooms = NULLIF(p->>'bedrooms', '')::smallint, bathrooms = NULLIF(p->>'bathrooms', '')::smallint,
    floor = NULLIF(p->>'floor', '')::smallint, total_floors = NULLIF(p->>'total_floors', '')::smallint, year_built = NULLIF(p->>'year_built', '')::smallint,
    furnished = COALESCE(NULLIF(p->>'furnished', ''), 'unfurnished'), condition = COALESCE(NULLIF(p->>'condition', ''), 'good'),
    amenities = COALESCE(v_amen, '{}'), title_document = NULLIF(p->>'title_document', ''),
    photos = v_photos, video_url = NULLIF(p->>'video_url', ''), floor_plan_url = NULLIF(p->>'floor_plan_url', ''),
    available_from = NULLIF(p->>'available_from', '')::date,
    min_stay_nights = CASE WHEN v_tx = 'short_stay' THEN COALESCE(NULLIF(p->>'min_stay_nights', '')::smallint, 1) END,
    max_guests = NULLIF(p->>'max_guests', '')::smallint,
    agency_id = v_agency, agent_id = CASE WHEN v_agency IS NULL THEN NULL WHEN l.agency_id IS NOT DISTINCT FROM v_agency THEN COALESCE(l.agent_id, me) ELSE me END,
    updated_at = now()
  WHERE id = l.id RETURNING * INTO l;

  IF NOT v_submit THEN
    UPDATE re_listings SET status = CASE WHEN status IN ('published','pending') THEN status ELSE 'draft' END WHERE id = l.id RETURNING * INTO l;
    RETURN jsonb_build_object('success', true, 'id', l.id, 'ref', l.ref, 'status', l.status);
  END IF;
  IF COALESCE(array_length(l.photos, 1), 0) < 3 AND l.property_type <> 'land' THEN RAISE EXCEPTION 'Ajoutez au moins 3 photos pour publier'; END IF;

  -- checks before publication: banned words, price far below the market, photos already used by someone else
  SELECT COALESCE(jsonb_agg(jsonb_build_object('keyword', b.keyword, 'reason', b.reason, 'severity', b.severity)), '[]') INTO v_reasons
  FROM banned_keywords b WHERE position(b.keyword IN lower(l.title || ' ' || l.description)) > 0;
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x.price) INTO v_median FROM re_listings x
  WHERE x.id <> l.id AND x.status IN ('published','rented','sold') AND x.transaction = l.transaction AND x.property_type = l.property_type
    AND x.city = l.city AND x.price_period = l.price_period HAVING count(*) >= 5;
  IF v_median IS NOT NULL AND l.price < v_median * 0.4 THEN
    v_reasons := v_reasons || jsonb_build_object('reason', 'Prix très inférieur au marché (médiane ' || round(v_median) || ' FCFA)', 'severity', 'medium');
  END IF;
  IF EXISTS (SELECT 1 FROM re_listings x WHERE x.id <> l.id AND x.owner_id <> l.owner_id AND x.photos && l.photos) THEN
    v_reasons := v_reasons || jsonb_build_object('reason', 'Photos déjà utilisées dans l''annonce d''un autre compte', 'severity', 'high');
  END IF;
  v_verified := COALESCE((SELECT is_verified FROM profiles WHERE user_id = me), false)
    OR EXISTS (SELECT 1 FROM re_agencies a WHERE a.id = l.agency_id AND a.status = 'approved');
  IF jsonb_array_length(v_reasons) > 0 THEN
    INSERT INTO moderation_flags (target_type, target_id, source, severity, reasons)
    VALUES ('property', l.id, 'rules', CASE WHEN v_reasons::text ~ '"(block|high)"' THEN 'high' ELSE 'medium' END, v_reasons);
    v_status := 'pending';
  ELSIF v_verified THEN
    v_status := 'published';
  ELSE
    v_status := 'pending';
  END IF;
  -- a published listing stays online for minor edits unless a check fails
  IF l.status = 'published' AND jsonb_array_length(v_reasons) = 0 THEN v_status := 'published'; END IF;
  UPDATE re_listings SET status = v_status,
    published_at = CASE WHEN v_status = 'published' THEN COALESCE(published_at, now()) ELSE published_at END,
    expires_at = CASE WHEN v_status = 'published' AND (expires_at IS NULL OR expires_at < now()) THEN now() + make_interval(days => public.re_num('re_listing_days', 90)::int) ELSE expires_at END
  WHERE id = l.id RETURNING * INTO l;
  IF v_status = 'pending' THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'system', 'Annonce immobilière à vérifier', l.ref || ' · ' || left(l.title, 80), jsonb_build_object('link', '/admin?tab=immobilier')
    FROM user_roles ur WHERE ur.role IN ('admin','moderator');
  END IF;
  RETURN jsonb_build_object('success', true, 'id', l.id, 'ref', l.ref, 'status', l.status, 'masked', COALESCE(v_h1, 0) + COALESCE(v_h2, 0) > 0,
    'review', jsonb_array_length(v_reasons) > 0, 'verified', v_verified);
END $function$;

CREATE OR REPLACE FUNCTION public.re_set_listing_status(p_listing uuid, p_status text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings;
BEGIN
  SELECT * INTO l FROM re_listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND OR NOT public._re_can_manage(l, auth.uid()) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF p_status NOT IN ('paused','published','rented','sold','archived') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  IF p_status = 'published' AND l.status NOT IN ('paused','rented') THEN RAISE EXCEPTION 'Seule une annonce en pause peut être remise en ligne'; END IF;
  IF p_status IN ('rented','sold','archived') AND EXISTS (SELECT 1 FROM re_deals d WHERE d.listing_id = l.id AND d.status IN ('awaiting_payment','paid','disputed')) THEN
    RAISE EXCEPTION 'Un contrat est en cours de paiement sur cette annonce';
  END IF;
  UPDATE re_listings SET status = p_status, updated_at = now(),
    expires_at = CASE WHEN p_status = 'published' AND expires_at < now() THEN now() + make_interval(days => public.re_num('re_listing_days', 90)::int) ELSE expires_at END
  WHERE id = l.id;
  -- open applications are closed when the property is gone
  IF p_status IN ('rented','sold','archived') THEN
    UPDATE re_applications SET status = 'expired', decided_at = now() WHERE listing_id = l.id AND status = 'submitted';
    UPDATE re_visits SET status = 'cancelled', host_note = 'Bien plus disponible', updated_at = now() WHERE listing_id = l.id AND status IN ('requested','confirmed') AND at > now();
  END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_renew_listing(p_listing uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings;
BEGIN
  SELECT * INTO l FROM re_listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND OR NOT public._re_can_manage(l, auth.uid()) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF l.status NOT IN ('expired','published') THEN RAISE EXCEPTION 'Seule une annonce publiée ou expirée se renouvelle'; END IF;
  IF l.published_at IS NULL THEN RAISE EXCEPTION 'Cette annonce n''a jamais été validée'; END IF;
  UPDATE re_listings SET status = 'published', expires_at = now() + make_interval(days => public.re_num('re_listing_days', 90)::int), updated_at = now() WHERE id = l.id;
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_boost_listing(p_listing uuid, p_weeks integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; v_price numeric;
BEGIN
  SELECT * INTO l FROM re_listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND OR NOT public._re_can_manage(l, auth.uid()) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF l.status <> 'published' THEN RAISE EXCEPTION 'Seule une annonce publiée peut être mise en avant'; END IF;
  IF p_weeks IS NULL OR p_weeks NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'De 1 à 8 semaines'; END IF;
  v_price := public.re_num('re_boost_price_week', 2000) * p_weeks;
  PERFORM public._re_debit(auth.uid(), v_price, 'boost', 'Mise en avant ' || l.ref || ' · ' || p_weeks || ' semaine(s)', l.id);
  UPDATE re_listings SET boosted_until = GREATEST(COALESCE(boosted_until, now()), now()) + make_interval(weeks => p_weeks) WHERE id = l.id;
  RETURN jsonb_build_object('success', true, 'paid', v_price);
END $function$;

-- 6. Documents -----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_submit_document(p_listing uuid, p_type text, p_path text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings;
BEGIN
  SELECT * INTO l FROM re_listings WHERE id = p_listing;
  IF NOT FOUND OR NOT public._re_can_manage(l, auth.uid()) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF p_path IS NULL OR p_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]+$') THEN RAISE EXCEPTION 'Envoyez le document depuis l''application'; END IF;
  IF (SELECT count(*) FROM re_documents WHERE listing_id = l.id) >= 10 THEN RAISE EXCEPTION '10 documents au maximum par annonce'; END IF;
  INSERT INTO re_documents (listing_id, owner_id, doc_type, file_path) VALUES (l.id, auth.uid(), p_type, p_path);
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_admin_review_document(p_doc uuid, p_status text, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_documents; l re_listings;
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE re_documents SET status = p_status, review_note = left(p_note, 300), reviewed_at = now() WHERE id = p_doc RETURNING * INTO d;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document introuvable'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = d.listing_id;
  UPDATE re_listings SET docs_verified = EXISTS (SELECT 1 FROM re_documents x WHERE x.listing_id = l.id AND x.status = 'approved'
    AND x.doc_type IN ('titre_foncier','permis_habiter','logement','convention','attestation_vente','bail','mandat')) WHERE id = l.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.owner_id, 'system',
    CASE WHEN p_status = 'approved' THEN 'Document vérifié ✅' ELSE 'Document refusé' END,
    l.ref || ' · ' || d.doc_type || COALESCE(' : ' || left(p_note, 160), ''), jsonb_build_object('link', '/immobilier/gestion'));
  RETURN jsonb_build_object('success', true);
END $function$;

-- 7. Search, public page, favourites, alerts, contact, report ---------------------------------------------
CREATE OR REPLACE FUNCTION public.re_search(p jsonb DEFAULT '{}')
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE q text := NULLIF(btrim(COALESCE(p->>'q', '')), ''); v_limit int := LEAST(GREATEST(COALESCE((p->>'limit')::int, 24), 1), 60);
  v_offset int := LEAST(GREATEST(COALESCE((p->>'offset')::int, 0), 0), 2000); v_types text[]; v_amen text[]; pat text;
  v_lat double precision := NULLIF(p->>'lat', '')::double precision; v_lng double precision := NULLIF(p->>'lng', '')::double precision;
  v_km double precision := LEAST(COALESCE(NULLIF(p->>'radius_km', '')::double precision, 10), 100); v_sort text := COALESCE(p->>'sort', 'recent');
BEGIN
  SELECT array_agg(x) INTO v_types FROM jsonb_array_elements_text(COALESCE(p->'types', '[]')) x;
  SELECT array_agg(x) INTO v_amen FROM jsonb_array_elements_text(COALESCE(p->'amenities', '[]')) x;
  pat := CASE WHEN q IS NULL THEN NULL ELSE '%' || public.f_unaccent(lower(replace(replace(left(q, 80), '%', ''), '_', ''))) || '%' END;
  RETURN (WITH hits AS (
    SELECT l.* FROM re_listings l
    WHERE l.status = 'published' AND l.expires_at > now()
      AND (p->>'transaction' IS NULL OR l.transaction = p->>'transaction')
      AND (v_types IS NULL OR l.property_type = ANY (v_types))
      AND (NULLIF(p->>'city', '') IS NULL OR public.f_unaccent(lower(l.city)) = public.f_unaccent(lower(btrim(p->>'city'))))
      AND (pat IS NULL OR public.f_unaccent(lower(l.title || ' ' || l.district || ' ' || l.city || ' ' || COALESCE(l.landmark, ''))) LIKE pat)
      AND (NULLIF(p->>'min_price', '') IS NULL OR l.price >= (p->>'min_price')::numeric)
      AND (NULLIF(p->>'max_price', '') IS NULL OR l.price <= (p->>'max_price')::numeric)
      AND (NULLIF(p->>'min_bedrooms', '') IS NULL OR COALESCE(l.bedrooms, 0) >= (p->>'min_bedrooms')::int)
      AND (NULLIF(p->>'min_surface', '') IS NULL OR COALESCE(l.surface_m2, l.land_m2, 0) >= (p->>'min_surface')::numeric)
      AND (NULLIF(p->>'furnished', '') IS NULL OR l.furnished = p->>'furnished')
      AND (v_amen IS NULL OR l.amenities @> v_amen)
      AND (NOT COALESCE((p->>'verified_only')::boolean, false) OR l.docs_verified)
      AND (NULLIF(p->>'agency', '') IS NULL OR l.agency_id = (SELECT a.id FROM re_agencies a WHERE a.slug = p->>'agency'))
      AND (v_lat IS NULL OR v_lng IS NULL OR (l.lat IS NOT NULL AND public.km_between(v_lat, v_lng, l.lat, l.lng) <= v_km)))
  SELECT jsonb_build_object('total', (SELECT count(*) FROM hits),
    'items', COALESCE((SELECT jsonb_agg(public._re_card(h) ORDER BY
        CASE WHEN v_sort = 'recent' THEN COALESCE(h.boosted_until > now(), false) END DESC NULLS LAST,
        CASE WHEN v_sort = 'price_asc' THEN h.price END ASC NULLS LAST,
        CASE WHEN v_sort = 'price_desc' THEN h.price END DESC NULLS LAST,
        CASE WHEN v_sort = 'surface' THEN COALESCE(h.surface_m2, h.land_m2) END DESC NULLS LAST,
        h.published_at DESC)
      FROM (SELECT * FROM hits ORDER BY
        CASE WHEN v_sort = 'recent' THEN COALESCE(boosted_until > now(), false) END DESC NULLS LAST,
        CASE WHEN v_sort = 'price_asc' THEN price END ASC NULLS LAST,
        CASE WHEN v_sort = 'price_desc' THEN price END DESC NULLS LAST,
        CASE WHEN v_sort = 'surface' THEN COALESCE(surface_m2, land_m2) END DESC NULLS LAST,
        published_at DESC LIMIT v_limit OFFSET v_offset) h), '[]'),
    'cities', COALESCE((SELECT jsonb_agg(c ORDER BY n DESC) FROM (SELECT city AS c, count(*) n FROM re_listings WHERE status = 'published' GROUP BY 1 ORDER BY 2 DESC LIMIT 12) z), '[]')));
END $function$;

CREATE OR REPLACE FUNCTION public.re_listing_public(p_ref text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; me uuid := auth.uid(); v_manage boolean; v_median numeric;
BEGIN
  SELECT * INTO l FROM re_listings WHERE ref = upper(btrim(COALESCE(p_ref, '')));
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  v_manage := public._re_can_manage(l, me) OR public.is_staff('moderator');
  IF l.status NOT IN ('published','rented','sold') AND NOT v_manage THEN RETURN jsonb_build_object('found', false); END IF;
  IF NOT v_manage AND l.status = 'published' AND public.hit_rate_limit('re_view:' || l.id || ':' || COALESCE(me::text, 'anon'), 1, 3600) THEN
    UPDATE re_listings SET views = views + 1 WHERE id = l.id;
  END IF;
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x.price) INTO v_median FROM re_listings x
  WHERE x.status IN ('published','rented','sold') AND x.transaction = l.transaction AND x.property_type = l.property_type AND x.city = l.city AND x.price_period = l.price_period
  HAVING count(*) >= 3;
  RETURN public._re_card(l) || jsonb_build_object('found', true, 'description', l.description, 'landmark', l.landmark, 'photos', l.photos,
    'video_url', l.video_url, 'floor_plan_url', l.floor_plan_url, 'charges_monthly', l.charges_monthly, 'deposit_months', l.deposit_months,
    'advance_months', l.advance_months, 'agency_fee', l.agency_fee, 'floor', l.floor, 'total_floors', l.total_floors, 'year_built', l.year_built,
    'condition', l.condition, 'amenities', l.amenities, 'title_document', l.title_document, 'available_from', l.available_from,
    'min_stay_nights', l.min_stay_nights, 'max_guests', l.max_guests, 'views', l.views, 'expires_at', l.expires_at,
    'entry_total', CASE WHEN l.transaction = 'rent' THEN l.price * (l.deposit_months + l.advance_months) + l.agency_fee END,
    'price_m2', CASE WHEN COALESCE(l.surface_m2, l.land_m2) > 0 THEN round(l.price / COALESCE(l.surface_m2, l.land_m2)) END,
    'market_median', round(v_median),
    'host', jsonb_build_object('first_name', public.first_name_of(COALESCE(l.agent_id, l.owner_id)),
      'kind', CASE WHEN l.agency_id IS NOT NULL THEN 'agency' ELSE 'owner' END,
      'since', (SELECT created_at FROM profiles WHERE user_id = l.owner_id),
      'listings', (SELECT count(*) FROM re_listings x WHERE x.owner_id = l.owner_id AND x.status = 'published'),
      'deals', (SELECT count(*) FROM re_deals d WHERE d.host_id = public._re_payee(l) AND d.status IN ('active','completed'))),
    'documents', (SELECT COALESCE(jsonb_agg(DISTINCT d.doc_type), '[]') FROM re_documents d WHERE d.listing_id = l.id AND d.status = 'approved'),
    'can_manage', v_manage,
    'is_favorite', COALESCE(me IS NOT NULL AND EXISTS (SELECT 1 FROM re_favorites f WHERE f.user_id = me AND f.listing_id = l.id), false),
    'favorites', (SELECT count(*) FROM re_favorites f WHERE f.listing_id = l.id),
    'my_visit', (SELECT jsonb_build_object('id', v.id, 'at', v.at, 'status', v.status, 'proposed_at', v.proposed_at) FROM re_visits v
      WHERE v.listing_id = l.id AND v.visitor_id = me AND v.status IN ('requested','confirmed') ORDER BY v.created_at DESC LIMIT 1),
    'my_application', (SELECT jsonb_build_object('id', a.id, 'status', a.status, 'kind', a.kind) FROM re_applications a
      WHERE a.listing_id = l.id AND a.applicant_id = me ORDER BY a.created_at DESC LIMIT 1),
    'my_deal', (SELECT jsonb_build_object('id', d.id, 'ref', d.ref, 'status', d.status) FROM re_deals d WHERE d.listing_id = l.id AND d.tenant_id = me
      AND d.status NOT IN ('cancelled') ORDER BY d.created_at DESC LIMIT 1),
    'booked', CASE WHEN l.transaction = 'short_stay' THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('start', d.start_date, 'end', d.end_date)), '[]') FROM re_deals d
      WHERE d.listing_id = l.id AND d.kind = 'stay' AND d.status IN ('awaiting_payment','paid','active') AND d.end_date >= current_date) END,
    'similar', (SELECT COALESCE(jsonb_agg(public._re_card(x)), '[]') FROM (SELECT * FROM re_listings x WHERE x.id <> l.id AND x.status = 'published'
      AND x.transaction = l.transaction AND x.city = l.city AND x.property_type = l.property_type ORDER BY abs(x.price - l.price) LIMIT 4) x));
END $function$;

CREATE OR REPLACE FUNCTION public.re_toggle_favorite(p_listing uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM re_listings WHERE id = p_listing AND status IN ('published','rented','sold')) THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  DELETE FROM re_favorites WHERE user_id = auth.uid() AND listing_id = p_listing;
  IF FOUND THEN RETURN jsonb_build_object('favorite', false); END IF;
  IF (SELECT count(*) FROM re_favorites WHERE user_id = auth.uid()) >= 300 THEN RAISE EXCEPTION '300 favoris au maximum'; END IF;
  INSERT INTO re_favorites (user_id, listing_id) VALUES (auth.uid(), p_listing);
  RETURN jsonb_build_object('favorite', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_save_alert(p_name text, p_criteria jsonb, p_id uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_c jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  -- only known criteria are kept
  SELECT COALESCE(jsonb_object_agg(k, v), '{}') INTO v_c FROM jsonb_each(COALESCE(p_criteria, '{}')) e(k, v)
  WHERE k IN ('transaction','types','city','q','min_price','max_price','min_bedrooms','min_surface','furnished','amenities','verified_only');
  IF p_id IS NULL THEN
    IF (SELECT count(*) FROM re_alerts WHERE user_id = auth.uid()) >= 20 THEN RAISE EXCEPTION '20 alertes au maximum'; END IF;
    INSERT INTO re_alerts (user_id, name, criteria) VALUES (auth.uid(), left(COALESCE(NULLIF(btrim(p_name), ''), 'Ma recherche'), 60), v_c) RETURNING id INTO v_id;
  ELSE
    UPDATE re_alerts SET name = left(COALESCE(NULLIF(btrim(p_name), ''), name), 60), criteria = v_c WHERE id = p_id AND user_id = auth.uid() RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;
  END IF;
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $function$;

CREATE OR REPLACE FUNCTION public.re_delete_alert(p_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM re_alerts WHERE id = p_id AND user_id = auth.uid();
  RETURN jsonb_build_object('success', FOUND);
END $function$;

-- Daily: tell each alert owner how many new listings match.
CREATE OR REPLACE FUNCTION public.re_notify_alerts()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_alerts; n int := 0; c int; v_pat text; v_types text[];
BEGIN
  FOR a IN SELECT * FROM re_alerts WHERE active AND last_checked_at < now() - interval '20 hours' ORDER BY last_checked_at LIMIT 5000 FOR UPDATE SKIP LOCKED LOOP
    SELECT array_agg(x) INTO v_types FROM jsonb_array_elements_text(COALESCE(a.criteria->'types', '[]')) x;
    v_pat := CASE WHEN NULLIF(a.criteria->>'q', '') IS NULL THEN NULL ELSE '%' || public.f_unaccent(lower(a.criteria->>'q')) || '%' END;
    SELECT count(*) INTO c FROM re_listings l WHERE l.status = 'published' AND l.published_at > a.last_checked_at AND l.owner_id <> a.user_id
      AND (a.criteria->>'transaction' IS NULL OR l.transaction = a.criteria->>'transaction')
      AND (v_types IS NULL OR l.property_type = ANY (v_types))
      AND (NULLIF(a.criteria->>'city', '') IS NULL OR public.f_unaccent(lower(l.city)) = public.f_unaccent(lower(a.criteria->>'city')))
      AND (v_pat IS NULL OR public.f_unaccent(lower(l.title || ' ' || l.district)) LIKE v_pat)
      AND (NULLIF(a.criteria->>'max_price', '') IS NULL OR l.price <= (a.criteria->>'max_price')::numeric)
      AND (NULLIF(a.criteria->>'min_price', '') IS NULL OR l.price >= (a.criteria->>'min_price')::numeric)
      AND (NULLIF(a.criteria->>'min_bedrooms', '') IS NULL OR COALESCE(l.bedrooms, 0) >= (a.criteria->>'min_bedrooms')::int);
    IF c > 0 THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.user_id, 'system', 'Nouvelles annonces immobilières 🏠',
        c || ' nouvelle(s) annonce(s) pour « ' || a.name || ' ».', jsonb_build_object('link', '/immobilier?alerte=' || a.id));
      n := n + 1;
    END IF;
    UPDATE re_alerts SET last_checked_at = now() WHERE id = a.id;
  END LOOP;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.re_contact(p_listing uuid, p_message text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; me uuid := auth.uid(); v_host uuid; v_conv uuid; v_body text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('re_contact:' || me, 30, 86400) THEN RAISE EXCEPTION 'Trop de messages aujourd''hui'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = p_listing AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  v_host := COALESCE(l.agent_id, l.owner_id);
  IF v_host = me OR public._re_can_manage(l, me) THEN RAISE EXCEPTION 'C''est votre annonce'; END IF;
  IF char_length(btrim(COALESCE(p_message, ''))) < 5 THEN RAISE EXCEPTION 'Écrivez votre message'; END IF;
  v_body := '🏠 ' || l.ref || ' · ' || left(l.title, 80) || E'\n' || left((public.mask_contacts(btrim(p_message))).masked, 1500);
  v_conv := public._conversation_between(me, v_host);
  INSERT INTO messages (conversation_id, sender_id, receiver_id, content, message_type) VALUES (v_conv, me, v_host, v_body, 'text');
  UPDATE conversations SET last_message_at = now() WHERE id = v_conv;
  UPDATE re_listings SET contacts = contacts + 1 WHERE id = l.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_host, 'message', 'Message sur votre annonce 🏠',
    l.ref || ' · ' || public.first_name_of(me) || ' vous a écrit.', jsonb_build_object('conversation_id', v_conv, 'link', '/messages'));
  RETURN jsonb_build_object('success', true, 'conversation_id', v_conv);
END $function$;

CREATE OR REPLACE FUNCTION public.re_report(p_listing uuid, p_reason text, p_details text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; v_n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('re_report:' || auth.uid(), 10, 86400) THEN RAISE EXCEPTION 'Trop de signalements aujourd''hui'; END IF;
  IF p_reason NOT IN ('arnaque','deja_loue','prix_faux','photos_fausses','doublon','contenu_interdit','demande_argent_hors_app','autre') THEN RAISE EXCEPTION 'Motif inconnu'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = p_listing;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF EXISTS (SELECT 1 FROM reports WHERE reporter_id = auth.uid() AND target_type = 'property' AND target_id = l.id) THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  INSERT INTO reports (reporter_id, target_type, target_id, reason, description, status) VALUES (auth.uid(), 'property', l.id, p_reason, left((public.mask_contacts(COALESCE(p_details, ''))).masked, 1000), 'pending');
  SELECT count(DISTINCT reporter_id) INTO v_n FROM reports WHERE target_type = 'property' AND target_id = l.id AND status = 'pending';
  -- three different people, or a request for money outside the app: the listing is paused until a moderator checks it
  IF (v_n >= 3 OR p_reason = 'demande_argent_hors_app') AND l.status = 'published' THEN
    UPDATE re_listings SET status = 'pending', review_note = 'Suspendue après signalements' WHERE id = l.id;
    INSERT INTO moderation_flags (target_type, target_id, source, severity, reasons) VALUES ('property', l.id, 'report', 'high', jsonb_build_array(jsonb_build_object('reason', p_reason, 'reports', v_n)));
  END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

-- 8. Visits --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_request_visit(p_listing uuid, p_at timestamptz, p_mode text DEFAULT 'in_person', p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; me uuid := auth.uid(); v_id uuid; v_host uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('re_visit:' || me, 15, 86400) THEN RAISE EXCEPTION 'Trop de demandes de visite aujourd''hui'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = p_listing AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF public._re_can_manage(l, me) THEN RAISE EXCEPTION 'C''est votre annonce'; END IF;
  IF p_mode NOT IN ('in_person','video') THEN RAISE EXCEPTION 'Visite sur place ou en vidéo'; END IF;
  IF p_at IS NULL OR p_at < now() + interval '2 hours' OR p_at > now() + interval '60 days' THEN RAISE EXCEPTION 'Choisissez un moment entre 2 heures et 60 jours'; END IF;
  IF EXISTS (SELECT 1 FROM re_visits WHERE listing_id = l.id AND visitor_id = me AND status IN ('requested','confirmed') AND at > now()) THEN
    RAISE EXCEPTION 'Vous avez déjà une visite prévue pour ce bien';
  END IF;
  v_host := COALESCE(l.agent_id, l.owner_id);
  INSERT INTO re_visits (listing_id, visitor_id, host_id, at, mode, note) VALUES (l.id, me, v_host, p_at, p_mode,
    left(NULLIF((public.mask_contacts(COALESCE(p_note, ''))).masked, ''), 500)) RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_host, 'booking', 'Demande de visite 🏠',
    l.ref || ' · ' || to_char(p_at AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI') || CASE WHEN p_mode = 'video' THEN ' (vidéo)' ELSE '' END || ' · ' || public.first_name_of(me),
    jsonb_build_object('visit_id', v_id, 'link', '/immobilier/gestion?onglet=visites'));
  RETURN jsonb_build_object('success', true, 'id', v_id);
END $function$;

CREATE OR REPLACE FUNCTION public.re_answer_visit(p_visit uuid, p_action text, p_at timestamptz DEFAULT NULL, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v re_visits; l re_listings; me uuid := auth.uid(); v_host boolean; v_other uuid; v_title text;
BEGIN
  SELECT * INTO v FROM re_visits WHERE id = p_visit FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visite introuvable'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = v.listing_id;
  v_host := v.host_id = me OR public._re_can_manage(l, me);
  IF NOT (v_host OR v.visitor_id = me) THEN RAISE EXCEPTION 'Visite introuvable'; END IF;
  v_other := CASE WHEN v_host THEN v.visitor_id ELSE v.host_id END;
  IF p_action = 'confirm' AND v_host AND v.status = 'requested' THEN
    UPDATE re_visits SET status = 'confirmed', host_note = left(p_note, 300), updated_at = now() WHERE id = v.id; v_title := 'Visite confirmée ✅';
  ELSIF p_action = 'accept_proposal' AND NOT v_host AND v.status = 'requested' AND v.proposed_at IS NOT NULL THEN
    UPDATE re_visits SET status = 'confirmed', at = v.proposed_at, proposed_at = NULL, updated_at = now() WHERE id = v.id; v_title := 'Nouvel horaire accepté ✅';
  ELSIF p_action = 'propose' AND v_host AND v.status = 'requested' THEN
    IF p_at IS NULL OR p_at < now() + interval '1 hour' OR p_at > now() + interval '60 days' THEN RAISE EXCEPTION 'Proposez un moment dans les 60 jours'; END IF;
    UPDATE re_visits SET proposed_at = p_at, host_note = left(p_note, 300), updated_at = now() WHERE id = v.id; v_title := 'Autre horaire proposé pour la visite';
  ELSIF p_action = 'decline' AND v_host AND v.status IN ('requested','confirmed') THEN
    UPDATE re_visits SET status = 'declined', host_note = left(p_note, 300), updated_at = now() WHERE id = v.id; v_title := 'Visite refusée';
  ELSIF p_action = 'cancel' AND v.status IN ('requested','confirmed') THEN
    UPDATE re_visits SET status = 'cancelled', updated_at = now() WHERE id = v.id; v_title := 'Visite annulée';
  ELSIF p_action IN ('done','no_show') AND v_host AND v.status = 'confirmed' AND v.at <= now() + interval '1 hour' THEN
    UPDATE re_visits SET status = p_action, updated_at = now() WHERE id = v.id; v_title := CASE WHEN p_action = 'done' THEN 'Visite effectuée' ELSE 'Visite manquée' END;
  ELSE
    RAISE EXCEPTION 'Action impossible pour cette visite';
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (v_other, 'booking', v_title,
    l.ref || ' · ' || to_char(COALESCE(CASE WHEN p_action = 'propose' THEN p_at END, (SELECT at FROM re_visits WHERE id = v.id)) AT TIME ZONE 'Africa/Lome', 'DD/MM à HH24:MI'),
    jsonb_build_object('visit_id', v.id, 'link', CASE WHEN v_host THEN '/immobilier/mon-espace' ELSE '/immobilier/gestion?onglet=visites' END));
  RETURN jsonb_build_object('success', true);
END $function$;

-- 9. Applications, offers and bookings -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_apply(p_listing uuid, p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; me uuid := auth.uid(); v_kind text; v_id uuid; v_start date := NULLIF(p->>'start_date', '')::date; v_end date := NULLIF(p->>'end_date', '')::date;
BEGIN
  IF me IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Créez un compte pour postuler'; END IF;
  IF NOT public.hit_rate_limit('re_apply:' || me, 20, 86400) THEN RAISE EXCEPTION 'Trop de demandes aujourd''hui'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = p_listing AND status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  IF public._re_can_manage(l, me) THEN RAISE EXCEPTION 'C''est votre annonce'; END IF;
  v_kind := CASE l.transaction WHEN 'rent' THEN 'rent' WHEN 'sale' THEN 'buy' ELSE 'stay' END;
  IF v_kind = 'stay' THEN
    IF v_start IS NULL OR v_end IS NULL OR v_end <= v_start OR v_start < current_date THEN RAISE EXCEPTION 'Choisissez vos dates d''arrivée et de départ'; END IF;
    IF v_end - v_start < COALESCE(l.min_stay_nights, 1) THEN RAISE EXCEPTION 'Séjour minimum : % nuit(s)', l.min_stay_nights; END IF;
    IF v_end - v_start > 90 THEN RAISE EXCEPTION '90 nuits au maximum : pour plus, cherchez une location au mois'; END IF;
    IF COALESCE(NULLIF(p->>'occupants', '')::int, 1) > COALESCE(l.max_guests, 50) THEN RAISE EXCEPTION '% voyageurs au maximum', l.max_guests; END IF;
    IF EXISTS (SELECT 1 FROM re_deals d WHERE d.listing_id = l.id AND d.kind = 'stay' AND d.status IN ('awaiting_payment','paid','active')
      AND daterange(d.start_date, d.end_date) && daterange(v_start, v_end)) THEN RAISE EXCEPTION 'Ces dates sont déjà réservées'; END IF;
  ELSIF v_kind = 'rent' AND v_start IS NOT NULL AND v_start < current_date THEN RAISE EXCEPTION 'Date d''entrée dans le passé';
  END IF;
  IF v_kind = 'buy' AND COALESCE(NULLIF(p->>'offer_amount', '')::numeric, 0) <= 0 THEN RAISE EXCEPTION 'Indiquez le prix que vous proposez'; END IF;
  INSERT INTO re_applications (listing_id, applicant_id, host_id, kind, message, offer_amount, start_date, end_date, occupants, profession)
  VALUES (l.id, me, COALESCE(l.agent_id, l.owner_id), v_kind, left(NULLIF((public.mask_contacts(COALESCE(p->>'message', ''))).masked, ''), 1500),
    NULLIF(p->>'offer_amount', '')::numeric, v_start, v_end, NULLIF(p->>'occupants', '')::smallint, left(NULLIF(btrim(p->>'profession'), ''), 80))
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (COALESCE(l.agent_id, l.owner_id), 'booking',
    CASE v_kind WHEN 'rent' THEN 'Nouvelle candidature locataire' WHEN 'buy' THEN 'Nouvelle offre d''achat' ELSE 'Nouvelle demande de séjour' END,
    l.ref || ' · ' || public.first_name_of(me) || COALESCE(' · ' || to_char(v_start, 'DD/MM') || COALESCE(' → ' || to_char(v_end, 'DD/MM'), ''), ''),
    jsonb_build_object('application_id', v_id, 'link', '/immobilier/gestion?onglet=candidatures'));
  RETURN jsonb_build_object('success', true, 'id', v_id);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Vous avez déjà une demande en cours pour ce bien';
END $function$;

CREATE OR REPLACE FUNCTION public.re_withdraw_application(p_app uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE re_applications SET status = 'withdrawn', decided_at = now() WHERE id = p_app AND applicant_id = auth.uid() AND status = 'submitted';
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  RETURN jsonb_build_object('success', true);
END $function$;

-- Accepting creates the contract with the amounts of the listing; the tenant / buyer then pays in the app.
CREATE OR REPLACE FUNCTION public.re_answer_application(p_app uuid, p_accept boolean, p_note text DEFAULT NULL, p_start date DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_applications; l re_listings; d re_deals; v_kind text; v_start date; v_nights int; v_rate numeric;
BEGIN
  SELECT * INTO a FROM re_applications WHERE id = p_app FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = a.listing_id FOR UPDATE;
  IF NOT public._re_can_manage(l, auth.uid()) OR a.status <> 'submitted' THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF NOT p_accept THEN
    UPDATE re_applications SET status = 'declined', host_note = left((public.mask_contacts(COALESCE(p_note, ''))).masked, 500), decided_at = now() WHERE id = a.id;
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.applicant_id, 'booking', 'Demande non retenue', l.ref || ' · ' || left(l.title, 80),
      jsonb_build_object('link', '/immobilier/mon-espace'));
    RETURN jsonb_build_object('success', true);
  END IF;
  IF l.status <> 'published' THEN RAISE EXCEPTION 'L''annonce n''est plus en ligne'; END IF;
  IF l.transaction <> 'short_stay' AND EXISTS (SELECT 1 FROM re_deals x WHERE x.listing_id = l.id AND x.status IN ('awaiting_payment','paid','active','ending','disputed')) THEN
    RAISE EXCEPTION 'Un contrat est déjà en cours sur ce bien';
  END IF;
  v_kind := CASE a.kind WHEN 'rent' THEN 'lease' WHEN 'buy' THEN 'sale' ELSE 'stay' END;
  v_start := COALESCE(p_start, a.start_date, GREATEST(COALESCE(l.available_from, current_date), current_date));
  IF v_kind = 'stay' THEN
    IF EXISTS (SELECT 1 FROM re_deals x WHERE x.listing_id = l.id AND x.kind = 'stay' AND x.status IN ('awaiting_payment','paid','active')
      AND daterange(x.start_date, x.end_date) && daterange(a.start_date, a.end_date)) THEN RAISE EXCEPTION 'Ces dates viennent d''être réservées'; END IF;
    v_nights := a.end_date - a.start_date;
    v_rate := CASE WHEN l.price_period = 'week' THEN l.price / 7 ELSE l.price END;
  END IF;
  INSERT INTO re_deals (listing_id, application_id, kind, tenant_id, host_id, agency_id, start_date, end_date, monthly_rent, deposit_amount, advance_months,
    advance_amount, fee_amount, stay_amount, sale_price, sale_deposit, commission_pct)
  VALUES (l.id, a.id, v_kind, a.applicant_id, public._re_payee(l), l.agency_id, v_start, CASE WHEN v_kind = 'stay' THEN a.end_date END,
    CASE WHEN v_kind = 'lease' THEN l.price ELSE 0 END,
    CASE WHEN v_kind = 'lease' THEN round(l.price * l.deposit_months) ELSE 0 END,
    CASE WHEN v_kind = 'lease' THEN l.advance_months ELSE 0 END,
    CASE WHEN v_kind = 'lease' THEN round(l.price * l.advance_months) ELSE 0 END,
    CASE WHEN v_kind IN ('lease','sale') THEN l.agency_fee ELSE 0 END,
    CASE WHEN v_kind = 'stay' THEN round(v_rate * v_nights) ELSE 0 END,
    CASE WHEN v_kind = 'sale' THEN COALESCE(a.offer_amount, l.price) ELSE 0 END,
    CASE WHEN v_kind = 'sale' THEN round(COALESCE(a.offer_amount, l.price) * 0.10) ELSE 0 END,
    CASE WHEN v_kind = 'sale' THEN public.re_num('re_sale_commission_pct', 1) ELSE public.re_num('re_commission_pct', 3) END)
  RETURNING * INTO d;
  UPDATE re_applications SET status = 'accepted', host_note = left((public.mask_contacts(COALESCE(p_note, ''))).masked, 500), decided_at = now() WHERE id = a.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.applicant_id, 'booking',
    CASE v_kind WHEN 'lease' THEN 'Candidature acceptée 🎉' WHEN 'sale' THEN 'Offre acceptée 🎉' ELSE 'Séjour accepté 🎉' END,
    l.ref || ' · payez dans l''app pour confirmer (contrat ' || d.ref || '). Ne payez jamais en espèces ni hors de MIYASHI.',
    jsonb_build_object('deal_id', d.id, 'link', '/immobilier/mon-espace?contrat=' || d.id));
  RETURN jsonb_build_object('success', true, 'deal_id', d.id, 'ref', d.ref);
END $function$;

-- 10. Contracts: payment in the app, keys, rent, end, disputes ------------------------------------------
CREATE OR REPLACE FUNCTION public.re_pay_deal(p_deal uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; l re_listings; v_total numeric; v_escrow numeric; v_deposit numeric;
BEGIN
  IF NOT public.hit_rate_limit('re_pay:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND tenant_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status <> 'awaiting_payment' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  SELECT * INTO l FROM re_listings WHERE id = d.listing_id;
  v_deposit := d.deposit_amount;
  v_escrow := CASE d.kind WHEN 'lease' THEN d.advance_amount + d.fee_amount WHEN 'stay' THEN d.stay_amount ELSE d.sale_deposit + d.fee_amount END;
  v_total := v_escrow + v_deposit;
  IF v_total <= 0 THEN RAISE EXCEPTION 'Rien à payer sur ce contrat'; END IF;
  PERFORM public._re_debit(auth.uid(), v_total, 'purchase', CASE d.kind WHEN 'lease' THEN 'Entrée dans les lieux ' WHEN 'stay' THEN 'Séjour ' ELSE 'Acompte d''achat ' END
    || d.ref || ' (séquestre MIYASHI)', d.id);
  UPDATE re_deals SET status = 'paid', paid_at = now(), escrow_held = v_escrow, deposit_held = v_deposit, updated_at = now() WHERE id = d.id;
  -- the property is booked: other open applications are told (rent / sale)
  IF d.kind IN ('lease','sale') THEN
    UPDATE re_applications SET status = 'expired', decided_at = now() WHERE listing_id = d.listing_id AND status = 'submitted';
    UPDATE re_listings SET status = 'paused', updated_at = now() WHERE id = d.listing_id AND status = 'published';
  END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.host_id, 'order', 'Paiement reçu en séquestre 💰',
    d.ref || ' · ' || round(v_total) || ' FCFA bloqués par MIYASHI. Ils vous sont versés à la remise des clés' || CASE WHEN d.kind = 'sale' THEN ' / à la signature chez le notaire' ELSE '' END || '.',
    jsonb_build_object('deal_id', d.id, 'link', '/immobilier/gestion?onglet=contrats'));
  RETURN jsonb_build_object('success', true, 'paid', v_total);
END $function$;

-- Keys handed over (lease / stay) or deed signed (sale, both sides confirm): escrow paid to the host.
CREATE OR REPLACE FUNCTION public._re_settle_entry(d public.re_deals)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_fee_to uuid;
BEGIN
  IF d.kind = 'lease' THEN
    PERFORM public._re_release(d.host_id, d.advance_amount, d.commission_pct, 'Avance de loyer ' || d.ref, d.id);
    v_fee_to := COALESCE((SELECT a.owner_id FROM re_agencies a WHERE a.id = d.agency_id), d.host_id);
    PERFORM public._re_release(v_fee_to, d.fee_amount, d.commission_pct, 'Frais d''agence ' || d.ref, d.id);
    UPDATE re_deals SET status = 'active', keys_at = now(), escrow_held = 0,
      next_rent_due = (d.start_date + make_interval(months => GREATEST(d.advance_months, 1)::int))::date, updated_at = now() WHERE id = d.id;
    UPDATE re_listings SET status = 'rented', updated_at = now() WHERE id = d.listing_id;
  ELSIF d.kind = 'stay' THEN
    PERFORM public._re_release(d.host_id, d.stay_amount, d.commission_pct, 'Séjour ' || d.ref, d.id);
    UPDATE re_deals SET status = 'active', keys_at = now(), escrow_held = 0, updated_at = now() WHERE id = d.id;
  ELSE
    PERFORM public._re_release(d.host_id, d.sale_deposit, d.commission_pct, 'Acompte de vente ' || d.ref, d.id);
    v_fee_to := COALESCE((SELECT a.owner_id FROM re_agencies a WHERE a.id = d.agency_id), d.host_id);
    PERFORM public._re_release(v_fee_to, d.fee_amount, d.commission_pct, 'Frais d''agence ' || d.ref, d.id);
    UPDATE re_deals SET status = 'completed', keys_at = now(), ended_at = now(), escrow_held = 0, updated_at = now() WHERE id = d.id;
    UPDATE re_listings SET status = 'sold', updated_at = now() WHERE id = d.listing_id;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.re_confirm_entry(p_deal uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; me uuid := auth.uid();
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR NOT (me = d.tenant_id OR me = d.host_id) THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status <> 'paid' THEN RAISE EXCEPTION 'Le contrat n''est pas payé ou déjà démarré'; END IF;
  IF d.kind = 'sale' THEN
    -- a sale is confirmed by both: buyer and seller declare the deed signed
    UPDATE re_deals SET tenant_done = tenant_done OR me = d.tenant_id, host_done = host_done OR me = d.host_id, updated_at = now() WHERE id = d.id RETURNING * INTO d;
    IF NOT (d.tenant_done AND d.host_done) THEN
      INSERT INTO notifications (user_id, type, title, message, data) VALUES (CASE WHEN me = d.tenant_id THEN d.host_id ELSE d.tenant_id END, 'order',
        'Vente : confirmation attendue', d.ref || ' · l''autre partie confirme la signature. Confirmez à votre tour dans l''app.', jsonb_build_object('deal_id', d.id));
      RETURN jsonb_build_object('success', true, 'waiting_other', true);
    END IF;
  ELSIF me <> d.tenant_id THEN
    RAISE EXCEPTION 'C''est le locataire qui confirme la remise des clés';
  END IF;
  PERFORM public._re_settle_entry(d);
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.host_id, 'order', 'Fonds versés ✅',
    d.ref || ' : le séquestre vous a été versé (commission MIYASHI déduite).', jsonb_build_object('deal_id', d.id, 'link', '/immobilier/gestion?onglet=contrats'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_cancel_deal(p_deal uuid, p_reason text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; me uuid := auth.uid();
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR NOT (me = d.tenant_id OR me = d.host_id) THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status NOT IN ('awaiting_payment','paid') THEN RAISE EXCEPTION 'Ce contrat ne peut plus être annulé : ouvrez un litige'; END IF;
  IF d.status = 'paid' AND me = d.tenant_id AND d.start_date <= current_date THEN RAISE EXCEPTION 'La date d''entrée est passée : ouvrez un litige si besoin'; END IF;
  IF d.escrow_held + d.deposit_held > 0 THEN
    PERFORM public._re_credit(d.tenant_id, d.escrow_held + d.deposit_held, 'refund', 'Remboursement ' || d.ref || ' (annulé)', d.id);
  END IF;
  UPDATE re_deals SET status = 'cancelled', escrow_held = 0, deposit_held = 0, resolution = left((public.mask_contacts(COALESCE(p_reason, ''))).masked, 300), ended_at = now(), updated_at = now() WHERE id = d.id;
  UPDATE re_listings SET status = 'published', updated_at = now() WHERE id = d.listing_id AND status = 'paused' AND expires_at > now();
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (CASE WHEN me = d.tenant_id THEN d.host_id ELSE d.tenant_id END, 'order', 'Contrat annulé',
    d.ref || CASE WHEN d.escrow_held + d.deposit_held > 0 THEN ' · le montant payé est remboursé dans le portefeuille' ELSE '' END, jsonb_build_object('deal_id', d.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_pay_rent(p_deal uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; v_comm numeric;
BEGIN
  IF NOT public.hit_rate_limit('re_rent:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND tenant_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR d.kind <> 'lease' THEN RAISE EXCEPTION 'Bail introuvable'; END IF;
  IF d.status NOT IN ('active','ending') THEN RAISE EXCEPTION 'Le bail n''est pas en cours'; END IF;
  IF d.next_rent_due > current_date + 31 THEN RAISE EXCEPTION 'Loyer déjà payé jusqu''au %', to_char(d.next_rent_due, 'DD/MM/YYYY'); END IF;
  IF d.notice_end_date IS NOT NULL AND d.next_rent_due >= d.notice_end_date THEN RAISE EXCEPTION 'Plus de loyer dû avant votre départ'; END IF;
  PERFORM public._re_debit(auth.uid(), d.monthly_rent, 'purchase', 'Loyer ' || to_char(d.next_rent_due, 'MM/YYYY') || ' · ' || d.ref, d.id);
  v_comm := public._re_release(d.host_id, d.monthly_rent, d.commission_pct, 'Loyer ' || to_char(d.next_rent_due, 'MM/YYYY') || ' · ' || d.ref, d.id);
  INSERT INTO re_rent_payments (deal_id, period, amount, commission, paid_by) VALUES (d.id, d.next_rent_due, d.monthly_rent, v_comm, auth.uid());
  UPDATE re_deals SET next_rent_due = (next_rent_due + interval '1 month')::date, updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.host_id, 'order', 'Loyer reçu 💰',
    d.ref || ' · ' || round(d.monthly_rent - v_comm) || ' FCFA versés dans votre portefeuille.', jsonb_build_object('deal_id', d.id, 'link', '/immobilier/gestion?onglet=contrats'));
  RETURN jsonb_build_object('success', true, 'period', d.next_rent_due, 'receipt', 'Quittance ' || to_char(d.next_rent_due, 'MM/YYYY'));
END $function$;

-- Tenant gives notice / host ends the lease, then the deposit is settled with the move-out report.
CREATE OR REPLACE FUNCTION public.re_give_notice(p_deal uuid, p_end date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; me uuid := auth.uid(); v_days int;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR NOT (me = d.tenant_id OR me = d.host_id) OR d.kind <> 'lease' THEN RAISE EXCEPTION 'Bail introuvable'; END IF;
  IF d.status <> 'active' THEN RAISE EXCEPTION 'Le bail n''est pas en cours'; END IF;
  v_days := CASE WHEN me = d.host_id THEN 90 ELSE 30 END;
  IF p_end IS NULL OR p_end < current_date + v_days THEN RAISE EXCEPTION 'Préavis minimum : % jours', v_days; END IF;
  UPDATE re_deals SET status = 'ending', notice_end_date = p_end, updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (CASE WHEN me = d.tenant_id THEN d.host_id ELSE d.tenant_id END, 'order', 'Préavis de fin de bail',
    d.ref || ' · fin prévue le ' || to_char(p_end, 'DD/MM/YYYY') || '.', jsonb_build_object('deal_id', d.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_propose_deposit_return(p_deal uuid, p_withheld numeric, p_reason text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND host_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR d.kind NOT IN ('lease','stay') THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status NOT IN ('ending','active') THEN RAISE EXCEPTION 'Contrat pas en fin de bail'; END IF;
  IF d.kind = 'lease' AND d.status = 'active' THEN RAISE EXCEPTION 'Donnez d''abord un préavis'; END IF;
  IF p_withheld IS NULL OR p_withheld < 0 OR p_withheld > d.deposit_held THEN RAISE EXCEPTION 'Retenue entre 0 et % FCFA', round(d.deposit_held); END IF;
  IF p_withheld > 0 AND char_length(btrim(COALESCE(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'Expliquez la retenue (dégâts, loyers impayés…)'; END IF;
  IF p_withheld > 0 AND NOT EXISTS (SELECT 1 FROM re_inspections i WHERE i.deal_id = d.id AND i.phase = 'move_out') THEN
    RAISE EXCEPTION 'Faites l''état des lieux de sortie avant toute retenue';
  END IF;
  UPDATE re_deals SET deposit_withheld = p_withheld, withheld_reason = left((public.mask_contacts(COALESCE(p_reason, ''))).masked, 500), status = 'ending', updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.tenant_id, 'order', 'Restitution de la caution',
    d.ref || ' · proposition : ' || round(d.deposit_held - p_withheld) || ' FCFA rendus' || CASE WHEN p_withheld > 0 THEN ', ' || round(p_withheld) || ' FCFA retenus' ELSE '' END || '. Acceptez ou contestez dans l''app.',
    jsonb_build_object('deal_id', d.id, 'link', '/immobilier/mon-espace?contrat=' || d.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_answer_deposit_return(p_deal uuid, p_accept boolean, p_reason text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND tenant_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR d.status <> 'ending' OR d.deposit_withheld IS NULL THEN RAISE EXCEPTION 'Aucune proposition à valider'; END IF;
  IF NOT p_accept THEN
    IF char_length(btrim(COALESCE(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'Expliquez pourquoi vous contestez'; END IF;
    UPDATE re_deals SET status = 'disputed', dispute_reason = left((public.mask_contacts(p_reason)).masked, 800), updated_at = now() WHERE id = d.id;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'system', 'Litige immobilier', d.ref || ' · caution contestée', jsonb_build_object('link', '/admin?tab=immobilier') FROM user_roles ur WHERE ur.role IN ('admin','support');
    RETURN jsonb_build_object('success', true, 'disputed', true);
  END IF;
  PERFORM public._re_credit(d.tenant_id, d.deposit_held - d.deposit_withheld, 'refund', 'Caution rendue ' || d.ref, d.id);
  PERFORM public._re_credit(d.host_id, d.deposit_withheld, 'escrow_release', 'Retenue sur caution ' || d.ref, d.id, true);
  UPDATE re_deals SET status = 'completed', deposit_held = 0, ended_at = now(), updated_at = now() WHERE id = d.id;
  IF d.kind = 'lease' THEN UPDATE re_listings SET status = 'paused', updated_at = now() WHERE id = d.listing_id AND status = 'rented'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.host_id, 'order', 'Bail clôturé', d.ref || ' · caution réglée. Remettez l''annonce en ligne si le bien est libre.',
    jsonb_build_object('deal_id', d.id, 'link', '/immobilier/gestion?onglet=contrats'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_open_dispute(p_deal uuid, p_reason text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; me uuid := auth.uid();
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR NOT (me = d.tenant_id OR me = d.host_id) THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.status NOT IN ('paid','active','ending') THEN RAISE EXCEPTION 'Litige impossible à cette étape'; END IF;
  IF d.escrow_held + d.deposit_held <= 0 THEN RAISE EXCEPTION 'Aucun montant bloqué : contactez le support'; END IF;
  IF char_length(btrim(COALESCE(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'Décrivez le problème'; END IF;
  UPDATE re_deals SET status = 'disputed', dispute_reason = left((public.mask_contacts(p_reason)).masked, 800), updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'system', 'Litige immobilier', d.ref, jsonb_build_object('link', '/admin?tab=immobilier') FROM user_roles ur WHERE ur.role IN ('admin','support');
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_admin_resolve_deal(p_deal uuid, p_to_tenant numeric, p_to_host numeric, p_note text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; v_held numeric;
BEGIN
  IF NOT public.is_staff('support') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND OR d.status <> 'disputed' THEN RAISE EXCEPTION 'Litige introuvable'; END IF;
  v_held := d.escrow_held + d.deposit_held;
  IF p_to_tenant < 0 OR p_to_host < 0 OR p_to_tenant + p_to_host <> v_held THEN RAISE EXCEPTION 'La répartition doit faire exactement % FCFA', round(v_held); END IF;
  IF char_length(btrim(COALESCE(p_note, ''))) < 5 THEN RAISE EXCEPTION 'Motivez la décision'; END IF;
  PERFORM public._re_credit(d.tenant_id, p_to_tenant, 'refund', 'Décision MIYASHI ' || d.ref, d.id);
  PERFORM public._re_release(d.host_id, p_to_host, CASE WHEN d.escrow_held > 0 THEN d.commission_pct ELSE 0 END, 'Décision MIYASHI ' || d.ref, d.id);
  UPDATE re_deals SET status = 'completed', escrow_held = 0, deposit_held = 0, resolution = left(p_note, 800), ended_at = now(), updated_at = now() WHERE id = d.id;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES
    (d.tenant_id, 'order', 'Litige tranché', d.ref || ' · ' || round(p_to_tenant) || ' FCFA pour vous. ' || left(p_note, 200), jsonb_build_object('deal_id', d.id)),
    (d.host_id, 'order', 'Litige tranché', d.ref || ' · ' || round(p_to_host) || ' FCFA pour vous. ' || left(p_note, 200), jsonb_build_object('deal_id', d.id));
  RETURN jsonb_build_object('success', true);
END $function$;

-- 11. Check-in / check-out reports --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_save_inspection(p_deal uuid, p_phase text, p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; l re_listings; v_photos text[]; u text;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = d.listing_id;
  IF NOT (auth.uid() = d.host_id OR public._re_can_manage(l, auth.uid())) THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF d.kind = 'sale' THEN RAISE EXCEPTION 'Pas d''état des lieux pour une vente'; END IF;
  IF p_phase NOT IN ('move_in','move_out') THEN RAISE EXCEPTION 'Étape inconnue'; END IF;
  IF p_phase = 'move_in' AND d.status NOT IN ('paid','active') THEN RAISE EXCEPTION 'L''état des lieux d''entrée se fait après le paiement'; END IF;
  IF p_phase = 'move_out' AND d.status NOT IN ('active','ending') THEN RAISE EXCEPTION 'L''état des lieux de sortie se fait en fin de contrat'; END IF;
  IF EXISTS (SELECT 1 FROM re_inspections WHERE deal_id = d.id AND phase = p_phase AND tenant_ok IS NOT NULL) THEN RAISE EXCEPTION 'Déjà signé par le locataire'; END IF;
  SELECT array_agg(x) INTO v_photos FROM jsonb_array_elements_text(COALESCE(p->'photos', '[]')) x;
  IF COALESCE(array_length(v_photos, 1), 0) > 30 THEN RAISE EXCEPTION '30 photos au maximum'; END IF;
  FOREACH u IN ARRAY COALESCE(v_photos, '{}') LOOP IF NOT public._own_upload(u) THEN RAISE EXCEPTION 'Envoyez les photos depuis l''application'; END IF; END LOOP;
  IF jsonb_typeof(COALESCE(p->'rooms', '[]')) <> 'array' OR jsonb_array_length(COALESCE(p->'rooms', '[]')) > 30 THEN RAISE EXCEPTION '30 pièces au maximum'; END IF;
  INSERT INTO re_inspections (deal_id, phase, made_by, rooms, meters, keys_count, photos, remarks)
  VALUES (d.id, p_phase, auth.uid(), COALESCE(p->'rooms', '[]'), COALESCE(p->'meters', '{}'), NULLIF(p->>'keys_count', '')::smallint, COALESCE(v_photos, '{}'),
    left(NULLIF((public.mask_contacts(COALESCE(p->>'remarks', ''))).masked, ''), 2000))
  ON CONFLICT (deal_id, phase) DO UPDATE SET made_by = EXCLUDED.made_by, rooms = EXCLUDED.rooms, meters = EXCLUDED.meters, keys_count = EXCLUDED.keys_count,
    photos = EXCLUDED.photos, remarks = EXCLUDED.remarks, updated_at = now();
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.tenant_id, 'order', 'État des lieux à signer',
    d.ref || ' · ' || CASE WHEN p_phase = 'move_in' THEN 'entrée' ELSE 'sortie' END || ' : vérifiez et signez dans l''app.', jsonb_build_object('deal_id', d.id, 'link', '/immobilier/mon-espace?contrat=' || d.id));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_sign_inspection(p_deal uuid, p_phase text, p_ok boolean, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals;
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal AND tenant_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  IF p_ok IS NULL THEN RAISE EXCEPTION 'Répondez oui ou non'; END IF;
  IF NOT p_ok AND char_length(btrim(COALESCE(p_note, ''))) < 5 THEN RAISE EXCEPTION 'Expliquez ce qui ne correspond pas'; END IF;
  UPDATE re_inspections SET tenant_ok = p_ok, tenant_note = left(NULLIF((public.mask_contacts(COALESCE(p_note, ''))).masked, ''), 800), tenant_at = now(), updated_at = now()
  WHERE deal_id = d.id AND phase = p_phase AND tenant_ok IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun état des lieux à signer'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.host_id, 'order', CASE WHEN p_ok THEN 'État des lieux signé ✅' ELSE 'État des lieux contesté' END,
    d.ref || CASE WHEN p_ok THEN '' ELSE ' · ' || left(p_note, 160) END, jsonb_build_object('deal_id', d.id, 'link', '/immobilier/gestion?onglet=contrats'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_deal_detail(p_deal uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; l re_listings; me uuid := auth.uid();
BEGIN
  SELECT * INTO d FROM re_deals WHERE id = p_deal;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  SELECT * INTO l FROM re_listings WHERE id = d.listing_id;
  IF NOT (me IN (d.tenant_id, d.host_id) OR public._re_can_manage(l, me) OR public.is_staff('support')) THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  RETURN to_jsonb(d) || jsonb_build_object('role', CASE WHEN me = d.tenant_id THEN 'tenant' WHEN me = d.host_id OR public._re_can_manage(l, me) THEN 'host' ELSE 'staff' END,
    'listing', public._re_card(l) || jsonb_build_object('landmark', l.landmark),
    'tenant_name', public.first_name_of(d.tenant_id), 'host_name', public.first_name_of(d.host_id),
    'to_pay', CASE d.kind WHEN 'lease' THEN d.advance_amount + d.fee_amount + d.deposit_amount WHEN 'stay' THEN d.stay_amount ELSE d.sale_deposit + d.fee_amount END,
    'rents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('period', r.period, 'amount', r.amount, 'paid_at', r.paid_at) ORDER BY r.period DESC), '[]') FROM re_rent_payments r WHERE r.deal_id = d.id),
    'inspections', (SELECT COALESCE(jsonb_agg(to_jsonb(i) - 'made_by' - 'deal_id' ORDER BY i.phase), '[]') FROM re_inspections i WHERE i.deal_id = d.id));
END $function$;

-- Cron: rent reminders, automatic release of escrow after entry, expiry of old listings and stays.
CREATE OR REPLACE FUNCTION public.re_daily()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d re_deals; n_rem int := 0; n_rel int := 0; n_exp int; n_stay int;
BEGIN
  FOR d IN SELECT * FROM re_deals WHERE status IN ('active','ending') AND kind = 'lease' AND next_rent_due <= current_date + 3
      AND reminded_for IS DISTINCT FROM next_rent_due AND (notice_end_date IS NULL OR next_rent_due < notice_end_date) LOOP
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (d.tenant_id, 'order',
      CASE WHEN d.next_rent_due < current_date THEN 'Loyer en retard ⚠️' ELSE 'Loyer bientôt dû' END,
      d.ref || ' · ' || round(d.monthly_rent) || ' FCFA pour ' || to_char(d.next_rent_due, 'MM/YYYY') || ' : payez dans l''app (jamais en espèces).',
      jsonb_build_object('deal_id', d.id, 'link', '/immobilier/mon-espace?contrat=' || d.id));
    UPDATE re_deals SET reminded_for = d.next_rent_due WHERE id = d.id;
    n_rem := n_rem + 1;
  END LOOP;
  -- the tenant moved in and said nothing: the escrow is paid to the host after a few days (lease and stay only)
  FOR d IN SELECT * FROM re_deals WHERE status = 'paid' AND kind IN ('lease','stay')
      AND start_date + public.re_num('re_auto_release_days', 3)::int <= current_date FOR UPDATE SKIP LOCKED LOOP
    PERFORM public._re_settle_entry(d);
    n_rel := n_rel + 1;
  END LOOP;
  UPDATE re_deals SET status = 'completed', ended_at = now(), updated_at = now()
  WHERE kind = 'stay' AND status = 'active' AND end_date < current_date AND deposit_held = 0;
  GET DIAGNOSTICS n_stay = ROW_COUNT;
  UPDATE re_deals SET status = 'cancelled', updated_at = now() WHERE status = 'awaiting_payment' AND created_at < now() - interval '7 days';
  WITH x AS (UPDATE re_listings SET status = 'expired' WHERE status = 'published' AND expires_at < now() RETURNING owner_id, ref, title)
  INSERT INTO notifications (user_id, type, title, message, data) SELECT owner_id, 'system', 'Annonce expirée', ref || ' · ' || left(title, 60) || ' : renouvelez-la en un clic.',
    jsonb_build_object('link', '/immobilier/gestion') FROM x;
  GET DIAGNOSTICS n_exp = ROW_COUNT;
  RETURN jsonb_build_object('reminders', n_rem, 'released', n_rel, 'expired', n_exp, 'stays_closed', n_stay);
END $function$;

-- 12. Agencies -----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_save_agency(p jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_agencies; v_name text := btrim(COALESCE(p->>'name', '')); v_desc text; v_hits int; v_slug text; v_services text[];
BEGIN
  IF auth.uid() IS NULL OR public.is_guest() THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('re_agency:' || auth.uid(), 30, 3600) THEN RAISE EXCEPTION 'Trop de modifications'; END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Nom : 2 à 80 caractères'; END IF;
  IF char_length(btrim(COALESCE(p->>'city', ''))) < 2 THEN RAISE EXCEPTION 'Indiquez la ville'; END IF;
  IF NOT (public._own_upload(p->>'logo_url') AND public._own_upload(p->>'cover_url')) THEN RAISE EXCEPTION 'Envoyez les images depuis l''application'; END IF;
  IF EXISTS (SELECT 1 FROM re_agency_members WHERE user_id = auth.uid() AND status = 'active') THEN RAISE EXCEPTION 'Vous êtes agent d''une autre agence : quittez-la d''abord'; END IF;
  SELECT masked, hits INTO v_desc, v_hits FROM public.mask_contacts(left(btrim(COALESCE(p->>'description', '')), 2000));
  SELECT array_agg(DISTINCT x) INTO v_services FROM jsonb_array_elements_text(COALESCE(p->'services', '[]')) x
    WHERE x IN ('location','vente','gestion_locative','syndic','terrains','construction','estimation','courte_duree','bureaux');
  SELECT * INTO a FROM re_agencies WHERE owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    v_slug := trim(both '-' from regexp_replace(lower(translate(v_name, 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC')), '[^a-z0-9]+', '-', 'g'));
    IF v_slug = '' OR EXISTS (SELECT 1 FROM re_agencies WHERE slug = v_slug) THEN v_slug := left(v_slug || '-' || substr(md5(random()::text), 1, 5), 70); END IF;
    INSERT INTO re_agencies (owner_id, name, slug, logo_url, cover_url, city, country, address, description, opening_hours, license_number, services)
    VALUES (auth.uid(), v_name, v_slug, NULLIF(p->>'logo_url', ''), NULLIF(p->>'cover_url', ''), btrim(p->>'city'), COALESCE(NULLIF(p->>'country', ''), 'TG'),
      left(NULLIF(btrim(p->>'address'), ''), 200), NULLIF(v_desc, ''), left(NULLIF(btrim(p->>'opening_hours'), ''), 120), left(NULLIF(btrim(p->>'license_number'), ''), 60), COALESCE(v_services, '{}'))
    RETURNING * INTO a;
    INSERT INTO notifications (user_id, type, title, message, data) SELECT ur.user_id, 'system', 'Nouvelle agence immobilière', v_name || ' attend sa vérification.',
      jsonb_build_object('link', '/admin?tab=immobilier') FROM user_roles ur WHERE ur.role IN ('admin','moderator');
  ELSE
    UPDATE re_agencies SET name = v_name, logo_url = NULLIF(p->>'logo_url', ''), cover_url = NULLIF(p->>'cover_url', ''), city = btrim(p->>'city'),
      country = COALESCE(NULLIF(p->>'country', ''), country), address = left(NULLIF(btrim(p->>'address'), ''), 200), description = NULLIF(v_desc, ''),
      opening_hours = left(NULLIF(btrim(p->>'opening_hours'), ''), 120), license_number = left(NULLIF(btrim(p->>'license_number'), ''), 60), services = COALESCE(v_services, '{}'),
      status = CASE WHEN a.status = 'approved' AND (a.name IS DISTINCT FROM v_name OR a.license_number IS DISTINCT FROM left(NULLIF(btrim(p->>'license_number'), ''), 60)) THEN 'pending' ELSE a.status END,
      updated_at = now() WHERE id = a.id RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('success', true, 'id', a.id, 'slug', a.slug, 'status', a.status, 'masked', COALESCE(v_hits, 0) > 0);
END $function$;

CREATE OR REPLACE FUNCTION public.re_admin_review_agency(p_agency uuid, p_status text, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_agencies;
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_status NOT IN ('approved','rejected','suspended','pending') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE re_agencies SET status = p_status, review_note = left(p_note, 500), updated_at = now() WHERE id = p_agency RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agence introuvable'; END IF;
  IF p_status = 'suspended' THEN UPDATE re_listings SET status = 'paused' WHERE agency_id = a.id AND status = 'published'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.owner_id, 'system',
    CASE p_status WHEN 'approved' THEN 'Agence immobilière validée ✅' WHEN 'rejected' THEN 'Agence refusée' WHEN 'suspended' THEN 'Agence suspendue' ELSE 'Agence en vérification' END,
    a.name || COALESCE(' : ' || left(p_note, 200), ''), jsonb_build_object('link', '/immobilier/gestion?onglet=agence'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_agency_invite(p_role text DEFAULT 'agent')
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_agencies; v_code text;
BEGIN
  SELECT * INTO a FROM re_agencies WHERE owner_id = auth.uid();
  IF NOT FOUND OR a.status <> 'approved' THEN RAISE EXCEPTION 'Votre agence doit être validée avant d''inviter des agents'; END IF;
  IF p_role NOT IN ('agent','manager') THEN RAISE EXCEPTION 'Rôle inconnu'; END IF;
  IF NOT public.hit_rate_limit('re_invite:' || auth.uid(), 30, 86400) THEN RAISE EXCEPTION 'Trop d''invitations aujourd''hui'; END IF;
  v_code := upper(substr(translate(md5(random()::text || clock_timestamp()::text || auth.uid()::text), '01', ''), 1, 8));
  INSERT INTO re_agency_invites (code, agency_id, role) VALUES (v_code, a.id, p_role);
  RETURN jsonb_build_object('code', v_code, 'expires_at', now() + interval '7 days');
END $function$;

CREATE OR REPLACE FUNCTION public.re_join_agency(p_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE i re_agency_invites; a re_agencies;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('re_join:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop d''essais'; END IF;
  SELECT * INTO i FROM re_agency_invites WHERE code = upper(btrim(COALESCE(p_code, ''))) FOR UPDATE;
  IF NOT FOUND OR i.used_at IS NOT NULL OR i.expires_at < now() THEN RAISE EXCEPTION 'Code invalide ou expiré'; END IF;
  SELECT * INTO a FROM re_agencies WHERE id = i.agency_id;
  IF a.status <> 'approved' THEN RAISE EXCEPTION 'Cette agence n''est pas active'; END IF;
  IF a.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous dirigez déjà cette agence'; END IF;
  IF EXISTS (SELECT 1 FROM re_agencies WHERE owner_id = auth.uid()) THEN RAISE EXCEPTION 'Vous dirigez une autre agence'; END IF;
  IF EXISTS (SELECT 1 FROM re_agency_members WHERE user_id = auth.uid() AND status = 'active') THEN RAISE EXCEPTION 'Quittez d''abord votre agence actuelle'; END IF;
  INSERT INTO re_agency_members (agency_id, user_id, role, status) VALUES (a.id, auth.uid(), i.role, 'active')
  ON CONFLICT (agency_id, user_id) DO UPDATE SET status = 'active', role = EXCLUDED.role, joined_at = now();
  UPDATE re_agency_invites SET used_by = auth.uid(), used_at = now() WHERE code = i.code;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (a.owner_id, 'system', 'Nouvel agent 👋', public.first_name_of(auth.uid()) || ' a rejoint ' || a.name || '.',
    jsonb_build_object('link', '/immobilier/gestion?onglet=agence'));
  RETURN jsonb_build_object('success', true, 'agency', a.name, 'role', i.role);
END $function$;

CREATE OR REPLACE FUNCTION public.re_remove_member(p_user uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m re_agency_members; a re_agencies; v_self boolean := p_user IS NULL OR p_user = auth.uid();
BEGIN
  IF v_self THEN
    SELECT * INTO m FROM re_agency_members WHERE user_id = auth.uid() AND status = 'active' FOR UPDATE;
  ELSE
    SELECT * INTO a FROM re_agencies WHERE owner_id = auth.uid();
    SELECT * INTO m FROM re_agency_members WHERE agency_id = a.id AND user_id = p_user AND status = 'active' FOR UPDATE;
  END IF;
  IF m.user_id IS NULL THEN RAISE EXCEPTION 'Agent introuvable'; END IF;
  SELECT * INTO a FROM re_agencies WHERE id = m.agency_id;
  UPDATE re_agency_members SET status = 'removed' WHERE agency_id = m.agency_id AND user_id = m.user_id;
  -- his listings stay with the agency, handled by the agency owner
  UPDATE re_listings SET agent_id = a.owner_id WHERE agency_id = a.id AND agent_id = m.user_id;
  UPDATE re_visits SET host_id = a.owner_id WHERE host_id = m.user_id AND status IN ('requested','confirmed') AND listing_id IN (SELECT id FROM re_listings WHERE agency_id = a.id);
  UPDATE re_applications SET host_id = a.owner_id WHERE host_id = m.user_id AND status = 'submitted' AND listing_id IN (SELECT id FROM re_listings WHERE agency_id = a.id);
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_assign_agent(p_listing uuid, p_agent uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings; a re_agencies;
BEGIN
  SELECT * INTO l FROM re_listings WHERE id = p_listing FOR UPDATE;
  SELECT * INTO a FROM re_agencies WHERE id = l.agency_id;
  IF l.id IS NULL OR a.id IS NULL OR NOT (a.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM re_agency_members m WHERE m.agency_id = a.id AND m.user_id = auth.uid() AND m.role = 'manager' AND m.status = 'active')) THEN
    RAISE EXCEPTION 'Annonce introuvable';
  END IF;
  IF p_agent <> a.owner_id AND NOT EXISTS (SELECT 1 FROM re_agency_members m WHERE m.agency_id = a.id AND m.user_id = p_agent AND m.status = 'active') THEN
    RAISE EXCEPTION 'Cet agent ne fait pas partie de l''agence';
  END IF;
  UPDATE re_listings SET agent_id = p_agent, updated_at = now() WHERE id = l.id;
  UPDATE re_visits SET host_id = p_agent WHERE listing_id = l.id AND status IN ('requested','confirmed');
  UPDATE re_applications SET host_id = p_agent WHERE listing_id = l.id AND status = 'submitted';
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (p_agent, 'system', 'Annonce confiée', l.ref || ' · ' || left(l.title, 80), jsonb_build_object('link', '/immobilier/gestion'));
  RETURN jsonb_build_object('success', true);
END $function$;

CREATE OR REPLACE FUNCTION public.re_agency_public(p_slug text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a re_agencies;
BEGIN
  SELECT * INTO a FROM re_agencies WHERE slug = p_slug AND status = 'approved';
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  RETURN jsonb_build_object('found', true, 'name', a.name, 'slug', a.slug, 'logo_url', a.logo_url, 'cover_url', a.cover_url, 'city', a.city, 'country', a.country,
    'description', a.description, 'opening_hours', a.opening_hours, 'services', a.services, 'since', a.created_at,
    'agents', 1 + (SELECT count(*) FROM re_agency_members m WHERE m.agency_id = a.id AND m.status = 'active'),
    'deals', (SELECT count(*) FROM re_deals d WHERE d.agency_id = a.id AND d.status IN ('active','completed')),
    'listings', (SELECT COALESCE(jsonb_agg(public._re_card(l) ORDER BY l.published_at DESC), '[]') FROM re_listings l WHERE l.agency_id = a.id AND l.status = 'published'));
END $function$;

-- 13. Spaces -------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_seeker_space()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'favorites', (SELECT COALESCE(jsonb_agg(public._re_card(l) ORDER BY f.created_at DESC), '[]') FROM re_favorites f JOIN re_listings l ON l.id = f.listing_id WHERE f.user_id = me),
    'alerts', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'criteria', a.criteria, 'active', a.active) ORDER BY a.created_at DESC), '[]') FROM re_alerts a WHERE a.user_id = me),
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'at', v.at, 'mode', v.mode, 'status', v.status, 'proposed_at', v.proposed_at, 'host_note', v.host_note,
        'listing', public._re_card(l) || jsonb_build_object('landmark', CASE WHEN v.status = 'confirmed' THEN l.landmark END)) ORDER BY v.at DESC), '[]')
      FROM re_visits v JOIN re_listings l ON l.id = v.listing_id WHERE v.visitor_id = me AND (v.at > now() - interval '30 days')),
    'applications', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'status', a.status, 'created_at', a.created_at, 'offer_amount', a.offer_amount,
        'start_date', a.start_date, 'end_date', a.end_date, 'host_note', a.host_note, 'listing', public._re_card(l)) ORDER BY a.created_at DESC), '[]')
      FROM re_applications a JOIN re_listings l ON l.id = a.listing_id WHERE a.applicant_id = me AND a.created_at > now() - interval '120 days'),
    'deals', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'status', d.status, 'start_date', d.start_date, 'end_date', d.end_date,
        'monthly_rent', d.monthly_rent, 'next_rent_due', d.next_rent_due, 'deposit_held', d.deposit_held, 'escrow_held', d.escrow_held,
        'to_pay', CASE WHEN d.status = 'awaiting_payment' THEN CASE d.kind WHEN 'lease' THEN d.advance_amount + d.fee_amount + d.deposit_amount WHEN 'stay' THEN d.stay_amount ELSE d.sale_deposit + d.fee_amount END END,
        'to_sign', EXISTS (SELECT 1 FROM re_inspections i WHERE i.deal_id = d.id AND i.tenant_ok IS NULL),
        'deposit_proposal', CASE WHEN d.status = 'ending' AND d.deposit_withheld IS NOT NULL THEN jsonb_build_object('withheld', d.deposit_withheld, 'reason', d.withheld_reason) END,
        'listing', public._re_card(l)) ORDER BY d.created_at DESC), '[]')
      FROM re_deals d JOIN re_listings l ON l.id = d.listing_id WHERE d.tenant_id = me),
    'rent_paid_year', (SELECT COALESCE(sum(r.amount), 0) FROM re_rent_payments r JOIN re_deals d ON d.id = r.deal_id WHERE d.tenant_id = me AND r.paid_at >= date_trunc('year', now())),
    'balance', (SELECT balance FROM wallets WHERE user_id = me));
END $function$;

CREATE OR REPLACE FUNCTION public.re_owner_space()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); a re_agencies; m re_agency_members;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO a FROM re_agencies WHERE owner_id = me;
  IF NOT FOUND THEN
    SELECT * INTO m FROM re_agency_members WHERE user_id = me AND status = 'active';
    IF FOUND THEN SELECT * INTO a FROM re_agencies WHERE id = m.agency_id; END IF;
  END IF;
  RETURN jsonb_build_object(
    'listings', (SELECT COALESCE(jsonb_agg(public._re_card(l) || jsonb_build_object('views', l.views, 'contacts', l.contacts, 'expires_at', l.expires_at, 'review_note', l.review_note,
        'boosted_until', l.boosted_until, 'agent_id', l.agent_id, 'agent_name', CASE WHEN l.agent_id IS NOT NULL THEN public.first_name_of(l.agent_id) END,
        'favorites', (SELECT count(*) FROM re_favorites f WHERE f.listing_id = l.id),
        'visits', (SELECT count(*) FROM re_visits v WHERE v.listing_id = l.id),
        'applications', (SELECT count(*) FROM re_applications x WHERE x.listing_id = l.id AND x.status = 'submitted'),
        'documents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('type', d.doc_type, 'status', d.status, 'note', d.review_note)), '[]') FROM re_documents d WHERE d.listing_id = l.id))
        ORDER BY l.updated_at DESC), '[]')
      FROM re_listings l WHERE l.status <> 'archived' AND (l.owner_id = me OR l.agent_id = me OR (a.id IS NOT NULL AND l.agency_id = a.id AND (a.owner_id = me OR m.role = 'manager')))),
    'visits', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'at', v.at, 'mode', v.mode, 'status', v.status, 'proposed_at', v.proposed_at, 'note', v.note,
        'visitor_name', public.first_name_of(v.visitor_id), 'listing_ref', l.ref, 'listing_title', l.title) ORDER BY v.at), '[]')
      FROM re_visits v JOIN re_listings l ON l.id = v.listing_id WHERE public._re_can_manage(l, me) AND v.at > now() - interval '7 days' AND v.status IN ('requested','confirmed','done','no_show')),
    'applications', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'status', x.status, 'created_at', x.created_at, 'message', x.message,
        'offer_amount', x.offer_amount, 'start_date', x.start_date, 'end_date', x.end_date, 'occupants', x.occupants, 'profession', x.profession,
        'applicant_name', public.first_name_of(x.applicant_id), 'applicant_verified', COALESCE((SELECT p.is_verified FROM profiles p WHERE p.user_id = x.applicant_id), false),
        'applicant_deals', (SELECT count(*) FROM re_deals d WHERE d.tenant_id = x.applicant_id AND d.status = 'completed'),
        'listing_ref', l.ref, 'listing_title', l.title, 'price', l.price) ORDER BY x.created_at DESC), '[]')
      FROM re_applications x JOIN re_listings l ON l.id = x.listing_id WHERE public._re_can_manage(l, me) AND x.status = 'submitted'),
    'deals', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'status', d.status, 'start_date', d.start_date, 'end_date', d.end_date,
        'monthly_rent', d.monthly_rent, 'next_rent_due', d.next_rent_due, 'late', d.status IN ('active','ending') AND d.kind = 'lease' AND d.next_rent_due < current_date,
        'escrow_held', d.escrow_held, 'deposit_held', d.deposit_held, 'tenant_name', public.first_name_of(d.tenant_id), 'notice_end_date', d.notice_end_date,
        'listing_ref', l.ref, 'listing_title', l.title,
        'move_in', (SELECT CASE WHEN i.tenant_ok THEN 'signed' WHEN i.tenant_ok = false THEN 'contested' ELSE 'waiting' END FROM re_inspections i WHERE i.deal_id = d.id AND i.phase = 'move_in'),
        'move_out', (SELECT CASE WHEN i.tenant_ok THEN 'signed' WHEN i.tenant_ok = false THEN 'contested' ELSE 'waiting' END FROM re_inspections i WHERE i.deal_id = d.id AND i.phase = 'move_out'))
        ORDER BY d.created_at DESC), '[]')
      FROM re_deals d JOIN re_listings l ON l.id = d.listing_id WHERE (d.host_id = me OR public._re_can_manage(l, me)) AND d.status <> 'cancelled'),
    'income_months', (SELECT COALESCE(jsonb_agg(jsonb_build_object('month', to_char(g.m, 'YYYY-MM'), 'amount', COALESCE(x.amount, 0)) ORDER BY g.m), '[]')
      FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') g(m)
      LEFT JOIN (SELECT date_trunc('month', w.created_at) m, sum(w.amount) amount FROM wallet_transactions w
        WHERE w.user_id = me AND w.type IN ('escrow_release','commission') AND w.reference_id IN (SELECT id FROM re_deals WHERE host_id = me) GROUP BY 1) x ON x.m = g.m),
    'stats', jsonb_build_object(
      'published', (SELECT count(*) FROM re_listings l WHERE l.status = 'published' AND (l.owner_id = me OR l.agent_id = me OR l.agency_id = a.id)),
      'views', (SELECT COALESCE(sum(l.views), 0) FROM re_listings l WHERE l.owner_id = me OR l.agent_id = me OR l.agency_id = a.id),
      'contacts', (SELECT COALESCE(sum(l.contacts), 0) FROM re_listings l WHERE l.owner_id = me OR l.agent_id = me OR l.agency_id = a.id),
      'late_rents', (SELECT count(*) FROM re_deals d WHERE d.host_id = me AND d.status IN ('active','ending') AND d.kind = 'lease' AND d.next_rent_due < current_date),
      'escrow_waiting', (SELECT COALESCE(sum(d.escrow_held + d.deposit_held), 0) FROM re_deals d WHERE d.host_id = me)),
    'agency', CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) - 'owner_id' || jsonb_build_object('is_owner', a.owner_id = me, 'my_role', CASE WHEN a.owner_id = me THEN 'owner' ELSE m.role END,
      'members', CASE WHEN a.owner_id = me OR m.role = 'manager' THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.user_id, 'name', public.first_name_of(x.user_id), 'role', x.role, 'joined_at', x.joined_at,
        'listings', (SELECT count(*) FROM re_listings l WHERE l.agent_id = x.user_id AND l.agency_id = a.id AND l.status = 'published'))), '[]')
        FROM re_agency_members x WHERE x.agency_id = a.id AND x.status = 'active') END,
      'invites', CASE WHEN a.owner_id = me THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('code', i.code, 'role', i.role, 'expires_at', i.expires_at)), '[]')
        FROM re_agency_invites i WHERE i.agency_id = a.id AND i.used_at IS NULL AND i.expires_at > now()) END) END,
    'verified', COALESCE((SELECT is_verified FROM profiles WHERE user_id = me), false),
    'balance', (SELECT balance FROM wallets WHERE user_id = me));
END $function$;

-- 14. Admin --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.re_admin_queue()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_staff('moderator') OR public.is_staff('support')) THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  RETURN jsonb_build_object(
    'pending', (SELECT COALESCE(jsonb_agg(public._re_card(l) || jsonb_build_object('description', left(l.description, 400), 'review_note', l.review_note, 'photos', l.photos,
        'owner_name', public.first_name_of(l.owner_id), 'flags', (SELECT COALESCE(jsonb_agg(f.reasons), '[]') FROM moderation_flags f WHERE f.target_type = 'property' AND f.target_id = l.id AND f.status = 'open'),
        'reports', (SELECT count(*) FROM reports r WHERE r.target_type = 'property' AND r.target_id = l.id AND r.status = 'pending')) ORDER BY l.updated_at), '[]')
      FROM re_listings l WHERE l.status = 'pending'),
    'documents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'doc_type', d.doc_type, 'file_path', d.file_path, 'created_at', d.created_at,
        'listing_ref', l.ref, 'listing_title', l.title, 'owner_name', public.first_name_of(d.owner_id)) ORDER BY d.created_at), '[]')
      FROM re_documents d JOIN re_listings l ON l.id = d.listing_id WHERE d.status = 'pending'),
    'agencies', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'slug', a.slug, 'city', a.city, 'license_number', a.license_number, 'status', a.status,
        'created_at', a.created_at, 'owner_name', public.first_name_of(a.owner_id), 'listings', (SELECT count(*) FROM re_listings l WHERE l.agency_id = a.id))
        ORDER BY (a.status = 'pending') DESC, a.created_at DESC), '[]') FROM re_agencies a),
    'disputes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id, 'ref', d.ref, 'kind', d.kind, 'escrow_held', d.escrow_held, 'deposit_held', d.deposit_held,
        'dispute_reason', d.dispute_reason, 'deposit_withheld', d.deposit_withheld, 'withheld_reason', d.withheld_reason,
        'tenant_name', public.first_name_of(d.tenant_id), 'host_name', public.first_name_of(d.host_id), 'listing_ref', l.ref) ORDER BY d.updated_at), '[]')
      FROM re_deals d JOIN re_listings l ON l.id = d.listing_id WHERE d.status = 'disputed'),
    'stats', jsonb_build_object('published', (SELECT count(*) FROM re_listings WHERE status = 'published'),
      'deals_month', (SELECT count(*) FROM re_deals WHERE paid_at >= date_trunc('month', now())),
      'escrow', (SELECT COALESCE(sum(escrow_held + deposit_held), 0) FROM re_deals),
      'commission_month', (SELECT COALESCE(-sum(w.amount), 0) FROM wallet_transactions w WHERE w.type = 'commission' AND w.created_at >= date_trunc('month', now())
        AND w.reference_id IN (SELECT id FROM re_deals))));
END $function$;

CREATE OR REPLACE FUNCTION public.re_admin_review_listing(p_listing uuid, p_status text, p_note text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l re_listings;
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_status NOT IN ('published','rejected','paused') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  IF p_status = 'rejected' AND char_length(btrim(COALESCE(p_note, ''))) < 5 THEN RAISE EXCEPTION 'Indiquez le motif du refus'; END IF;
  UPDATE re_listings SET status = p_status, review_note = left(p_note, 500), updated_at = now(),
    published_at = CASE WHEN p_status = 'published' THEN COALESCE(published_at, now()) ELSE published_at END,
    expires_at = CASE WHEN p_status = 'published' AND (expires_at IS NULL OR expires_at < now()) THEN now() + make_interval(days => public.re_num('re_listing_days', 90)::int) ELSE expires_at END
  WHERE id = p_listing RETURNING * INTO l;
  IF NOT FOUND THEN RAISE EXCEPTION 'Annonce introuvable'; END IF;
  UPDATE moderation_flags SET status = CASE WHEN p_status = 'published' THEN 'dismissed' ELSE 'actioned' END, reviewed_by = auth.uid()
  WHERE target_type = 'property' AND target_id = l.id AND status = 'open';
  UPDATE reports SET status = 'resolved', admin_notes = left(p_note, 500), updated_at = now() WHERE target_type = 'property' AND target_id = l.id AND status = 'pending';
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (l.owner_id, 'system',
    CASE p_status WHEN 'published' THEN 'Annonce en ligne ✅' WHEN 'rejected' THEN 'Annonce refusée' ELSE 'Annonce mise en pause' END,
    l.ref || ' · ' || left(l.title, 60) || COALESCE(' : ' || left(p_note, 200), ''), jsonb_build_object('link', '/immobilier/gestion'));
  RETURN jsonb_build_object('success', true);
END $function$;

-- 15. Grants and schedules ---------------------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public._re_can_manage(public.re_listings, uuid)', 'public._re_payee(public.re_listings)',
    'public._re_debit(uuid, numeric, text, text, uuid)', 'public._re_credit(uuid, numeric, text, text, uuid, boolean)',
    'public._re_release(uuid, numeric, numeric, text, uuid)', 'public._re_card(public.re_listings)', 'public._re_settle_entry(public.re_deals)',
    'public.re_notify_alerts()', 'public.re_daily()', 'public.re_num(text, numeric)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.re_save_listing(jsonb)', 'public.re_set_listing_status(uuid, text)', 'public.re_renew_listing(uuid)', 'public.re_boost_listing(uuid, integer)',
    'public.re_submit_document(uuid, text, text)', 'public.re_admin_review_document(uuid, text, text)', 'public.re_toggle_favorite(uuid)',
    'public.re_save_alert(text, jsonb, uuid)', 'public.re_delete_alert(uuid)', 'public.re_contact(uuid, text)', 'public.re_report(uuid, text, text)',
    'public.re_request_visit(uuid, timestamptz, text, text)', 'public.re_answer_visit(uuid, text, timestamptz, text)', 'public.re_apply(uuid, jsonb)',
    'public.re_withdraw_application(uuid)', 'public.re_answer_application(uuid, boolean, text, date)', 'public.re_pay_deal(uuid)', 'public.re_confirm_entry(uuid)',
    'public.re_cancel_deal(uuid, text)', 'public.re_pay_rent(uuid)', 'public.re_give_notice(uuid, date)', 'public.re_propose_deposit_return(uuid, numeric, text)',
    'public.re_answer_deposit_return(uuid, boolean, text)', 'public.re_open_dispute(uuid, text)', 'public.re_admin_resolve_deal(uuid, numeric, numeric, text)',
    'public.re_save_inspection(uuid, text, jsonb)', 'public.re_sign_inspection(uuid, text, boolean, text)', 'public.re_deal_detail(uuid)',
    'public.re_save_agency(jsonb)', 'public.re_admin_review_agency(uuid, text, text)', 'public.re_agency_invite(text)', 'public.re_join_agency(text)',
    'public.re_remove_member(uuid)', 'public.re_assign_agent(uuid, uuid)', 'public.re_seeker_space()', 'public.re_owner_space()',
    'public.re_admin_queue()', 'public.re_admin_review_listing(uuid, text, text)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO authenticated';
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.re_search(jsonb)', 'public.re_listing_public(text)', 'public.re_agency_public(text)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO anon, authenticated';
  END LOOP;
END $$;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('miyashi-re-daily', 'miyashi-re-alerts');
SELECT cron.schedule('miyashi-re-daily', '41 5 * * *', 'SELECT public.re_daily()');
SELECT cron.schedule('miyashi-re-alerts', '13 7 * * *', 'SELECT public.re_notify_alerts()');
