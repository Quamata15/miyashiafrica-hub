-- Lot 17: real estate. Listings with checks, agency + agent, visits, applications, lease paid in the app (escrow, keys,
-- rent, notice, check-out report, deposit), short stay, sale deposit confirmed by both, reports, admin queue. Rolled back.
DO $t$
DECLARE OW uuid := gen_random_uuid(); TE uuid := gen_random_uuid(); AG uuid := gen_random_uuid(); XX uuid := gen_random_uuid(); NV uuid := gen_random_uuid();
  A uuid := (SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1);
  out jsonb := '{}'; j jsonb; lid uuid; lid2 uuid; lid3 uuid; ref text; ph jsonb; app uuid; deal uuid; vis uuid; b0 numeric; b1 numeric; bo numeric; agc uuid; code text;
  base text := 'https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/product-media/';
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (OW, 'l17re_ow@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (TE, 'l17re_te@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (AG, 'l17re_ag@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (XX, 'l17re_xx@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (NV, 'l17re_nv@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO wallets (user_id) VALUES (OW), (TE), (AG), (XX), (NV) ON CONFLICT (user_id) DO NOTHING;
  -- owners and agents hold the Immobilier space (offering needs it)
  INSERT INTO user_roles (user_id, role) VALUES (OW, 'immobilier'), (AG, 'immobilier'), (XX, 'immobilier'), (NV, 'immobilier') ON CONFLICT DO NOTHING;
  UPDATE wallets SET balance = 2000000 WHERE user_id = TE;
  UPDATE wallets SET balance = 10000 WHERE user_id = OW;
  UPDATE profiles SET is_verified = true WHERE user_id = OW;
  ph := jsonb_build_array(base || OW || '/a.jpg', base || OW || '/b.jpg', base || OW || '/c.jpg');

  -- 1. Publishing: verified owner goes online, contacts masked, foreign photos refused, unverified owner waits for review
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := re_save_listing(jsonb_build_object('transaction','rent','property_type','apartment','title','Bel appartement 3 pièces à Bè',
    'description','Appartement lumineux, carrelé, eau et électricité. Appelez le 90 11 22 33 pour visiter rapidement.',
    'city','Lomé','district','Bè Kpota','price',150000,'deposit_months',2,'advance_months',3,'agency_fee',0,'bedrooms',2,'surface_m2',85,
    'amenities', jsonb_build_array('eau_courante','climatisation','inconnu'),'photos', ph, 'lat', 6.1319, 'lng', 1.2228));
  lid := (j->>'id')::uuid; ref := j->>'ref';
  out := out || jsonb_build_object('verified_published', CASE WHEN j->>'status' = 'published' THEN 'ok' ELSE 'NO(' || j::text || ')' END,
    'contacts_masked', CASE WHEN (j->>'masked')::boolean AND (SELECT description FROM re_listings WHERE id = lid) !~ '90 11 22 33' THEN 'ok' ELSE 'NO' END,
    'unknown_amenity_dropped', CASE WHEN (SELECT amenities FROM re_listings WHERE id = lid) = ARRAY['climatisation','eau_courante'] THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM re_save_listing(jsonb_build_object('transaction','rent','property_type','studio','title','Studio meublé centre ville','description','Studio meublé tout confort, proche du grand marché de Lomé.',
    'city','Lomé','district','Centre','price',80000,'photos', jsonb_build_array('https://evil.example/x.jpg', base || OW || '/b.jpg', base || OW || '/c.jpg')));
    out := out || '{"foreign_photo":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"foreign_photo":"ok"}'; END;
  BEGIN PERFORM re_save_listing(jsonb_build_object('transaction','rent','property_type','studio','title','Studio meublé centre ville','description','Studio meublé tout confort, proche du grand marché de Lomé.',
    'city','Lomé','district','Centre','price',80000,'photos', jsonb_build_array(base || OW || '/a.jpg')));
    out := out || '{"three_photos_needed":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"three_photos_needed":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true);
  j := re_save_listing(jsonb_build_object('transaction','rent','property_type','house','title','Maison 4 chambres Agoè','description','Grande maison avec cour, forage et clôture, quartier calme près de l''école.',
    'city','Lomé','district','Agoè','price',200000,'photos', jsonb_build_array(base || NV || '/a.jpg', base || NV || '/b.jpg', base || NV || '/c.jpg')));
  lid2 := (j->>'id')::uuid;
  out := out || jsonb_build_object('unverified_pending', CASE WHEN j->>'status' = 'pending' THEN 'ok' ELSE 'NO' END);
  -- reusing someone else's photos is flagged
  j := re_save_listing(jsonb_build_object('id', lid2, 'transaction','rent','property_type','house','title','Maison 4 chambres Agoè','description','Grande maison avec cour, forage et clôture, quartier calme près de l''école.',
    'city','Lomé','district','Agoè','price',200000,'photos', jsonb_build_array(base || NV || '/a.jpg', base || NV || '/b.jpg', base || NV || '/c.jpg')));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM re_set_listing_status(lid, 'paused'); out := out || '{"stranger_pauses":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_pauses":"ok"}'; END;
  BEGIN PERFORM re_admin_review_listing(lid2, 'published', NULL); out := out || '{"stranger_moderates":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_moderates":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal1')::text, true);
  BEGIN PERFORM re_admin_review_listing(lid2, 'published', NULL); out := out || '{"admin_without_2fa":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"admin_without_2fa":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal2')::text, true);
  out := out || jsonb_build_object('admin_queue', CASE WHEN re_admin_queue()->'pending' @> jsonb_build_array(jsonb_build_object('id', lid2)) THEN 'ok' ELSE 'NO' END);
  PERFORM re_admin_review_listing(lid2, 'published', 'Vérifié');

  -- 2. Public search and page: no exact position, no anon writes
  PERFORM set_config('request.jwt.claims', '{}', true);
  j := re_search('{"transaction":"rent","city":"lome","min_bedrooms":2,"amenities":["climatisation"]}'::jsonb);
  out := out || jsonb_build_object('search_finds', CASE WHEN j->'items' @> jsonb_build_array(jsonb_build_object('ref', ref)) THEN 'ok' ELSE 'NO(' || left(j::text, 300) || ')' END);
  j := re_listing_public(lower(ref));
  out := out || jsonb_build_object('public_page', CASE WHEN (j->>'found')::boolean AND (j->>'lat')::numeric = 6.132 AND (j->>'entry_total')::numeric = 750000 AND NOT (j ? 'owner_id') THEN 'ok' ELSE 'NO(' || left(j::text, 300) || ')' END,
    'anon_no_write', CASE WHEN has_function_privilege('anon', 'public.re_save_listing(jsonb)', 'EXECUTE') OR has_function_privilege('anon', 'public.re_pay_deal(uuid)', 'EXECUTE') THEN 'NO' ELSE 'ok' END,
    'internal_hidden', CASE WHEN has_function_privilege('authenticated', 'public._re_release(uuid, numeric, numeric, text, uuid)', 'EXECUTE')
      OR has_function_privilege('authenticated', 'public.re_daily()', 'EXECUTE') THEN 'NO' ELSE 'ok' END);

  -- 3. Tenant: favourite, alert, contact (masked), visit, application
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  out := out || jsonb_build_object('favorite', CASE WHEN (re_toggle_favorite(lid)->>'favorite')::boolean THEN 'ok' ELSE 'NO' END);
  PERFORM re_save_alert('Bè 2 chambres', '{"transaction":"rent","city":"Lomé","min_bedrooms":2,"evil":"x"}'::jsonb);
  out := out || jsonb_build_object('alert_clean', CASE WHEN (SELECT NOT (criteria ? 'evil') FROM re_alerts WHERE user_id = TE) THEN 'ok' ELSE 'NO' END);
  j := re_contact(lid, 'Bonjour, est-il libre ? mon numéro 90 99 88 77');
  out := out || jsonb_build_object('contact_masked', CASE WHEN (SELECT content FROM messages WHERE conversation_id = (j->>'conversation_id')::uuid ORDER BY created_at DESC LIMIT 1) !~ '90 99 88 77' THEN 'ok' ELSE 'NO' END);
  vis := (re_request_visit(lid, now() + interval '2 days', 'in_person', 'Samedi matin')->>'id')::uuid;
  BEGIN PERFORM re_request_visit(lid, now() + interval '3 days', 'in_person', NULL); out := out || '{"one_visit":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"one_visit":"ok"}'; END;
  app := (re_apply(lid, jsonb_build_object('message','Fonctionnaire, 2 personnes','start_date', current_date + 5, 'occupants', 2))->>'id')::uuid;
  BEGIN PERFORM re_answer_application(app, true, NULL, NULL); out := out || '{"tenant_accepts_self":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"tenant_accepts_self":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  BEGIN PERFORM re_apply(lid, '{}'::jsonb); out := out || '{"owner_applies":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"owner_applies":"ok"}'; END;
  PERFORM re_answer_visit(vis, 'propose', now() + interval '3 days', 'Plutôt dimanche');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  PERFORM re_answer_visit(vis, 'accept_proposal', NULL, NULL);
  out := out || jsonb_build_object('visit_rescheduled', CASE WHEN (SELECT status = 'confirmed' AND at > now() + interval '2 days 12 hours' FROM re_visits WHERE id = vis) THEN 'ok' ELSE 'NO' END);

  -- 4. Lease: accepted, paid in the app (escrow), keys, rent, notice, check-out, deposit
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := re_answer_application(app, true, 'Bienvenue', NULL);
  deal := (j->>'deal_id')::uuid;
  out := out || jsonb_build_object('deal_amounts', CASE WHEN (SELECT advance_amount = 450000 AND deposit_amount = 300000 AND commission_pct = 3 FROM re_deals WHERE id = deal) THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM re_pay_deal(deal); out := out || '{"host_pays":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"host_pays":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM re_deal_detail(deal); out := out || '{"stranger_reads_deal":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_reads_deal":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = TE);
  PERFORM re_pay_deal(deal);
  PERFORM re_pay_deal(deal);
  b1 := (SELECT balance FROM wallets WHERE user_id = TE);
  out := out || jsonb_build_object('paid_once', CASE WHEN b0 - b1 = 750000 THEN 'ok' ELSE 'NO(' || (b0 - b1) || ')' END,
    'escrow_held', CASE WHEN (SELECT escrow_held = 450000 AND deposit_held = 300000 AND status = 'paid' FROM re_deals WHERE id = deal) THEN 'ok' ELSE 'NO' END,
    'listing_paused', CASE WHEN (SELECT status FROM re_listings WHERE id = lid) = 'paused' THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  BEGIN PERFORM re_confirm_entry(deal); out := out || '{"host_releases_self":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"host_releases_self":"ok"}'; END;
  BEGIN PERFORM re_save_inspection(deal, 'move_in', jsonb_build_object('photos', jsonb_build_array('https://evil.example/p.jpg'))); out := out || '{"inspection_foreign_photo":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"inspection_foreign_photo":"ok"}'; END;
  PERFORM re_save_inspection(deal, 'move_in', jsonb_build_object('rooms', '[{"name":"Salon","state":"bon"}]'::jsonb, 'meters', '{"eau":"1234"}'::jsonb, 'keys_count', 3, 'photos', jsonb_build_array(base || OW || '/in.jpg')));
  bo := (SELECT balance FROM wallets WHERE user_id = OW);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  PERFORM re_sign_inspection(deal, 'move_in', true, NULL);
  PERFORM re_confirm_entry(deal);
  out := out || jsonb_build_object('owner_paid_minus_comm', CASE WHEN (SELECT balance FROM wallets WHERE user_id = OW) - bo = 450000 - 13500 THEN 'ok' ELSE 'NO(' || ((SELECT balance FROM wallets WHERE user_id = OW) - bo) || ')' END,
    'lease_active', CASE WHEN (SELECT status = 'active' AND escrow_held = 0 AND deposit_held = 300000 AND next_rent_due = start_date + interval '3 months' FROM re_deals WHERE id = deal) THEN 'ok' ELSE 'NO' END,
    'listing_rented', CASE WHEN (SELECT status FROM re_listings WHERE id = lid) = 'rented' THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM re_pay_rent(deal); out := out || '{"rent_too_early":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"rent_too_early":"ok"}'; END;
  UPDATE re_deals SET next_rent_due = current_date WHERE id = deal;
  bo := (SELECT balance FROM wallets WHERE user_id = OW);
  j := re_pay_rent(deal);
  out := out || jsonb_build_object('rent_paid', CASE WHEN (SELECT balance FROM wallets WHERE user_id = OW) - bo = 145500 AND EXISTS (SELECT 1 FROM re_rent_payments WHERE deal_id = deal AND period = current_date) THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM re_give_notice(deal, current_date + 10); out := out || '{"short_notice":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"short_notice":"ok"}'; END;
  PERFORM re_give_notice(deal, current_date + 31);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  BEGIN PERFORM re_propose_deposit_return(deal, 50000, 'Peinture du salon abîmée'); out := out || '{"withhold_needs_report":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"withhold_needs_report":"ok"}'; END;
  BEGIN PERFORM re_propose_deposit_return(deal, 400000, 'Tout garder pour moi ok'); out := out || '{"withhold_over_deposit":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"withhold_over_deposit":"ok"}'; END;
  PERFORM re_save_inspection(deal, 'move_out', jsonb_build_object('rooms', '[{"name":"Salon","state":"murs tachés"}]'::jsonb, 'keys_count', 3));
  -- a retention needs the repair invoice and never exceeds it
  BEGIN PERFORM re_propose_deposit_return(deal, 50000, 'Peinture du salon abîmée'); out := out || '{"withhold_needs_invoice":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"withhold_needs_invoice":"ok"}'; END;
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('repair-invoices', OW || '/re-' || deal || '/facture.pdf', OW);
  BEGIN PERFORM re_propose_deposit_return(deal, 50000, 'Peinture du salon abîmée', OW || '/re-' || deal || '/facture.pdf', 40000); out := out || '{"withhold_capped_by_invoice":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"withhold_capped_by_invoice":"ok"}'; END;
  PERFORM re_propose_deposit_return(deal, 50000, 'Peinture du salon abîmée', OW || '/re-' || deal || '/facture.pdf', 50000);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = TE);
  PERFORM re_answer_deposit_return(deal, true, NULL);
  out := out || jsonb_build_object('deposit_returned', CASE WHEN (SELECT balance FROM wallets WHERE user_id = TE) - b0 = 250000 AND (SELECT status = 'completed' AND deposit_held = 0 FROM re_deals WHERE id = deal) THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM re_answer_deposit_return(deal, true, NULL); out := out || '{"no_double_deposit":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"no_double_deposit":"ok"}'; END;

  -- 5. Agency with an agent; short stay; dates; dispute decided by MIYASHI
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  j := re_save_agency('{"name":"Immo Lomé Conseil","city":"Lomé","description":"Agence sérieuse, écrivez à contact@immo.tg","license_number":"RCCM-1","services":["location","gestion_locative","hack"]}'::jsonb);
  agc := (j->>'id')::uuid;
  out := out || jsonb_build_object('agency_pending_masked', CASE WHEN j->>'status' = 'pending' AND (j->>'masked')::boolean AND (SELECT services FROM re_agencies WHERE id = agc) = ARRAY['gestion_locative','location'] THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  BEGIN PERFORM re_agency_invite('agent'); out := out || '{"invite_before_approval":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"invite_before_approval":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal2')::text, true);
  PERFORM re_admin_review_agency(agc, 'approved', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  code := re_agency_invite('agent')->>'code';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', AG, 'role','authenticated')::text, true);
  PERFORM re_join_agency(code);
  BEGIN PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true); PERFORM re_join_agency(code); out := out || '{"code_reuse":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"code_reuse":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', AG, 'role','authenticated')::text, true);
  j := re_save_listing(jsonb_build_object('transaction','short_stay','property_type','apartment','title','Appartement meublé vue mer','description','Appartement meublé avec climatisation, wifi et gardien, à deux pas de la plage.',
    'city','Lomé','district','Baguida','price',25000,'price_period','night','min_stay_nights',2,'max_guests',4,'agency_id', agc,
    'photos', jsonb_build_array(base || AG || '/s1.jpg', base || AG || '/s2.jpg', base || AG || '/s3.jpg')));
  lid3 := (j->>'id')::uuid;
  out := out || jsonb_build_object('agency_listing_published', CASE WHEN j->>'status' = 'published' AND (SELECT agent_id FROM re_listings WHERE id = lid3) = AG THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  BEGIN PERFORM re_apply(lid3, jsonb_build_object('start_date', current_date + 10, 'end_date', current_date + 11)); out := out || '{"min_stay":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"min_stay":"ok"}'; END;
  app := (re_apply(lid3, jsonb_build_object('start_date', current_date + 10, 'end_date', current_date + 13, 'occupants', 2))->>'id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', AG, 'role','authenticated')::text, true);
  deal := (re_answer_application(app, true, NULL, NULL)->>'deal_id')::uuid;
  out := out || jsonb_build_object('stay_payee_is_agency', CASE WHEN (SELECT host_id = XX AND stay_amount = 75000 FROM re_deals WHERE id = deal) THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true);
  BEGIN PERFORM re_apply(lid3, jsonb_build_object('start_date', current_date + 11, 'end_date', current_date + 14));
    PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
    PERFORM re_pay_deal(deal);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true);
    PERFORM re_apply(lid3, jsonb_build_object('start_date', current_date + 12, 'end_date', current_date + 15));
    out := out || '{"dates_overlap":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"dates_overlap":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  PERFORM re_pay_deal(deal);
  PERFORM re_open_dispute(deal, 'Le logement ne correspond pas aux photos');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', A, 'role','authenticated','aal','aal2')::text, true);
  BEGIN PERFORM re_admin_resolve_deal(deal, 50000, 50000, 'Partage'); out := out || '{"resolve_sum_checked":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"resolve_sum_checked":"ok"}'; END;
  b0 := (SELECT balance FROM wallets WHERE user_id = TE); bo := (SELECT balance FROM wallets WHERE user_id = XX);
  PERFORM re_admin_resolve_deal(deal, 45000, 30000, 'Photos trompeuses : remboursement partiel');
  out := out || jsonb_build_object('dispute_split', CASE WHEN (SELECT balance FROM wallets WHERE user_id = TE) - b0 = 45000 AND (SELECT balance FROM wallets WHERE user_id = XX) - bo = 29100 THEN 'ok' ELSE 'NO' END);

  -- 6. Sale: 10 % deposit in escrow, both sides confirm the deed
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := re_save_listing(jsonb_build_object('transaction','sale','property_type','land','title','Terrain 600 m² titré à Adidogomé','description','Terrain plat avec titre foncier, quartier loti, accès route bitumée et électricité.',
    'city','Lomé','district','Adidogomé','price',15000000,'land_m2',600,'title_document','titre_foncier'));
  lid := (j->>'id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  BEGIN PERFORM re_apply(lid, '{}'::jsonb); out := out || '{"offer_needs_amount":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"offer_needs_amount":"ok"}'; END;
  app := (re_apply(lid, '{"offer_amount":14000000}'::jsonb)->>'id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  deal := (re_answer_application(app, true, NULL, NULL)->>'deal_id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  BEGIN PERFORM re_pay_deal(deal); out := out || '{"no_money_refused":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"no_money_refused":"ok"}'; END;
  UPDATE wallets SET balance = balance + 1400000 WHERE user_id = TE;
  PERFORM re_pay_deal(deal);
  j := re_confirm_entry(deal);
  out := out || jsonb_build_object('sale_waits_other', CASE WHEN (j->>'waiting_other')::boolean AND (SELECT status FROM re_deals WHERE id = deal) = 'paid' THEN 'ok' ELSE 'NO' END);
  bo := (SELECT balance FROM wallets WHERE user_id = OW);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM re_confirm_entry(deal);
  out := out || jsonb_build_object('sale_paid', CASE WHEN (SELECT balance FROM wallets WHERE user_id = OW) - bo = 1400000 - 14000 AND (SELECT status FROM re_listings WHERE id = lid) = 'sold' THEN 'ok' ELSE 'NO' END);

  -- 7. Reports: a request for money outside the app pauses the listing; RLS hides other people's data
  PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true);
  PERFORM re_report(lid2, 'arnaque', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  PERFORM re_report(lid3, 'demande_argent_hors_app', 'Il veut un dépôt en espèces');
  out := out || jsonb_build_object('report_pauses', CASE WHEN (SELECT status FROM re_listings WHERE id = lid3) = 'pending' THEN 'ok' ELSE 'NO' END);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', NV, 'role','authenticated')::text, true);
  out := out || jsonb_build_object('rls_deals_hidden', CASE WHEN (SELECT count(*) FROM re_deals WHERE tenant_id = TE) = 0 THEN 'ok' ELSE 'NO' END,
    'rls_listing_hidden', CASE WHEN (SELECT count(*) FROM re_listings WHERE owner_id = OW) = 0 THEN 'ok' ELSE 'NO' END);
  BEGIN UPDATE re_listings SET price = 1 WHERE owner_id = NV; EXCEPTION WHEN others THEN NULL; END;
  BEGIN INSERT INTO re_favorites (user_id, listing_id) VALUES (NV, lid2); EXCEPTION WHEN others THEN NULL; END;
  RESET ROLE;
  out := out || jsonb_build_object('direct_write_blocked', CASE WHEN (SELECT price FROM re_listings WHERE id = lid2) = 200000 AND NOT EXISTS (SELECT 1 FROM re_favorites WHERE user_id = NV) THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', TE, 'role','authenticated')::text, true);
  j := re_seeker_space();
  out := out || jsonb_build_object('seeker_space', CASE WHEN jsonb_array_length(j->'deals') = 3 AND jsonb_array_length(j->'favorites') = 1 AND (j->>'rent_paid_year')::numeric = 150000 THEN 'ok' ELSE 'NO(' || left(j::text, 200) || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  j := re_owner_space();
  out := out || jsonb_build_object('agency_space', CASE WHEN (j->'agency'->>'is_owner')::boolean AND jsonb_array_length(j->'agency'->'members') = 1 AND jsonb_array_length(j->'listings') = 1 THEN 'ok' ELSE 'NO(' || left(j::text, 300) || ')' END);
  out := out || jsonb_build_object('daily_runs', CASE WHEN re_daily() ? 'reminders' THEN 'ok' ELSE 'NO' END,
    'ledger_unbalanced', (SELECT count(*) FROM (SELECT txn_id FROM ledger_entries le JOIN wallet_transactions w ON w.id = le.txn_id
      WHERE w.user_id IN (OW, TE, AG, XX, NV) GROUP BY txn_id HAVING sum(COALESCE(debit,0)) <> sum(COALESCE(credit,0))) z));
  RAISE EXCEPTION 'RESULT %', out;
END $t$;
