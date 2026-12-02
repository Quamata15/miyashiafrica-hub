-- Search engines and ads: public IDs set by an admin (they appear in every page anyway, never secrets).
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('tracking_ga4_id', '""', 'Google Analytics 4 : ID de mesure (G-XXXXXXX)'),
  ('tracking_google_ads_id', '""', 'Google Ads : ID de conversion (AW-XXXXXXXXX)'),
  ('tracking_google_ads_purchase_label', '""', 'Google Ads : libellé de la conversion « Achat »'),
  ('tracking_google_ads_lead_label', '""', 'Google Ads : libellé de la conversion « Inscription »'),
  ('tracking_meta_pixel_id', '""', 'Meta (Facebook, Instagram) : ID du pixel'),
  ('seo_google_verification', '""', 'Google Search Console : nom du fichier de validation (google….html)'),
  ('seo_bing_verification', '""', 'Bing Webmaster Tools : code BingSiteAuth'),
  ('seo_indexnow_key', to_jsonb(encode(extensions.gen_random_bytes(16), 'hex')), 'Clé IndexNow (Bing, Yandex, Seznam) : générée automatiquement')
ON CONFLICT (key) DO NOTHING;

-- Only well-formed values can be saved (they end up in pages and verification files).
CREATE OR REPLACE FUNCTION public.check_seo_setting()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE v text := NEW.value #>> '{}';
BEGIN
  IF NEW.key NOT LIKE 'tracking\_%' AND NEW.key NOT LIKE 'seo\_%' THEN RETURN NEW; END IF;
  IF v IS NULL OR v = '' THEN NEW.value := '""'; RETURN NEW; END IF;
  v := btrim(v);
  IF NOT (CASE NEW.key
    WHEN 'tracking_ga4_id' THEN v ~ '^G-[A-Z0-9]{4,15}$'
    WHEN 'tracking_google_ads_id' THEN v ~ '^AW-[0-9]{6,14}$'
    WHEN 'tracking_google_ads_purchase_label' THEN v ~ '^[A-Za-z0-9_-]{4,40}$'
    WHEN 'tracking_google_ads_lead_label' THEN v ~ '^[A-Za-z0-9_-]{4,40}$'
    WHEN 'tracking_meta_pixel_id' THEN v ~ '^[0-9]{10,20}$'
    WHEN 'seo_google_verification' THEN v ~ '^google[a-z0-9]{8,40}(\.html)?$'
    WHEN 'seo_bing_verification' THEN v ~ '^[A-F0-9]{16,64}$'
    WHEN 'seo_indexnow_key' THEN v ~ '^[a-zA-Z0-9-]{8,128}$'
    ELSE true END)
  THEN RAISE EXCEPTION 'Format invalide pour %', NEW.description; END IF;
  NEW.value := to_jsonb(regexp_replace(v, '\.html$', ''));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS check_seo_setting ON public.platform_settings;
CREATE TRIGGER check_seo_setting BEFORE INSERT OR UPDATE ON public.platform_settings FOR EACH ROW EXECUTE FUNCTION public.check_seo_setting();
