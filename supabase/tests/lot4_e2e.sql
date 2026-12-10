-- Lot 4: plans and listing limits, business pages, assistant routing and quota, hotel stays,
-- property visits, drop-off tickets, till, field agents, everyday payments, shopping list.
-- One transaction, always rolled back by the final RAISE. Any "=NO" in the result is a failure.
DO $$
DECLARE sel uuid := gen_random_uuid(); bu uuid := gen_random_uuid(); pv uuid := gen_random_uuid(); ag uuid := gen_random_uuid(); mc uuid := gen_random_uuid();
  adm uuid; pr uuid; room uuid; prop uuid; st uuid; bk uuid; conv uuid; r jsonb; v numeric; n int; t text; code text; bill uuid; msg text; log text := '';
BEGIN
  -- These checks cover the escrow mode (the MVP pays sellers directly; see lot5 for that mode).
  UPDATE platform_settings SET value = 'true' WHERE key = 'escrow_enabled';
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (sel, 'l4s_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (bu,  'l4b_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (pv,  'l4p_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (ag,  'l4a_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (mc,  'l4m_t@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  SELECT user_id INTO adm FROM user_roles WHERE role = 'admin' LIMIT 1;
  INSERT INTO user_roles (user_id, role) VALUES (sel, 'seller'), (pv, 'provider');
  INSERT INTO shops (owner_id, slug, name, city, lat, lng) VALUES (sel, 'l4-shop', 'Épicerie L4', 'Lomé', 6.1319, 1.2228);
  INSERT INTO products (seller_id, title, price, stock, is_active, location) VALUES (sel, 'Riz parfumé 5 kg zqtestl4', 4500, 10, true, 'Lomé') RETURNING id INTO pr;
  UPDATE wallets SET balance = 300000 WHERE user_id IN (sel, bu);

  -- Plans: Free by default, listing limit, paid plan from the wallet, change of plan with credit
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  log := log || ' free_default=' || CASE WHEN (current_plan(sel)).id = 'gratuit' THEN 'ok' ELSE 'NO' END;
  INSERT INTO products (seller_id, title, price, stock, is_active) SELECT sel, 'Article ' || g, 100, 1, true FROM generate_series(2, 30) g;
  BEGIN INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'De trop', 100, 1, true); log := log || ' free_limit=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' free_limit=ok'; END;
  r := subscribe_plan('pro', 1);
  log := log || ' pro_paid=' || CASE WHEN (r->>'charged')::numeric = 2500 AND (SELECT balance FROM wallets WHERE user_id = sel) = 297500 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' pro_now=' || CASE WHEN (current_plan(sel)).id = 'pro' THEN 'ok' ELSE 'NO' END;
  BEGIN INSERT INTO products (seller_id, title, price, stock, is_active) VALUES (sel, 'Avec Pro', 100, 1, true); log := log || ' pro_limit=ok';
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT; log := log || ' pro_limit=NO(' || msg || ')'; END;
  r := subscribe_plan('business', 1);
  log := log || ' upgrade_credit=' || CASE WHEN (r->>'credit')::numeric BETWEEN 2400 AND 2500 AND (r->>'charged')::numeric = 9900 - (r->>'credit')::numeric THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' one_plan=' || CASE WHEN (SELECT count(*) FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = sel AND s.status = 'active' AND p.kind = 'plan') = 1 THEN 'ok' ELSE 'NO' END;
  log := log || ' business_ai=' || CASE WHEN (my_plan()->>'ai_quota')::int = 300 THEN 'ok' ELSE 'NO' END;
  log := log || ' ledger_sub=' || CASE WHEN EXISTS (SELECT 1 FROM ledger_entries l JOIN wallet_transactions w ON w.id = l.txn_id WHERE w.user_id = sel AND w.type = 'subscription' AND l.account = 'platform_revenue') THEN 'ok' ELSE 'NO' END;

  -- Business page: trade, sections, contacts refused, no self-verification
  SET LOCAL ROLE authenticated;
  UPDATE shops SET business_type = 'restaurant', tagline = 'Cuisine togolaise', sections = '[{"type":"about","title":"Notre histoire","text":"Depuis 2010 à Bè."},{"type":"faq","items":[{"q":"Livrez-vous ?","a":"Oui, dans tout Lomé."}]}]' WHERE owner_id = sel;
  log := log || ' page_saved=' || CASE WHEN (SELECT business_type FROM shops WHERE owner_id = sel) = 'restaurant' THEN 'ok' ELSE 'NO' END;
  BEGIN UPDATE shops SET sections = '[{"type":"about","text":"Appelez le 90 12 34 56"}]' WHERE owner_id = sel; log := log || ' page_contacts=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' page_contacts=ok'; END;
  BEGIN UPDATE shops SET verified_onsite_at = now() WHERE owner_id = sel; log := log || ' self_verify=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' self_verify=ok'; END;
  RESET ROLE;

  -- Assistant: routed when on, paused when the owner writes, quota counted, customers cannot fake it
  INSERT INTO shop_assistants (owner_id, enabled) VALUES (sel, true);
  INSERT INTO conversations (participant_1, participant_2) VALUES (bu, sel) RETURNING id INTO conv;
  SELECT count(*) INTO n FROM net.http_request_queue;
  INSERT INTO messages (conversation_id, sender_id, receiver_id, content) VALUES (conv, bu, sel, 'Vous avez du riz ?');
  log := log || ' assistant_called=' || CASE WHEN (SELECT count(*) FROM net.http_request_queue) = n + 1 THEN 'ok' ELSE 'NO' END;
  INSERT INTO messages (conversation_id, sender_id, receiver_id, content) VALUES (conv, sel, bu, 'Oui, je m''en occupe');
  log := log || ' owner_pauses=' || CASE WHEN (SELECT assistant_paused_until FROM conversations WHERE id = conv) > now() THEN 'ok' ELSE 'NO' END;
  SELECT count(*) INTO n FROM net.http_request_queue;
  INSERT INTO messages (conversation_id, sender_id, receiver_id, content) VALUES (conv, bu, sel, 'Merci');
  log := log || ' paused_no_call=' || CASE WHEN (SELECT count(*) FROM net.http_request_queue) = n THEN 'ok' ELSE 'NO' END;
  log := log || ' quota_take=' || CASE WHEN take_assistant_reply(sel) THEN 'ok' ELSE 'NO' END;
  log := log || ' quota_counted=' || CASE WHEN (SELECT replies FROM assistant_usage WHERE owner_id = sel) = 1 THEN 'ok' ELSE 'NO' END;
  log := log || ' no_quota_free=' || CASE WHEN NOT take_assistant_reply(bu) THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO messages (conversation_id, sender_id, receiver_id, content, is_ai) VALUES (conv, bu, sel, 'faux', true);
  RESET ROLE;
  log := log || ' no_fake_ai=' || CASE WHEN NOT (SELECT is_ai FROM messages WHERE conversation_id = conv AND content = 'faux') THEN 'ok' ELSE 'NO' END;

  -- Hotel: availability, booking paid in escrow, full house refused, cancellation refunded
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pv, 'role','authenticated')::text, true);
  INSERT INTO services (provider_id, title, price, price_type, is_active, kind, units, capacity) VALUES (pv, 'Chambre double', 20000, 'fixed', true, 'room', 1, 2) RETURNING id INTO room;
  INSERT INTO services (provider_id, title, price, price_type, is_active, kind, attrs) VALUES (pv, 'Appartement 3 pièces Bè', 150000, 'fixed', true, 'property', '{"transaction":"location","rooms":3}') RETURNING id INTO prop;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  log := log || ' room_free=' || CASE WHEN room_availability(room, current_date + 5, current_date + 7) = 1 THEN 'ok' ELSE 'NO' END;
  SELECT balance INTO v FROM wallets WHERE user_id = bu;
  r := book_stay(room, current_date + 5, current_date + 7, 2, 'Arrivée tard');
  st := (r->>'stay_id')::uuid;
  log := log || ' stay_paid=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v - 40000 AND EXISTS (SELECT 1 FROM escrow_transactions WHERE order_id = (r->>'order_id')::uuid AND status = 'held') THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' room_full=' || CASE WHEN room_availability(room, current_date + 6, current_date + 8) = 0 THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM book_stay(room, current_date + 6, current_date + 8, 1); log := log || ' overbook=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' overbook=ok'; END;
  BEGIN PERFORM book_stay(room, current_date + 10, current_date + 11, 3); log := log || ' capacity=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' capacity=ok'; END;
  PERFORM cancel_stay(st);
  log := log || ' stay_refunded=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v AND (SELECT status FROM stays WHERE id = st) = 'cancelled' THEN 'ok' ELSE 'NO(' || (SELECT balance FROM wallets WHERE user_id = bu) || ')' END;
  log := log || ' room_free_again=' || CASE WHEN room_availability(room, current_date + 5, current_date + 7) = 1 THEN 'ok' ELSE 'NO' END;

  -- Real estate visit: requested by the client, confirmed by the owner
  bk := request_visit(prop, now() + interval '2 days', 'Samedi matin si possible');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pv, 'role','authenticated')::text, true);
  PERFORM answer_visit(bk, true);
  log := log || ' visit=' || CASE WHEN (SELECT status FROM bookings WHERE id = bk) = 'confirmed' THEN 'ok' ELSE 'NO' END;

  -- Drop-off ticket: created at the counter, public tracking, follow and "ready" notification
  r := create_ticket('[{"label":"Chemise","qty":3,"unit_price":500},{"label":"Costume","qty":1,"unit_price":3000}]'::jsonb, 'Kossi', now() + interval '2 days');
  code := r->>'code';
  log := log || ' ticket_total=' || CASE WHEN (r->>'total')::numeric = 4500 AND length(code) = 6 THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  log := log || ' ticket_public=' || CASE WHEN track_ticket(lower(code))->>'status' = 'received' AND track_ticket(code)->'shop' IS NOT NULL THEN 'ok' ELSE 'NO' END;
  PERFORM follow_ticket(code);
  BEGIN PERFORM set_ticket_status((r->>'id')::uuid, 'ready'); log := log || ' ticket_owner_only=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' ticket_owner_only=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pv, 'role','authenticated')::text, true);
  PERFORM set_ticket_status((r->>'id')::uuid, 'ready', true);
  log := log || ' ticket_ready_notified=' || CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = bu AND title LIKE 'C''est prêt%') THEN 'ok' ELSE 'NO' END;

  -- Till (no cash): the customer pays the seller's QR in the app, the sale is linked to that payment
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  UPDATE wallets SET balance = balance + 20000 WHERE user_id = bu;
  PERFORM wallet_pay_merchant(sel, 9125, 'caisse');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sel, 'role','authenticated')::text, true);
  BEGIN PERFORM pos_sale(jsonb_build_array(jsonb_build_object('label', 'x', 'qty', 1, 'unit_price', 100)), 'cash'); log := log || ' pos_cash_refused=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' pos_cash_refused=ok'; END;
  r := pos_sale(jsonb_build_array(jsonb_build_object('product_id', pr, 'qty', 2), jsonb_build_object('label', 'Sachet d''eau', 'qty', 5, 'unit_price', 25)), 'app', 'off-1', NULL, NULL,
                (till_find_payment(9125)->>'ref')::uuid);
  log := log || ' pos_total=' || CASE WHEN (r->>'total')::numeric = 9125 THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  log := log || ' pos_stock=' || CASE WHEN (SELECT stock FROM products WHERE id = pr) = 8 THEN 'ok' ELSE 'NO' END;
  log := log || ' pos_idempotent=' || CASE WHEN (pos_sale(jsonb_build_array(jsonb_build_object('product_id', pr, 'qty', 2)), 'app', 'off-1')->>'duplicate')::boolean
    AND (SELECT stock FROM products WHERE id = pr) = 8 THEN 'ok' ELSE 'NO' END;
  log := log || ' receipt=' || CASE WHEN (get_receipt(r->>'receipt_code')->>'total')::numeric = 9125 THEN 'ok' ELSE 'NO' END;
  log := log || ' pos_summary=' || CASE WHEN (pos_summary()->>'total')::numeric = 9125 AND (pos_summary()->'by_method'->>'app')::numeric = 9125 THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  BEGIN PERFORM pos_sale(jsonb_build_array(jsonb_build_object('label','x','qty',1,'unit_price',1)), 'app', NULL, NULL, sel); log := log || ' pos_other_shop=NO';
  EXCEPTION WHEN OTHERS THEN log := log || ' pos_other_shop=ok'; END;

  -- Field agent: applies, approved, invites a merchant who claims the page; bonus at first sale
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ag, 'role','authenticated')::text, true);
  PERFORM apply_field_agent('Bè, Lomé', 'Je connais tous les commerçants du quartier');
  BEGIN PERFORM agent_invite_merchant('Pressing Akwaba', 'pressing', 'Lomé'); log := log || ' agent_pending=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' agent_pending=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', adm, 'role','authenticated','aal','aal2')::text, true);
  PERFORM review_field_agent(ag, 'approved');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ag, 'role','authenticated')::text, true);
  code := agent_invite_merchant('Pressing Akwaba', 'pressing', 'Lomé') ->> 'code';
  log := log || ' invite_info=' || CASE WHEN merchant_invite_info(code)->>'business_name' = 'Pressing Akwaba' THEN 'ok' ELSE 'NO' END;
  PERFORM verify_shop_onsite((SELECT id FROM shops WHERE owner_id = sel));
  log := log || ' onsite_badge=' || CASE WHEN (SELECT verified_onsite_by FROM shops WHERE owner_id = sel) = ag THEN 'ok' ELSE 'NO' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', mc, 'role','authenticated')::text, true);
  r := claim_merchant_invite(code);
  log := log || ' claimed=' || CASE WHEN (SELECT business_type FROM shops WHERE owner_id = mc) = 'pressing' AND has_role(mc, 'provider') THEN 'ok' ELSE 'NO(' || r::text || ')' END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  BEGIN PERFORM claim_merchant_invite(code); log := log || ' claim_once=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' claim_once=ok'; END;

  -- Everyday payments: paid from the wallet, settled with a receipt, or refunded
  SELECT balance INTO v FROM wallets WHERE user_id = bu;
  bill := pay_bill((SELECT id FROM bill_providers WHERE name LIKE 'CEET%'), '0123456789', 5000);
  log := log || ' bill_paid=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v - 5000 THEN 'ok' ELSE 'NO' END;
  BEGIN PERFORM pay_bill((SELECT id FROM bill_providers WHERE name LIKE 'CEET%'), '0123456789', 50); log := log || ' bill_min=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' bill_min=ok'; END;
  BEGIN PERFORM settle_bill(bill, true, 'X'); log := log || ' settle_admin=NO'; EXCEPTION WHEN OTHERS THEN log := log || ' settle_admin=ok'; END;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', adm, 'role','authenticated','aal','aal2')::text, true);
  PERFORM settle_bill(bill, false, 'Compteur inconnu');
  log := log || ' bill_refunded=' || CASE WHEN (SELECT balance FROM wallets WHERE user_id = bu) = v AND (SELECT status FROM bill_payments WHERE id = bill) = 'failed' THEN 'ok' ELSE 'NO' END;

  -- Shopping list: cheapest nearby offer, verified market price only
  UPDATE market_prices SET verified = true WHERE label = 'Riz' AND city = 'Lomé';
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', bu, 'role','authenticated')::text, true);
  r := compare_basket(ARRAY['zqtestl4', 'riz', 'zzzz'], 6.135, 1.225, NULL);
  log := log || ' basket_offer=' || CASE WHEN r->0->'offers'->0->>'product_id' = pr::text AND (r->0->'offers'->0->>'price')::numeric = 4500 THEN 'ok' ELSE 'NO(' || left(r::text, 200) || ')' END;
  log := log || ' basket_ref=' || CASE WHEN (r->1->'ref'->>'price')::numeric > 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' basket_empty=' || CASE WHEN jsonb_array_length(r->2->'offers') = 0 THEN 'ok' ELSE 'NO' END;

  -- MIYASHI links (order links from the assistant) are not mistaken for phone numbers
  log := log || ' own_link_kept=' || CASE WHEN (mask_contacts('https://miyashiafrica-hub.vercel.app/checkout?product=8a1c75cd-f7bb-4bd3-b2b0-1234567890ab&qty=2')).hits = 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' phone_still_masked=' || CASE WHEN (mask_contacts('https://miyashiafrica-hub.vercel.app/b/x et 90 12 34 56')).hits = 1 THEN 'ok' ELSE 'NO' END;
  log := log || ' ledger_balanced=' || CASE WHEN (SELECT sum(debit) = sum(credit) FROM ledger_entries) THEN 'true' ELSE 'false' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
