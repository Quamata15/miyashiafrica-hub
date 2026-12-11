-- Live sync: a write sends a private signal to each account concerned (once per table and transaction),
-- catalogue changes go to the public channel, view counters do not, and nothing ever blocks the write.
DO $$
DECLARE s uuid := gen_random_uuid(); b uuid := gen_random_uuid(); log text := ''; n int; pr uuid; t0 timestamptz := clock_timestamp();
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, created_at) VALUES
    (s, 'rs-s@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now()),
    (b, 'rs-b@x.test', '00000000-0000-0000-0000-000000000000','authenticated','authenticated', now());
  INSERT INTO notifications (user_id, type, title) VALUES (b, 'test', 'Bonjour');
  INSERT INTO notifications (user_id, type, title) VALUES (b, 'test', 'Encore');
  SELECT count(*) INTO n FROM realtime.messages WHERE topic = 'user:' || b AND inserted_at >= t0 - interval '1 minute' AND payload ->> 't' = 'notifications';
  log := log || ' once_per_tx=' || CASE WHEN n = 1 THEN 'ok' ELSE 'NO(' || n || ')' END;
  log := log || ' private=' || CASE WHEN (SELECT bool_and(private) FROM realtime.messages WHERE topic = 'user:' || b) THEN 'ok' ELSE 'NO' END;
  log := log || ' no_row_data=' || CASE WHEN NOT EXISTS (SELECT 1 FROM realtime.messages WHERE topic = 'user:' || b AND payload ? 'title') THEN 'ok' ELSE 'NO' END;
  INSERT INTO user_roles (user_id, role) VALUES (s, 'seller');
  INSERT INTO products (seller_id, title, price, stock, is_active, location) VALUES (s, 'Pagne sync', 10000, 5, true, 'Lomé') RETURNING id INTO pr;
  log := log || ' seller_told=' || CASE WHEN EXISTS (SELECT 1 FROM realtime.messages WHERE topic = 'user:' || s AND payload ->> 't' = 'products') THEN 'ok' ELSE 'NO' END;
  log := log || ' catalog=' || CASE WHEN EXISTS (SELECT 1 FROM realtime.messages WHERE topic = 'catalog' AND payload ->> 't' = 'products' AND NOT private) THEN 'ok' ELSE 'NO' END;
  log := log || ' stranger_not_told=' || CASE WHEN NOT EXISTS (SELECT 1 FROM realtime.messages WHERE topic = 'user:' || b AND payload ->> 't' = 'products') THEN 'ok' ELSE 'NO' END;
  RAISE EXCEPTION 'RESULT %', to_jsonb(btrim(log));
END $$;
