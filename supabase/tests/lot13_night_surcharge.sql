-- Night surcharge: +50 % in town, +85 % out of town (both admin settings), night on Lomé time.
DO $$
DECLARE t record; log text := '';
BEGIN
  SELECT * INTO t FROM delivery_tariff(10, 'moto', false, true);
  log := log || ' town_night_50=' || CASE WHEN t.total = 3750 AND t.surcharge = 1250 AND t.commission = 750 THEN 'ok' ELSE 'NO(' || t.total || '/' || t.commission || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'moto', true, true);
  log := log || ' out_night_85=' || CASE WHEN t.total = 9250 AND t.surcharge = 4250 AND t.commission = 1850 THEN 'ok' ELSE 'NO(' || t.total || '/' || t.commission || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'moto', false, false);
  log := log || ' day_unchanged=' || CASE WHEN t.total = 2500 AND t.surcharge = 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' night_20h=' || CASE WHEN delivery_is_night('2026-12-02 20:00+00') AND delivery_is_night('2026-12-02 05:30+00') THEN 'ok' ELSE 'NO' END;
  log := log || ' day_12h=' || CASE WHEN NOT delivery_is_night('2026-12-02 12:00+00') AND NOT delivery_is_night('2026-12-02 06:00+00') THEN 'ok' ELSE 'NO' END;
  log := log || ' settings=' || CASE WHEN delivery_night_pct(false) = 50 AND delivery_night_pct(true) = 85 THEN 'ok' ELSE 'NO' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
