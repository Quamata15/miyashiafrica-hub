-- Personal data compliance (Togo 2019-014, Bénin Code du numérique, Ghana Act 843, Côte d'Ivoire 2013-450,
-- Sénégal 2008-12, Mali 2013-015, Burkina 001-2021/AN, Niger 2017-28, Nigeria NDPA 2023, Cameroun 2024/017,
-- Gabon 001/2011 modifiée, CEDEAO, Convention de Malabo, RGPD for users in Europe).
--   1. consent_records : proof of every consent (terms, privacy, cookies, marketing, AI interview), versioned.
--   2. data_requests   : rights requests (access, rectification, deletion, objection, portability, restriction),
--                        answered within 30 days, admins notified.
--   3. data_incidents  : admin register of data breaches (what, who, when the authority and users were told).
--   4. retention       : daily purge of data kept longer than needed.

-------------------------------------------------------------------------------
-- 1. Consents
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consent_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('terms','privacy','cookies','marketing','ai_interview','location')),
  version text NOT NULL CHECK (char_length(version) <= 20),
  granted boolean NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  country text CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consent_records_user_idx ON public.consent_records(user_id, kind, created_at DESC);
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own consents" ON public.consent_records;
CREATE POLICY "Own consents" ON public.consent_records FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'admin'));

-- Consents are only added (never edited): a withdrawal is a new row with granted = false.
CREATE OR REPLACE FUNCTION public.record_consent(p_kind text, p_version text, p_granted boolean, p_details jsonb DEFAULT '{}'::jsonb, p_country text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  INSERT INTO consent_records (user_id, kind, version, granted, details, country)
  VALUES (auth.uid(), p_kind, left(p_version, 20), p_granted, COALESCE(p_details, '{}'::jsonb) - 'ip',
          CASE WHEN upper(p_country) ~ '^[A-Z]{2}$' THEN upper(p_country) END);
  IF p_kind = 'cookies' THEN
    INSERT INTO user_preferences (user_id, cookie_consent)
    VALUES (auth.uid(), (COALESCE(p_details, '{}'::jsonb) - 'ip') || jsonb_build_object('version', p_version, 'at', now()))
    ON CONFLICT (user_id) DO UPDATE SET cookie_consent = EXCLUDED.cookie_consent, updated_at = now();
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_consent(text, text, boolean, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_consent(text, text, boolean, jsonb, text) TO authenticated;

-------------------------------------------------------------------------------
-- 2. Rights requests
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('access','rectification','deletion','objection','portability','restriction','other')),
  message text CHECK (message IS NULL OR char_length(message) <= 2000),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','done','rejected')),
  response text CHECK (response IS NULL OR char_length(response) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  closed_at timestamptz,
  handled_by uuid
);
CREATE INDEX IF NOT EXISTS data_requests_open_idx ON public.data_requests(status, due_at);
ALTER TABLE public.data_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own data requests" ON public.data_requests;
CREATE POLICY "Own data requests" ON public.data_requests FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Admins handle data requests" ON public.data_requests;
CREATE POLICY "Admins handle data requests" ON public.data_requests FOR UPDATE TO authenticated
  USING (public.has_role((select auth.uid()), 'admin')) WITH CHECK (public.has_role((select auth.uid()), 'admin'));

CREATE OR REPLACE FUNCTION public.submit_data_request(p_kind text, p_message text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF (SELECT count(*) FROM data_requests WHERE user_id = auth.uid() AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'Trop de demandes aujourd''hui : nous traitons déjà les précédentes';
  END IF;
  INSERT INTO data_requests (user_id, kind, message) VALUES (auth.uid(), p_kind, NULLIF(left(btrim(COALESCE(p_message, '')), 2000), ''))
  RETURNING id INTO v_id;
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'admin', 'Demande sur les données personnelles',
    'Nouvelle demande (' || p_kind || ') à traiter avant le ' || to_char(now() + interval '30 days', 'DD/MM/YYYY') || '.', jsonb_build_object('data_request_id', v_id)
  FROM user_roles ur WHERE ur.role = 'admin';
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (auth.uid(), 'system', 'Demande reçue',
    'Nous avons bien reçu votre demande sur vos données personnelles. Réponse sous 30 jours au plus tard.', jsonb_build_object('data_request_id', v_id));
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_data_request(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_data_request(text, text) TO authenticated;

-- The admin closes a request: the user is told.
CREATE OR REPLACE FUNCTION public.notify_data_request_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('done','rejected') AND OLD.status NOT IN ('done','rejected') THEN
    NEW.closed_at := now(); NEW.handled_by := auth.uid();
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (NEW.user_id, 'system',
      CASE WHEN NEW.status = 'done' THEN 'Demande traitée' ELSE 'Demande refusée' END,
      COALESCE(left(NEW.response, 300), 'Votre demande sur vos données personnelles a été traitée.'), jsonb_build_object('data_request_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS notify_data_request_closed ON public.data_requests;
CREATE TRIGGER notify_data_request_closed BEFORE UPDATE OF status ON public.data_requests FOR EACH ROW EXECUTE FUNCTION public.notify_data_request_closed();
REVOKE EXECUTE ON FUNCTION public.notify_data_request_closed() FROM PUBLIC, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Breach register (admins only)
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  detected_at timestamptz NOT NULL DEFAULT now(),
  title text NOT NULL CHECK (char_length(title) <= 200),
  description text,
  data_categories text,            -- identité, contacts, paiements, pièces d'identité…
  users_affected int,
  countries text,                  -- TG, BJ, NG…
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high')),
  authority_notified_at timestamptz,
  users_notified_at timestamptz,
  measures text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','contained','closed')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.data_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage incidents" ON public.data_incidents;
CREATE POLICY "Admins manage incidents" ON public.data_incidents FOR ALL TO authenticated
  USING (public.has_role((select auth.uid()), 'admin')) WITH CHECK (public.has_role((select auth.uid()), 'admin'));
DROP TRIGGER IF EXISTS audit_admin ON public.data_incidents;
CREATE TRIGGER audit_admin AFTER INSERT OR UPDATE OR DELETE ON public.data_incidents FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();

-------------------------------------------------------------------------------
-- 4. Retention: data is not kept longer than needed
-------------------------------------------------------------------------------
-- Accounting documents (orders, invoices, wallet movements) stay 10 years (OHADA); they are not purged here.
CREATE OR REPLACE FUNCTION public.purge_expired_personal_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := '{}'; n int;
BEGIN
  -- Driver live position: removed 30 days after the delivery ends.
  UPDATE delivery_requests SET driver_lat = NULL, driver_lng = NULL, driver_seen_at = NULL
  WHERE status IN ('delivered','cancelled','declined') AND driver_lat IS NOT NULL AND updated_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('driver_positions', n);
  -- Audience measurement: 13 months at most.
  DELETE FROM product_views WHERE viewed_at < now() - interval '13 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('product_views', n);
  -- Read notifications: 12 months.
  DELETE FROM notifications WHERE is_read AND created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('notifications', n);
  -- Rejected identity documents: 6 months (approved ones stay while the account is open).
  DELETE FROM kyc_documents WHERE status = 'rejected' AND COALESCE(reviewed_at, submitted_at) < now() - interval '6 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('kyc_rejected', n);
  -- Closed rights requests: 3 years (proof that they were answered).
  DELETE FROM data_requests WHERE status IN ('done','rejected') AND closed_at < now() - interval '3 years';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('data_requests', n);
  -- Consent proofs: 5 years after they were given.
  DELETE FROM consent_records WHERE created_at < now() - interval '5 years';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('consents', n);
  RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_expired_personal_data() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('miyashi-privacy-retention') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-privacy-retention');
SELECT cron.schedule('miyashi-privacy-retention', '41 3 * * *', $$SELECT public.purge_expired_personal_data()$$);

-- The data export also includes consents and rights requests.
CREATE OR REPLACE FUNCTION public.export_my_data_v2()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid := auth.uid();
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN public.export_my_data() || jsonb_build_object(
    'consents', (SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.created_at), '[]') FROM consent_records c WHERE c.user_id = u),
    'data_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.created_at), '[]') FROM data_requests d WHERE d.user_id = u),
    'brand', (SELECT to_jsonb(b) FROM brand_profiles b WHERE b.user_id = u));
END $$;
REVOKE EXECUTE ON FUNCTION public.export_my_data_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_my_data_v2() TO authenticated;
