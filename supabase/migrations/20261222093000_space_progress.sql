-- Getting-started checklists for the Conducteur, Restaurateur and Immobilier spaces.
CREATE OR REPLACE FUNCTION public.get_space_progress(p_space text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid := auth.uid(); p profiles; r jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO p FROM profiles WHERE user_id = u;
  r := jsonb_build_object(
    'email_verified', (SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE id = u),
    'name', COALESCE(char_length(p.full_name), 0) >= 3,
    'photo', p.avatar_url IS NOT NULL,
    'phone', p.phone IS NOT NULL,
    'kyc', EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = u AND status IN ('approved','verified')),
    'kyc_sent', EXISTS (SELECT 1 FROM kyc_documents WHERE user_id = u),
    'mfa', EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = u AND status = 'verified'));
  r := r || CASE p_space
    WHEN 'acheteur' THEN jsonb_build_object(
      'address', EXISTS (SELECT 1 FROM addresses WHERE user_id = u),
      'wallet', EXISTS (SELECT 1 FROM wallet_transactions WHERE user_id = u AND amount > 0),
      'first_order', EXISTS (SELECT 1 FROM orders WHERE buyer_id = u),
      'review', EXISTS (SELECT 1 FROM reviews WHERE reviewer_id = u),
      'favorite', EXISTS (SELECT 1 FROM favorites WHERE user_id = u))
    WHEN 'vendeur' THEN jsonb_build_object(
      'shop', EXISTS (SELECT 1 FROM shops WHERE owner_id = u),
      'logo', EXISTS (SELECT 1 FROM shops WHERE owner_id = u AND logo_url IS NOT NULL),
      'first_product', EXISTS (SELECT 1 FROM products WHERE seller_id = u),
      'five_products', (SELECT count(*) >= 5 FROM products WHERE seller_id = u AND is_active),
      'photos', EXISTS (SELECT 1 FROM products WHERE seller_id = u AND COALESCE(array_length(images, 1), 0) >= 3),
      'first_sale', EXISTS (SELECT 1 FROM orders WHERE seller_id = u AND payment_status = 'paid'),
      'cod', EXISTS (SELECT 1 FROM shops WHERE owner_id = u AND accepts_cod))
    WHEN 'livreur' THEN jsonb_build_object(
      'driver_profile', EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = u),
      'contract', EXISTS (SELECT 1 FROM driver_contracts WHERE user_id = u),
      'available', EXISTS (SELECT 1 FROM driver_profiles WHERE user_id = u AND is_available),
      'first_delivery', EXISTS (SELECT 1 FROM delivery_requests WHERE driver_id = u AND status = 'delivered'),
      'proof', EXISTS (SELECT 1 FROM delivery_requests WHERE driver_id = u AND (proof_photo_path IS NOT NULL OR proof_code_verified)))
    WHEN 'prestataire' THEN jsonb_build_object(
      'pro_profile', EXISTS (SELECT 1 FROM provider_profiles WHERE user_id = u AND headline IS NOT NULL),
      'first_service', EXISTS (SELECT 1 FROM services WHERE provider_id = u),
      'packs', EXISTS (SELECT 1 FROM service_packages sp JOIN services s ON s.id = sp.service_id WHERE s.provider_id = u),
      'availability', EXISTS (SELECT 1 FROM provider_availability WHERE provider_id = u),
      'portfolio', EXISTS (SELECT 1 FROM portfolio_items WHERE user_id = u),
      'first_quote', EXISTS (SELECT 1 FROM quotes WHERE provider_id = u),
      'first_invoice', EXISTS (SELECT 1 FROM provider_invoices WHERE provider_id = u))
    WHEN 'freelance' THEN jsonb_build_object(
      'freelance_profile', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND title IS NOT NULL),
      'skills', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND COALESCE(array_length(skills, 1), 0) >= 3),
      'cv', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND cv_path IS NOT NULL),
      'languages', EXISTS (SELECT 1 FROM freelance_profiles WHERE user_id = u AND COALESCE(array_length(languages, 1), 0) >= 1),
      'portfolio', EXISTS (SELECT 1 FROM portfolio_items WHERE user_id = u),
      'first_application', EXISTS (SELECT 1 FROM applications WHERE freelance_id = u))
    WHEN 'recruteur' THEN jsonb_build_object(
      'company', EXISTS (SELECT 1 FROM employer_profiles WHERE user_id = u),
      'first_job', EXISTS (SELECT 1 FROM jobs WHERE employer_id = u),
      'screening', EXISTS (SELECT 1 FROM jobs WHERE employer_id = u AND jsonb_array_length(screening_questions) > 0),
      'reviewed', EXISTS (SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.employer_id = u AND a.stage <> 'new'),
      'interview', EXISTS (SELECT 1 FROM interviews WHERE employer_id = u),
      'template', EXISTS (SELECT 1 FROM recruiter_templates WHERE owner_id = u))
    WHEN 'transport' THEN jsonb_build_object(
      'vehicle', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u),
      'vehicle_photo', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND photo_url IS NOT NULL),
      'vehicle_approved', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND status = 'approved'),
      'documents', EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.owner_id = u AND public.mobility_docs_state(v.id) = 'verified'),
      'wallet', EXISTS (SELECT 1 FROM wallets WHERE user_id = u AND balance >= 500),
      'online', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND (is_available OR kind = 'rental') AND status = 'approved'),
      'first_trip', EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = u AND status = 'completed'))
    WHEN 'entreprise' THEN jsonb_build_object(
      'company', EXISTS (SELECT 1 FROM company_members WHERE user_id = u AND active),
      'company_approved', EXISTS (SELECT 1 FROM company_members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = u AND m.active AND c.status = 'approved'),
      'team', EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active) AND m.user_id <> u AND m.active),
      'caps', EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active) AND m.monthly_cap IS NOT NULL),
      'first_trip', EXISTS (SELECT 1 FROM company_charges ch WHERE ch.company_id = (SELECT company_id FROM company_members WHERE user_id = u AND active)))
    WHEN 'conducteur' THEN jsonb_build_object(
      'vehicle', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u),
      'vehicle_photo', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND photo_url IS NOT NULL),
      'vehicle_approved', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND status = 'approved'),
      'documents', EXISTS (SELECT 1 FROM mobility_vehicles v WHERE v.owner_id = u AND public.mobility_docs_state(v.id) = 'verified'),
      'wallet', EXISTS (SELECT 1 FROM wallets WHERE user_id = u AND balance >= 500),
      'online', EXISTS (SELECT 1 FROM mobility_vehicles WHERE owner_id = u AND (is_available OR kind = 'rental') AND status = 'approved'),
      'first_trip', EXISTS (SELECT 1 FROM mobility_trips WHERE provider_id = u AND status = 'completed'),
      'agency', EXISTS (SELECT 1 FROM mobility_agencies WHERE owner_id = u))
    WHEN 'restaurateur' THEN jsonb_build_object(
      'place', EXISTS (SELECT 1 FROM food_places WHERE owner_id = u),
      'logo', EXISTS (SELECT 1 FROM food_places WHERE owner_id = u AND logo_url IS NOT NULL AND cover_url IS NOT NULL),
      'page', EXISTS (SELECT 1 FROM food_places WHERE owner_id = u AND page ? 'tagline'),
      'menu', EXISTS (SELECT 1 FROM food_places f WHERE f.owner_id = u AND (SELECT count(*) FROM food_items i WHERE i.place_id = f.id AND i.deleted_at IS NULL) >= 5),
      'item_photos', EXISTS (SELECT 1 FROM food_items i JOIN food_places f ON f.id = i.place_id WHERE f.owner_id = u AND i.photo_url IS NOT NULL AND i.deleted_at IS NULL),
      'published', EXISTS (SELECT 1 FROM food_places WHERE owner_id = u AND status = 'published'),
      'hygiene', EXISTS (SELECT 1 FROM food_places WHERE owner_id = u AND hygiene_status = 'verified'),
      'special', EXISTS (SELECT 1 FROM food_specials s JOIN food_places f ON f.id = s.place_id WHERE f.owner_id = u),
      'first_order', EXISTS (SELECT 1 FROM food_orders o JOIN food_places f ON f.id = o.place_id WHERE f.owner_id = u AND o.status = 'completed'))
    WHEN 'immobilier' THEN jsonb_build_object(
      'agency', EXISTS (SELECT 1 FROM re_agencies WHERE owner_id = u),
      'agency_approved', EXISTS (SELECT 1 FROM re_agencies WHERE owner_id = u AND status = 'approved'),
      'page', EXISTS (SELECT 1 FROM re_agencies WHERE owner_id = u AND page ? 'tagline'),
      'first_listing', EXISTS (SELECT 1 FROM re_listings WHERE owner_id = u),
      'published', EXISTS (SELECT 1 FROM re_listings WHERE owner_id = u AND status = 'published'),
      'docs', EXISTS (SELECT 1 FROM re_listings WHERE owner_id = u AND docs_verified),
      'visit', EXISTS (SELECT 1 FROM re_visits WHERE host_id = u AND status IN ('confirmed','done')),
      'deal', EXISTS (SELECT 1 FROM re_deals WHERE host_id = u AND status IN ('active','completed')))
    ELSE '{}'::jsonb END;
  RETURN r;
END $function$

;
