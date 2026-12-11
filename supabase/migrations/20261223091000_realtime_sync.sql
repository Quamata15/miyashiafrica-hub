-- Live sync of the whole app. Every write on the tables people work with sends a tiny private signal
-- ({table, operation, id}, never the row itself) to each account the row concerns, on its own channel « user:<id> ».
-- The app listens once and refreshes whatever screen is open: orders, deliveries, wallet, restaurant, properties…
-- Catalogue changes (stock, prices, dishes of the day, listings) also go to the public channel « catalog ».

-- Only the account itself can listen to its private channel.
DROP POLICY IF EXISTS "sync: own channel" ON realtime.messages;
CREATE POLICY "sync: own channel" ON realtime.messages FOR SELECT TO authenticated
  USING (realtime.messages.extension = 'broadcast' AND (SELECT realtime.topic()) = 'user:' || (SELECT auth.uid())::text);

-- Accounts concerned by a row: every person column it has, plus the owner and staff of a restaurant (place_id)
-- and the owner of an agency (agency_id).
CREATE OR REPLACE FUNCTION public._sync_targets(r jsonb) RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ids uuid[] := '{}'; k text; v text;
BEGIN
  FOREACH k IN ARRAY ARRAY['user_id','buyer_id','seller_id','driver_id','customer_id','owner_id','provider_id','employer_id','freelance_id',
    'sender_id','recipient_id','candidate_id','tenant_id','landlord_id','courier_id','agent_id','requester_id','client_id','applicant_id',
    'passenger_id','renter_id','reporter_id','reported_id','opened_by','handled_by','member_id','author_id','paid_by'] LOOP
    v := r ->> k;
    IF v ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN ids := ids || v::uuid; END IF;
  END LOOP;
  IF r ? 'place_id' AND (r ->> 'place_id') IS NOT NULL THEN
    ids := ids || ARRAY(SELECT owner_id FROM food_places WHERE id = (r ->> 'place_id')::uuid)
               || ARRAY(SELECT user_id FROM food_staff WHERE place_id = (r ->> 'place_id')::uuid AND user_id IS NOT NULL);
  END IF;
  IF r ? 'agency_id' AND (r ->> 'agency_id') IS NOT NULL THEN
    BEGIN
      ids := ids || ARRAY(SELECT owner_id FROM re_agencies WHERE id = (r ->> 'agency_id')::uuid);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  RETURN ARRAY(SELECT DISTINCT x FROM unnest(ids) x WHERE x IS NOT NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public._sync_targets(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_pulse() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb; o jsonb; u uuid; k text; msg jsonb;
BEGIN
  BEGIN
    r := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
    o := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
    msg := jsonb_build_object('t', TG_TABLE_NAME, 'op', lower(TG_OP), 'id', r ->> 'id');
    -- Both the old and the new people (a delivery handed to another courier tells both).
    FOREACH u IN ARRAY (SELECT ARRAY(SELECT DISTINCT x FROM unnest(public._sync_targets(r) || COALESCE(public._sync_targets(o), '{}')) x)) LOOP
      -- One signal per account and table per transaction, even for bulk changes.
      k := 'miyashi_sync.u' || replace(u::text, '-', '') || '_' || TG_TABLE_NAME;
      IF COALESCE(current_setting(k, true), '') = '' THEN
        PERFORM set_config(k, '1', true);
        PERFORM realtime.send(msg, 'sync', 'user:' || u::text, true);
      END IF;
    END LOOP;
    -- Public signal only when something a visitor sees changes (not view counters or timestamps).
    IF TG_ARGV[0] = 'catalog' AND COALESCE(current_setting('miyashi_sync.catalog_' || TG_TABLE_NAME, true), '') = ''
       AND (TG_OP <> 'UPDATE' OR EXISTS (SELECT 1 FROM unnest(ARRAY['price','stock','is_active','status','title','name','on_now','left_today','left',
             'photo_url','images','paused','is_open','closed_until','old_price','description']) c WHERE (r -> c) IS DISTINCT FROM (o -> c))) THEN
      PERFORM set_config('miyashi_sync.catalog_' || TG_TABLE_NAME, '1', true);
      PERFORM realtime.send(jsonb_build_object('t', TG_TABLE_NAME, 'op', lower(TG_OP)), 'sync', 'catalog', false);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a live signal must never block a sale, a payment or a delivery
  END;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_pulse() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
  personal text[] := ARRAY['applications','bookings','conversations','delivery_requests','disputes','food_catering','food_orders','food_passes',
    'food_reservations','food_staff','group_buys','house_couriers','interviews','invoices','kyc_documents','mobility_agency_drivers','mobility_trips',
    'mobility_vehicles','notifications','orders','parcels','quotes','re_agencies','re_applications','re_rent_payments','re_visits','reviews',
    'savings_goals','shop_members','support_tickets','user_roles','wallet_transactions','wallets'];
  catalog text[] := ARRAY['products','services','jobs','food_places','food_items','food_specials','re_listings'];
BEGIN
  FOREACH t IN ARRAY personal LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS zz_sync_pulse ON public.%I', t);
      EXECUTE format('CREATE TRIGGER zz_sync_pulse AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sync_pulse(%L)', t, 'personal');
    END IF;
  END LOOP;
  FOREACH t IN ARRAY catalog LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS zz_sync_pulse ON public.%I', t);
      EXECUTE format('CREATE TRIGGER zz_sync_pulse AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sync_pulse(%L)', t, 'catalog');
    END IF;
  END LOOP;
END $$;
