-- Night surcharge: +50 % in town, +85 % out of town (both admin settings), night on Lomé time, within each vehicle's ceiling.
DO $$
DECLARE t record; log text := '';
BEGIN
  -- Today's moto price (550 F/km) is also its ceiling: night and out-of-town never charge more than that.
  SELECT * INTO t FROM delivery_tariff(10, 'moto', true, true);
  log := log || ' capped_at_night_out=' || CASE WHEN t.per_km <= (SELECT COALESCE(max_per_km, t.per_km) FROM delivery_tariffs WHERE vehicle = 'moto') THEN 'ok' ELSE 'NO(' || t.per_km || ')' END;
  -- The surcharge mechanism itself, on an uncapped tariff (simulated here, rolled back at the end)
  -- (the commission split changed with the 50/50 fee model; covered by lot14_money_flows)
  UPDATE delivery_tariffs SET per_km = 250, platform_per_km = 50, max_per_km = 100000, max_platform_per_km = 99999 WHERE vehicle = 'moto';
  SELECT * INTO t FROM delivery_tariff(10, 'moto', false, true);
  log := log || ' town_night_50=' || CASE WHEN t.total = 3750 AND t.surcharge = 1250 THEN 'ok' ELSE 'NO(' || t.total || '/' || t.commission || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'moto', true, true);
  log := log || ' out_night_85=' || CASE WHEN t.total = 9250 AND t.surcharge = 4250 THEN 'ok' ELSE 'NO(' || t.total || '/' || t.commission || ')' END;
  SELECT * INTO t FROM delivery_tariff(10, 'moto', false, false);
  log := log || ' day_unchanged=' || CASE WHEN t.total = 2500 AND t.surcharge = 0 THEN 'ok' ELSE 'NO' END;
  log := log || ' night_20h=' || CASE WHEN delivery_is_night('2026-12-02 20:00+00') AND delivery_is_night('2026-12-02 05:30+00') THEN 'ok' ELSE 'NO' END;
  log := log || ' day_12h=' || CASE WHEN NOT delivery_is_night('2026-12-02 12:00+00') AND NOT delivery_is_night('2026-12-02 06:00+00') THEN 'ok' ELSE 'NO' END;
  log := log || ' settings=' || CASE WHEN delivery_night_pct(false) = 50 AND delivery_night_pct(true) = 85 THEN 'ok' ELSE 'NO' END;
  RAISE EXCEPTION 'RESULT:%', log;
END $$;
