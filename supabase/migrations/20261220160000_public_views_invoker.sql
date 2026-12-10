-- Lot 17 (2): the three public views run with the caller's rights (security_invoker) and keep exactly the same output.
-- The rows come from SECURITY DEFINER functions in the non-exposed schema "private", which return only the public
-- columns (no phone, e-mail, documents, earnings details). The base tables keep their owner-only RLS.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.profiles_public_rows()
 RETURNS TABLE ("id" uuid, "user_id" uuid, "full_name" text, "username" text, "avatar_url" text, "bio" text, "is_verified" boolean, "location" text, "created_at" timestamp with time zone) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$ SELECT x.id, x.user_id, x.full_name, x.username, x.avatar_url, x.bio, x.is_verified, x.location, x.created_at FROM public.profiles x $f$;
REVOKE ALL ON FUNCTION private.profiles_public_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.profiles_public_rows() TO anon, authenticated, service_role;
CREATE OR REPLACE VIEW public.profiles_public WITH (security_invoker = true, security_barrier = true) AS
  SELECT r."id"::uuid AS "id", r."user_id"::uuid AS "user_id", r."full_name"::text AS "full_name", r."username"::text AS "username", r."avatar_url"::text AS "avatar_url", r."bio"::text AS "bio", r."is_verified"::boolean AS "is_verified", r."location"::text AS "location", r."created_at"::timestamp with time zone AS "created_at" FROM private.profiles_public_rows() r;
GRANT SELECT ON public.profiles_public TO anon, authenticated;

CREATE OR REPLACE FUNCTION private.freelance_profiles_public_rows()
 RETURNS TABLE ("id" uuid, "user_id" uuid, "title" text, "skills" text[], "bio" text, "photo_url" text, "hourly_rate" numeric(12,2), "experience_years" integer, "availability" text, "portfolio_urls" text[], "realizations" jsonb, "social_links" jsonb, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "location" text, "languages" text[], "contract_types" text[], "open_to_work" boolean, "is_featured" boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$ SELECT x.id, x.user_id, x.title, x.skills, x.bio, x.photo_url, x.hourly_rate, x.experience_years, x.availability, x.portfolio_urls, x.realizations, x.social_links, x.created_at, x.updated_at, x.location, x.languages, x.contract_types, x.open_to_work, x.is_featured FROM public.freelance_profiles x WHERE has_role(x.user_id, 'freelance'::app_role) OR has_role(x.user_id, 'admin'::app_role) $f$;
REVOKE ALL ON FUNCTION private.freelance_profiles_public_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.freelance_profiles_public_rows() TO anon, authenticated, service_role;
CREATE OR REPLACE VIEW public.freelance_profiles_public WITH (security_invoker = true, security_barrier = true) AS
  SELECT r."id"::uuid AS "id", r."user_id"::uuid AS "user_id", r."title"::text AS "title", r."skills"::text[] AS "skills", r."bio"::text AS "bio", r."photo_url"::text AS "photo_url", r."hourly_rate"::numeric(12,2) AS "hourly_rate", r."experience_years"::integer AS "experience_years", r."availability"::text AS "availability", r."portfolio_urls"::text[] AS "portfolio_urls", r."realizations"::jsonb AS "realizations", r."social_links"::jsonb AS "social_links", r."created_at"::timestamp with time zone AS "created_at", r."updated_at"::timestamp with time zone AS "updated_at", r."location"::text AS "location", r."languages"::text[] AS "languages", r."contract_types"::text[] AS "contract_types", r."open_to_work"::boolean AS "open_to_work", r."is_featured"::boolean AS "is_featured" FROM private.freelance_profiles_public_rows() r;
GRANT SELECT ON public.freelance_profiles_public TO anon, authenticated;

CREATE OR REPLACE FUNCTION private.driver_profiles_public_rows()
 RETURNS TABLE ("id" uuid, "user_id" uuid, "zone" text, "vehicle_type" text, "is_available" boolean, "average_rating" numeric(3,2), "badge" text, "total_deliveries" integer, "loyalty_points" integer, "photo_url" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$ SELECT x.id, x.user_id, x.zone, x.vehicle_type, x.is_available, x.average_rating, x.badge, x.total_deliveries, x.loyalty_points, x.photo_url, x.created_at, x.updated_at FROM public.driver_profiles x $f$;
REVOKE ALL ON FUNCTION private.driver_profiles_public_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.driver_profiles_public_rows() TO anon, authenticated, service_role;
CREATE OR REPLACE VIEW public.driver_profiles_public WITH (security_invoker = true, security_barrier = true) AS
  SELECT r."id"::uuid AS "id", r."user_id"::uuid AS "user_id", r."zone"::text AS "zone", r."vehicle_type"::text AS "vehicle_type", r."is_available"::boolean AS "is_available", r."average_rating"::numeric(3,2) AS "average_rating", r."badge"::text AS "badge", r."total_deliveries"::integer AS "total_deliveries", r."loyalty_points"::integer AS "loyalty_points", r."photo_url"::text AS "photo_url", r."created_at"::timestamp with time zone AS "created_at", r."updated_at"::timestamp with time zone AS "updated_at" FROM private.driver_profiles_public_rows() r;
GRANT SELECT ON public.driver_profiles_public TO anon, authenticated;
