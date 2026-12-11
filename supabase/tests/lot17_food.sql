-- Lot 17: restaurants. Setup and publishing rules, take-away with pickup code, dish of the day portions, table order paid at the
-- end in the app, delivery by a MIYASHI courier (handover by agent code, customer's code at the door), cancellations and refunds,
-- booking deposit deducted from the bill, meal pass, catering escrow, unanswered orders, access rules. Rolled back.
DO $t$
DECLARE OW uuid := gen_random_uuid(); CU uuid := gen_random_uuid(); PO uuid := gen_random_uuid(); KI uuid := gen_random_uuid(); DV uuid := gen_random_uuid(); XX uuid := gen_random_uuid();
  out jsonb := '{}'; j jsonb; pl uuid; cat uuid; i1 uuid; i2 uuid; i3 uuid; sp uuid; o uuid; o2 uuid; code text; b0 numeric; b1 numeric; bo0 numeric; bo1 numeric;
  pass uuid; pw uuid; rid uuid; cid uuid; did uuid; pid uuid; hours jsonb; n int; base text := 'https://decycxufopbagjdpejul.supabase.co/storage/v1/object/public/product-media/';
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at, is_anonymous) VALUES
    (OW, 'l17fd_ow@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (CU, 'l17fd_cu@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (PO, 'l17fd_po@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (KI, 'l17fd_ki@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (DV, 'l17fd_dv@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false),
    (XX, 'l17fd_xx@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now(), false);
  INSERT INTO wallets (user_id) VALUES (OW), (CU), (PO), (KI), (DV), (XX) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = 200000 WHERE user_id = CU;
  INSERT INTO user_roles (user_id, role) VALUES (DV, 'driver'), (OW, 'restaurateur');
  INSERT INTO driver_profiles (user_id, zone, vehicle_type, license_number, is_available, photo_url) VALUES (DV, 'Lomé', 'moto', 'F17', true, 'https://t.supabase.co/storage/v1/object/public/avatars/t/p.jpg');
  hours := (SELECT jsonb_object_agg(d::text, jsonb_build_array(jsonb_build_array('00:00', '23:59'))) FROM generate_series(0, 6) d);

  -- 1. Setup and publishing
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := food_save_place(jsonb_build_object('name', 'Chez Tantie Ama', 'kind', 'maquis', 'city', 'Lomé', 'district', 'Bè', 'address', 'Rue du marché de Bè',
    'country', 'TG', 'lat', 6.1319, 'lng', 1.2228, 'modes', jsonb_build_array('sur_place','emporter','livraison'), 'opening_hours', hours,
    'cuisines', jsonb_build_array('togolaise','grillades'), 'takes_reservations', true, 'reservation_deposit', 2000, 'does_catering', true,
    'loyalty_every', 3, 'loyalty_value', 1500, 'allow_pay_later', true));
  pl := (j->>'id')::uuid;
  out := out || jsonb_build_object('draft_first', CASE WHEN j->>'status' = 'draft' AND j->>'slug' = 'chez-tantie-ama' THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  BEGIN PERFORM food_save_place(jsonb_build_object('id', pl, 'status', 'published')); out := out || '{"three_dishes_needed":"NO"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('three_dishes_needed', CASE WHEN SQLERRM LIKE '%3 plats%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  BEGIN PERFORM food_save_place(jsonb_build_object('id', pl, 'logo_url', 'https://evil.example/logo.png')); out := out || '{"foreign_photo":"NO"}';
  EXCEPTION WHEN others THEN out := out || '{"foreign_photo":"ok"}'; END;
  cat := food_save_category(pl, 'Plats');
  i1 := food_save_item(jsonb_build_object('place_id', pl, 'category_id', cat, 'name', 'Poisson braisé', 'price', 3000, 'photo_url', base || OW || '/p.jpg',
    'options', jsonb_build_array(jsonb_build_object('name', 'Accompagnement', 'required', true, 'max', 1, 'choices',
      jsonb_build_array(jsonb_build_object('label', 'Attiéké', 'price', 0), jsonb_build_object('label', 'Akoumé', 'price', 0), jsonb_build_object('label', 'Alloco', 'price', 500)))),
    'tags', jsonb_build_array('maison','inconnu'), 'spicy', 2));
  i2 := food_save_item(jsonb_build_object('place_id', pl, 'category_id', cat, 'name', 'Riz sauce arachide', 'price', 1500, 'daily_limit', 5));
  i3 := food_save_item(jsonb_build_object('place_id', pl, 'name', 'Bissap glacé', 'price', 500));
  j := food_save_place(jsonb_build_object('id', pl, 'status', 'published'));
  out := out || jsonb_build_object('published', CASE WHEN j->>'status' = 'published' THEN 'ok' ELSE 'NO' END,
    'unknown_tag_dropped', CASE WHEN (SELECT tags FROM food_items WHERE id = i1) = ARRAY['maison'] THEN 'ok' ELSE 'NO' END);
  code := food_invite(pl, 'kitchen');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', KI, 'role','authenticated')::text, true);
  j := food_join(code);
  out := out || jsonb_build_object('staff_joined', CASE WHEN j->>'role' = 'kitchen' THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM food_save_item(jsonb_build_object('place_id', pl, 'name', 'Intrus', 'price', 100)); out := out || '{"kitchen_cannot_edit_menu":"NO"}';
  EXCEPTION WHEN others THEN out := out || '{"kitchen_cannot_edit_menu":"ok"}'; END;

  -- public reading: no phone, menu and open status
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  j := food_place_public('chez-tantie-ama');
  out := out || jsonb_build_object('public_page', CASE WHEN (j->>'is_open')::boolean AND jsonb_array_length(j->'items') = 3 AND NOT (j::text ~* 'phone') THEN 'ok' ELSE 'NO(' || left(j::text, 300) || ')' END,
    'search_finds', CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(food_search(jsonb_build_object('q', 'braisé', 'city', 'Lomé'))) x WHERE x->>'id' = pl::text) THEN 'ok' ELSE 'NO' END);

  -- 2. Take-away: options priced, required option, pickup code
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  BEGIN PERFORM food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 1))));
    out := out || '{"required_option":"NO"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('required_option', CASE WHEN SQLERRM LIKE '%Accompagnement%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  j := food_quote(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 2, 'options', jsonb_build_array(jsonb_build_object('group','Accompagnement','label','Alloco'))))));
  out := out || jsonb_build_object('quote_with_option', CASE WHEN (j->>'subtotal')::numeric = 7000 THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  b0 := (SELECT balance FROM wallets WHERE user_id = CU); bo0 := (SELECT balance FROM wallets WHERE user_id = OW);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(
    jsonb_build_object('item_id', i1, 'qty', 2, 'options', jsonb_build_array(jsonb_build_object('group','Accompagnement','label','Alloco'))), jsonb_build_object('item_id', i3, 'qty', 1))));
  o := (j->>'order_id')::uuid;
  out := out || jsonb_build_object('paid_in_app', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 - 7500 AND j->>'payment_status' = 'held' THEN 'ok' ELSE 'NO' END,
    'staff_told', CASE WHEN EXISTS (SELECT 1 FROM notifications WHERE user_id = KI AND data->>'place_id' = pl::text) THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM food_update_order(o, 'accept'); out := out || '{"stranger_cannot_accept":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"stranger_cannot_accept":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', KI, 'role','authenticated')::text, true);
  PERFORM food_update_order(o, 'accept'); PERFORM food_update_order(o, 'preparing'); PERFORM food_update_order(o, 'ready');
  j := food_collect(o, '99999');
  out := out || jsonb_build_object('wrong_code', CASE WHEN (j->>'success')::boolean = false THEN 'ok' ELSE 'NO' END);
  j := food_collect(o, (SELECT pickup_code FROM food_orders WHERE id = o));
  bo1 := (SELECT balance FROM wallets WHERE user_id = OW);
  out := out || jsonb_build_object('collected_paid_owner', CASE WHEN (SELECT status FROM food_orders WHERE id = o) = 'completed' AND bo1 - bo0 = 7500 - round(7500 * 0.05) THEN 'ok' ELSE 'NO(' || (bo1 - bo0) || ')' END,
    'stamp', CASE WHEN (SELECT stamps FROM food_loyalty WHERE place_id = pl AND user_id = CU) = 1 THEN 'ok' ELSE 'NO' END);

  -- 3. Dish of the day with limited portions; daily limit of a dish
  PERFORM set_config('request.jwt.claims', json_build_object('sub', KI, 'role','authenticated')::text, true);
  sp := food_save_special(jsonb_build_object('place_id', pl, 'name', 'Fufu sauce graine', 'price', 2000, 'old_price', 2500, 'portions', 2));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  BEGIN PERFORM food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('special_id', sp, 'qty', 3))));
    out := out || '{"portions_limit":"NO"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('portions_limit', CASE WHEN SQLERRM LIKE '%portion%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('special_id', sp, 'qty', 2))));
  o2 := (j->>'order_id')::uuid;
  out := out || jsonb_build_object('special_sold_out', CASE WHEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(food_specials_today('{"city":"Lomé"}')) x WHERE x->>'id' = sp::text) THEN 'ok' ELSE 'NO' END);
  -- customer cancels before acceptance: refunded, portions back
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  PERFORM food_customer_action(o2, 'cancel');
  out := out || jsonb_build_object('cancel_refund', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 + 4000 AND (SELECT sold FROM food_specials WHERE id = sp) = 0 THEN 'ok' ELSE 'NO' END);
  BEGIN PERFORM food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('item_id', i2, 'qty', 6))));
    out := out || '{"daily_limit":"NO"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('daily_limit', CASE WHEN SQLERRM LIKE '%aujourd%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', PO, 'role','authenticated')::text, true);
  BEGIN PERFORM food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('item_id', i3, 'qty', 1))));
    out := out || '{"empty_wallet":"NO"}'; EXCEPTION WHEN others THEN out := out || jsonb_build_object('empty_wallet', CASE WHEN SQLERRM LIKE 'Solde insuffisant%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;

  -- 4. Table order paid at the end, in the app (never cash)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  BEGIN PERFORM food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'pay_later', true, 'items', jsonb_build_array(jsonb_build_object('item_id', i3, 'qty', 1))));
    out := out || '{"pay_later_only_table":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"pay_later_only_table":"ok"}'; END;
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'sur_place', 'table', '7', 'pay_later', true, 'items', jsonb_build_array(jsonb_build_object('item_id', i2, 'qty', 2))));
  o := (j->>'order_id')::uuid;
  out := out || jsonb_build_object('nothing_taken_yet', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 AND (j->>'due')::numeric = 3000 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', KI, 'role','authenticated')::text, true);
  PERFORM food_update_order(o, 'accept'); PERFORM food_update_order(o, 'ready');
  BEGIN PERFORM food_update_order(o, 'complete'); out := out || '{"no_close_unpaid":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"no_close_unpaid":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  bo0 := (SELECT balance FROM wallets WHERE user_id = OW);
  PERFORM food_customer_action(o, 'pay');
  out := out || jsonb_build_object('bill_paid_closed', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 - 3000 AND (SELECT status FROM food_orders WHERE id = o) = 'completed'
    AND (SELECT balance FROM wallets WHERE user_id = OW) - bo0 = 3000 - round(3000 * 0.02) THEN 'ok' ELSE 'NO' END);

  -- 5. Delivery by a MIYASHI courier
  b0 := (SELECT balance FROM wallets WHERE user_id = CU); bo0 := (SELECT balance FROM wallets WHERE user_id = OW);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'livraison', 'address', 'Tokoin, Lomé', 'lat', 6.1500, 'lng', 1.2200,
    'items', jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 1, 'options', jsonb_build_array(jsonb_build_object('group','Accompagnement','label','Attiéké'))))));
  o := (j->>'order_id')::uuid;
  out := out || jsonb_build_object('delivery_fee_charged', CASE WHEN (SELECT delivery_fee FROM food_orders WHERE id = o) > 0 AND (j->>'paid')::numeric = 3000 + (SELECT delivery_fee FROM food_orders WHERE id = o) THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM food_update_order(o, 'accept');
  SELECT delivery_id, parcel_id INTO did, pid FROM food_orders WHERE id = o;
  out := out || jsonb_build_object('courier_called', CASE WHEN did IS NOT NULL AND (SELECT fee_held AND seller_id = OW AND status = 'pending' FROM delivery_requests WHERE id = did) THEN 'ok' ELSE 'NO' END);
  -- the customer cannot cancel the parcel behind the restaurant's back
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  BEGIN UPDATE parcels SET status = 'cancelled' WHERE id = pid; out := out || '{"parcel_cancel_blocked":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"parcel_cancel_blocked":"ok"}'; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DV, 'role','authenticated')::text, true);
  PERFORM accept_delivery(did);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', KI, 'role','authenticated')::text, true);
  j := food_handover(o, 'ZZZZZZ');
  out := out || jsonb_build_object('wrong_agent_refused', CASE WHEN (j->>'success')::boolean = false THEN 'ok' ELSE 'NO' END);
  j := food_handover(o, (SELECT agent_code FROM driver_profiles WHERE user_id = DV));
  out := out || jsonb_build_object('handed_to_courier', CASE WHEN (SELECT status FROM food_orders WHERE id = o) = 'delivering' THEN 'ok' ELSE 'NO(' || j::text || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', DV, 'role','authenticated')::text, true);
  j := submit_delivery_proof(did, did || '/p.jpg', NULL, (SELECT handover_code FROM parcels WHERE id = pid));
  out := out || jsonb_build_object('delivered_closed_paid', CASE WHEN (SELECT status FROM food_orders WHERE id = o) = 'completed' AND (SELECT balance FROM wallets WHERE user_id = OW) - bo0 = 3000 - 150
    AND (SELECT balance FROM wallets WHERE user_id = DV) > 0 THEN 'ok' ELSE 'NO(' || j::text || ')' END,
    'reward_earned', CASE WHEN (SELECT rewards FROM food_loyalty WHERE place_id = pl AND user_id = CU) = 1 THEN 'ok' ELSE 'NO' END);

  -- restaurant cancels an accepted delivery before pick-up: customer refunded in full (meal + delivery)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'livraison', 'address', 'Tokoin, Lomé', 'lat', 6.1500, 'lng', 1.2200, 'use_reward', true,
    'items', jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 1, 'options', jsonb_build_array(jsonb_build_object('group','Accompagnement','label','Akoumé'))))));
  o := (j->>'order_id')::uuid;
  out := out || jsonb_build_object('reward_used', CASE WHEN (SELECT reward_discount FROM food_orders WHERE id = o) = 1500 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM food_update_order(o, 'accept');
  PERFORM food_update_order(o, 'cancel', NULL, 'Plus de poisson');
  out := out || jsonb_build_object('cancel_full_refund', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 AND (SELECT status FROM parcels WHERE id = (SELECT parcel_id FROM food_orders WHERE id = o)) = 'cancelled'
    AND (SELECT rewards FROM food_loyalty WHERE place_id = pl AND user_id = CU) = 1 THEN 'ok' ELSE 'NO' END);

  -- 6. Booking with deposit, deducted from the bill
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_reserve(pl, now() + interval '2 hours', 4, 'Anniversaire', 'anniversaire');
  rid := (j->>'id')::uuid;
  out := out || jsonb_build_object('deposit_held', CASE WHEN (SELECT balance FROM wallets WHERE user_id = CU) = b0 - 2000 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM food_answer_reservation(rid, 'confirm', NULL, 'T4');
  UPDATE food_reservations SET at = now() WHERE id = rid;
  PERFORM food_answer_reservation(rid, 'seated');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'sur_place', 'table', 'T4', 'items', jsonb_build_array(jsonb_build_object('item_id', i3, 'qty', 6))));
  out := out || jsonb_build_object('deposit_deducted', CASE WHEN (SELECT deposit_discount FROM food_orders WHERE id = (j->>'order_id')::uuid) = 2000 AND (SELECT balance FROM wallets WHERE user_id = CU) = b0 - 1000 THEN 'ok' ELSE 'NO' END);

  -- 7. Meal pass (cantine): 10 meals bought, one used
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  pass := food_save_pass(jsonb_build_object('place_id', pl, 'name', 'Carnet 10 déjeuners', 'meals', 10, 'price', 14000, 'valid_days', 30));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  j := food_buy_pass(pass); pw := (j->>'id')::uuid;
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'pass_id', pw, 'items', jsonb_build_array(jsonb_build_object('item_id', i2, 'qty', 1))));
  out := out || jsonb_build_object('pass_meal_used', CASE WHEN (j->>'paid')::numeric = 100 AND (SELECT meals_left FROM food_pass_wallets WHERE id = pw) = 9
    AND (SELECT balance FROM wallets WHERE user_id = CU) = b0 - 100 THEN 'ok' ELSE 'NO(' || j::text || ')' END);

  -- 8. Catering: quote, paid in escrow, released after the event
  j := food_catering_request(pl, jsonb_build_object('event_type', 'Mariage', 'event_date', current_date + 20, 'guests', 150, 'details', 'Buffet togolais, boissons locales'));
  cid := (j->>'id')::uuid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  PERFORM food_catering_action(cid, 'quote', 900000, 'Buffet complet');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  BEGIN PERFORM food_catering_action(cid, 'pay'); out := out || '{"catering_needs_funds":"NO"}';
  EXCEPTION WHEN others THEN out := out || jsonb_build_object('catering_needs_funds', CASE WHEN SQLERRM LIKE 'Solde insuffisant%' THEN 'ok' ELSE 'NO(' || SQLERRM || ')' END); END;
  UPDATE wallets SET balance = balance + 1000000 WHERE user_id = CU;
  PERFORM food_catering_action(cid, 'pay');
  bo0 := (SELECT balance FROM wallets WHERE user_id = OW);
  PERFORM food_catering_action(cid, 'done');
  out := out || jsonb_build_object('catering_released', CASE WHEN (SELECT balance FROM wallets WHERE user_id = OW) - bo0 = 900000 - 45000 THEN 'ok' ELSE 'NO' END);

  -- 9. Unanswered order refunded by the 5-minute job
  b0 := (SELECT balance FROM wallets WHERE user_id = CU);
  j := food_place_order(jsonb_build_object('place_id', pl, 'mode', 'emporter', 'items', jsonb_build_array(jsonb_build_object('item_id', i3, 'qty', 2))));
  UPDATE food_orders SET created_at = now() - interval '1 hour' WHERE id = (j->>'order_id')::uuid;
  PERFORM food_tick();
  out := out || jsonb_build_object('auto_refund', CASE WHEN (SELECT status FROM food_orders WHERE id = (j->>'order_id')::uuid) = 'rejected' AND (SELECT balance FROM wallets WHERE user_id = CU) = b0 THEN 'ok' ELSE 'NO' END);

  -- 10. Review, stats, visibility (RLS), privileges
  SELECT id INTO o FROM food_orders WHERE customer_id = CU AND status = 'completed' LIMIT 1;
  PERFORM food_review(o, 5, 'Très bon poisson', 5, 4);
  out := out || jsonb_build_object('rating', CASE WHEN (SELECT rating FROM food_places WHERE id = pl) = 5 THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', OW, 'role','authenticated')::text, true);
  j := food_stats(pl, 30);
  out := out || jsonb_build_object('stats', CASE WHEN (j->>'orders')::int = 3 AND (j->>'revenue')::numeric = 13500 AND jsonb_array_length(j->'top') > 0 THEN 'ok' ELSE 'NO(' || (j->>'orders') || ' ' || (j->>'revenue') || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  n := (SELECT count(*) FROM food_orders);
  RESET ROLE;
  out := out || jsonb_build_object('rls_stranger_sees_nothing', CASE WHEN n = 0 THEN 'ok' ELSE 'NO(' || n || ')' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', CU, 'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  n := (SELECT count(*) FROM food_orders);
  BEGIN INSERT INTO food_orders (ref, place_id, customer_id, mode, items, subtotal, pickup_code) VALUES ('X', pl, CU, 'emporter', '[]', 0, '1'); n := -1; EXCEPTION WHEN others THEN NULL; END;
  RESET ROLE;
  out := out || jsonb_build_object('rls_customer_own', CASE WHEN n >= 6 THEN 'ok' ELSE 'NO(' || n || ')' END);
  out := out || jsonb_build_object('anon_cannot_order', CASE WHEN NOT has_function_privilege('anon', 'public.food_place_order(jsonb)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public._food_complete(uuid)', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.food_tick()', 'EXECUTE')
      AND has_function_privilege('anon', 'public.food_search(jsonb)', 'EXECUTE') THEN 'ok' ELSE 'NO' END);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', XX, 'role','authenticated')::text, true);
  BEGIN PERFORM food_admin_list('all'); out := out || '{"admin_only":"NO"}'; EXCEPTION WHEN others THEN out := out || '{"admin_only":"ok"}'; END;

  RAISE EXCEPTION 'RESULT %', out;
END $t$;
