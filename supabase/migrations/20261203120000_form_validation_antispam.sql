-- Audit #43 / #44: server-side validation of the public forms and per-user anti-spam limits.

-- Support tickets (contact form): lengths and known categories.
ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_subject_len CHECK (char_length(btrim(subject)) BETWEEN 3 AND 200),
  ADD CONSTRAINT support_tickets_message_len CHECK (char_length(btrim(message)) BETWEEN 10 AND 5000),
  ADD CONSTRAINT support_tickets_category_chk CHECK (category IN ('general','order','delivery','payment','account','technical'));

-- Reviews and reports: bounded text.
ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_comment_len CHECK (comment IS NULL OR char_length(comment) <= 2000);
ALTER TABLE public.vendor_violations
  ADD CONSTRAINT vendor_violations_description_len CHECK (description IS NULL OR char_length(description) <= 5000);

-- Generic insert limit: TG_ARGV = (name, max, window seconds). Applies to browser requests only
-- (anon / authenticated); server jobs and the service role are not limited.
CREATE OR REPLACE FUNCTION public.rate_limit_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  who text;
  hdrs json;
BEGIN
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  who := auth.uid()::text;
  IF who IS NULL THEN
    BEGIN
      hdrs := nullif(current_setting('request.headers', true), '')::json;
    EXCEPTION WHEN others THEN hdrs := NULL;
    END;
    who := 'ip:' || coalesce(split_part(hdrs->>'x-forwarded-for', ',', 1), hdrs->>'x-real-ip', 'unknown');
  END IF;
  IF NOT public.hit_rate_limit(TG_ARGV[0] || ':' || who, TG_ARGV[1]::int, TG_ARGV[2]::int) THEN
    RAISE EXCEPTION 'Trop de demandes, réessayez plus tard.' USING ERRCODE = 'P0429';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rate_limit_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS rl_support_tickets ON public.support_tickets;
CREATE TRIGGER rl_support_tickets BEFORE INSERT ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.rate_limit_insert('ticket', '5', '3600');
DROP TRIGGER IF EXISTS rl_reviews ON public.reviews;
CREATE TRIGGER rl_reviews BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.rate_limit_insert('review', '10', '3600');
DROP TRIGGER IF EXISTS rl_vendor_violations ON public.vendor_violations;
CREATE TRIGGER rl_vendor_violations BEFORE INSERT ON public.vendor_violations
  FOR EACH ROW EXECUTE FUNCTION public.rate_limit_insert('report', '5', '86400');
DROP TRIGGER IF EXISTS rl_analytics_events ON public.analytics_events;
CREATE TRIGGER rl_analytics_events BEFORE INSERT ON public.analytics_events
  FOR EACH ROW EXECUTE FUNCTION public.rate_limit_insert('analytics', '300', '3600');
