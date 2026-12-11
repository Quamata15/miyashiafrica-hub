-- Account verification by the team takes effect at once.
-- Before: the admin « Vérifier » switch and the KYC panel wrote profiles.is_verified straight from the browser.
-- profiles has no staff UPDATE policy, so the write changed nothing; and guard_profile reset is_verified for any
-- non-admin, so a moderator approving the last KYC document never verified the account (even through
-- kyc_sync_verified). Two staff RPCs now do the work in one transaction, log it, notify the person and send the
-- live signal so their screens refresh straight away.

-- 1. guard_profile: the team (or the KYC sync, flagged for this transaction) may change is_verified.
CREATE OR REPLACE FUNCTION public.guard_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(current_setting('miyashi.verify', true), '') <> '1' THEN
      NEW.is_verified := CASE WHEN TG_OP = 'INSERT' THEN false ELSE OLD.is_verified END;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Profil non modifiable'; END IF;
  END IF;
  IF NEW.full_name IS NOT NULL THEN
    NEW.full_name := NULLIF(regexp_replace(trim(NEW.full_name), '\s+', ' ', 'g'), '');
    IF (TG_OP = 'INSERT' OR NEW.full_name IS DISTINCT FROM OLD.full_name) AND NEW.full_name IS NOT NULL AND char_length(NEW.full_name) NOT BETWEEN 2 AND 80 THEN
      RAISE EXCEPTION 'Le nom doit faire entre 2 et 80 caractères';
    END IF;
  END IF;
  IF NEW.username IS NOT NULL THEN
    NEW.username := NULLIF(lower(trim(NEW.username)), '');
    IF (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username) AND NEW.username IS NOT NULL AND NEW.username !~ '^[a-z0-9][a-z0-9._]{2,29}$' THEN
      RAISE EXCEPTION 'Pseudonyme : 3 à 30 caractères, lettres minuscules, chiffres, point ou tiret bas';
    END IF;
  END IF;
  IF NEW.bio IS NOT NULL AND char_length(NEW.bio) > 1000 THEN RAISE EXCEPTION 'Bio limitée à 1000 caractères'; END IF;
  IF NEW.avatar_url IS NOT NULL AND NEW.avatar_url !~ '^https://' THEN RAISE EXCEPTION 'Photo invalide'; END IF;
  RETURN NEW;
END $function$;

-- 2. kyc_sync_verified: flag its own write so guard_profile keeps it, whoever approved the document.
CREATE OR REPLACE FUNCTION public.kyc_sync_verified()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_types text[];
BEGIN
  SELECT array_agg(document_type) INTO v_types FROM kyc_documents WHERE user_id = NEW.user_id AND status = 'approved';
  v_types := COALESCE(v_types, '{}');
  IF ('selfie_verification' = ANY (v_types)) AND (('cni_recto' = ANY (v_types) AND 'cni_verso' = ANY (v_types)) OR 'passeport' = ANY (v_types)) THEN
    PERFORM set_config('miyashi.verify', '1', true);
    UPDATE profiles SET is_verified = true WHERE user_id = NEW.user_id AND NOT COALESCE(is_verified, false);
    PERFORM set_config('miyashi.verify', '', true);
  END IF;
  RETURN NULL;
END $function$;

-- 3. Live signal on the person's own channel when their profile changes (badge, name, photo).
DROP TRIGGER IF EXISTS zz_sync_pulse ON public.profiles;
CREATE TRIGGER zz_sync_pulse AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_pulse('personal');

-- 4. Staff switch: verify or remove the verification of an account.
CREATE OR REPLACE FUNCTION public.admin_set_verified(p_user uuid, p_verified boolean, p_reason text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_old boolean;
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_user IS NULL OR p_verified IS NULL THEN RAISE EXCEPTION 'Paramètres manquants'; END IF;
  IF p_user = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas modifier votre propre vérification'; END IF;
  SELECT is_verified INTO v_old FROM profiles WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte introuvable'; END IF;
  IF COALESCE(v_old, false) = p_verified THEN RETURN jsonb_build_object('success', true, 'verified', p_verified, 'changed', false); END IF;

  PERFORM set_config('miyashi.verify', '1', true);
  UPDATE profiles SET is_verified = p_verified, updated_at = now() WHERE user_id = p_user;
  PERFORM set_config('miyashi.verify', '', true);

  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (p_user, CASE WHEN p_verified THEN 'kyc_verified' ELSE 'system' END,
          CASE WHEN p_verified THEN 'Compte vérifié' ELSE 'Vérification retirée' END,
          CASE WHEN p_verified THEN 'Votre compte est vérifié par l''équipe MIYASHI. Le badge apparaît dès maintenant sur votre profil.'
               ELSE 'La vérification de votre compte a été retirée' || COALESCE(' : ' || left(NULLIF(trim(p_reason), ''), 300), '') || '. Contactez le support pour en savoir plus.' END,
          jsonb_build_object('verified', p_verified));
  PERFORM public._admin_log(CASE WHEN p_verified THEN 'verify_account' ELSE 'unverify_account' END, 'profiles', p_user::text,
                            jsonb_build_object('is_verified', p_verified, 'reason', NULLIF(trim(p_reason), '')));
  RETURN jsonb_build_object('success', true, 'verified', p_verified, 'changed', true);
END $function$;

-- 5. Staff KYC review: approve or reject one document; the account is verified in the same transaction
--    when the required set is complete (selfie + CNI recto/verso, or selfie + passport).
CREATE OR REPLACE FUNCTION public.admin_review_kyc(p_doc uuid, p_status text, p_reason text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d kyc_documents; v_reason text; v_label text; v_verified boolean; v_was boolean;
BEGIN
  IF NOT public.is_staff('moderator') THEN RAISE EXCEPTION 'Réservé à l''équipe MIYASHI'; END IF;
  IF p_status NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  SELECT * INTO d FROM kyc_documents WHERE id = p_doc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document introuvable'; END IF;
  IF d.user_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas valider vos propres documents'; END IF;
  v_reason := CASE WHEN p_status = 'rejected' THEN COALESCE(left(NULLIF(trim(p_reason), ''), 300), 'Document non conforme') END;
  v_label := CASE d.document_type WHEN 'selfie_verification' THEN 'selfie' WHEN 'cni_recto' THEN 'CNI (recto)'
               WHEN 'cni_verso' THEN 'CNI (verso)' WHEN 'passeport' THEN 'passeport' ELSE 'document' END;

  SELECT COALESCE(is_verified, false) INTO v_was FROM profiles WHERE user_id = d.user_id;
  UPDATE kyc_documents SET status = p_status, reviewed_at = now(), rejection_reason = v_reason WHERE id = p_doc;
  -- kyc_sync_verified (AFTER trigger) has now verified the account if the set is complete.
  SELECT COALESCE(is_verified, false) INTO v_verified FROM profiles WHERE user_id = d.user_id;

  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (d.user_id, CASE WHEN p_status = 'approved' THEN 'kyc_approved' ELSE 'kyc_rejected' END,
          CASE WHEN p_status = 'approved' THEN 'Document approuvé' ELSE 'Document refusé' END,
          CASE WHEN p_status = 'approved' THEN 'Votre ' || v_label || ' a été vérifié et approuvé.'
               ELSE 'Votre ' || v_label || ' a été refusé : ' || v_reason || '. Envoyez un nouveau document.' END,
          jsonb_build_object('doc_id', p_doc, 'reason', v_reason));
  IF p_status = 'approved' AND v_verified AND NOT v_was THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (d.user_id, 'kyc_verified', 'Profil vérifié', 'Votre identité est vérifiée. Le badge apparaît dès maintenant sur votre profil.', '{}'::jsonb);
  END IF;
  PERFORM public._admin_log('kyc_' || p_status, 'kyc_documents', p_doc::text,
                            jsonb_build_object('user_id', d.user_id, 'type', d.document_type, 'reason', v_reason, 'verified', v_verified));
  RETURN jsonb_build_object('success', true, 'status', p_status, 'verified', v_verified);
END $function$;

REVOKE ALL ON FUNCTION public.admin_set_verified(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_kyc(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_verified(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_kyc(uuid, text, text) TO authenticated;
