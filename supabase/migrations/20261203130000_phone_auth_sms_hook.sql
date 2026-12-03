-- Phone accounts: Supabase Auth "Send SMS" hook. Auth calls public.send_sms_hook for every code it
-- needs to deliver (phone sign-up, code sign-in, phone change); we check the number, limit how many
-- codes a number can receive (SMS pumping fraud) and hand the message to the auth-message function.

CREATE OR REPLACE FUNCTION public.call_internal_function(p_fn text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_url text;
BEGIN
  IF p_fn NOT IN ('notifications-cron','notify-dispatch','embed','moderate','health','backup-export','newsletter','shop-assistant','auth-message') THEN
    RAISE EXCEPTION 'Unknown function %', p_fn;
  END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
  RETURN net.http_post(
    url := rtrim(COALESCE(v_url, 'https://decycxufopbagjdpejul.supabase.co'), '/') || '/functions/v1/' || p_fn,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notifications_cron_secret')),
    body := p_body, timeout_milliseconds := 30000);
END $function$;

CREATE OR REPLACE FUNCTION public.send_sms_hook(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_phone text := regexp_replace(coalesce(event->'user'->>'phone', ''), '\D', '', 'g');
  v_otp text := event->'sms'->>'otp';
BEGIN
  -- Countries we serve (West and Central Africa, plus France, Belgium and Switzerland for the diaspora).
  IF v_phone !~ '^(228|229|225|221|223|226|227|237|241|233|234|224|235|236|242|243|33|32|41)\d{6,12}$' THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Ce numéro n''est pas pris en charge.'));
  END IF;
  IF NOT public.hit_rate_limit('authsms:' || v_phone, 4, 3600) OR NOT public.hit_rate_limit('authsms:all', 300, 3600) THEN
    RETURN jsonb_build_object('error', jsonb_build_object('http_code', 429, 'message', 'Trop de codes demandés pour ce numéro. Réessayez dans une heure.'));
  END IF;
  PERFORM public.call_internal_function('auth-message', jsonb_build_object('phone', v_phone, 'otp', v_otp));
  RETURN '{}'::jsonb;
END $$;

REVOKE ALL ON FUNCTION public.send_sms_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_sms_hook(jsonb) TO supabase_auth_admin;
