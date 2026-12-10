-- Lot 17 (1): least privilege on SECURITY DEFINER functions. Functions never called by the app, by edge functions with a user
-- token, by RLS policies, views or SECURITY INVOKER functions are no longer callable through the API (anon / authenticated).
-- Trigger functions and internal helpers (name starting with "_") never need EXECUTE for API callers.
-- The service role and the database owner (cron jobs, other SECURITY DEFINER functions) keep access.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._audit_chain()',
    'public._on_auth_user_change()',
    'public._on_mfa_change()',
    'public._payout_first_free(p_user uuid, p_digits text)',
    'public._sec_num(p_key text, p_default numeric)',
    'public._withdraw_hold_until(p_user uuid)',
    'public.answer_visit(p_booking uuid, p_accept boolean)',
    'public.cancel_stay(p_stay uuid)',
    'public.create_savings_goal(p_product_id uuid, p_quantity integer, p_variant_id uuid, p_deadline date, p_shipping_address text)',
    'public.create_secure_order(p_product_id uuid, p_service_id uuid, p_quantity integer, p_shipping_address text, p_notes text, p_payment_method text, p_phone text, p_promo_code text)',
    'public.decline_service_request(p_id uuid, p_reason text)',
    'public.delivery_step_event()',
    'public.export_my_data()',
    'public.get_admin_stats()',
    'public.get_my_agent()',
    'public.invoice_from_quote(p_quote_id uuid)',
    'public.is_field_agent(p_user uuid)',
    'public.mobility_commission_pct(p_owner uuid, p_kind text)',
    'public.order_out_of_city(p_order_id uuid)',
    'public.platform_fee(p_seller uuid, p_kind text, p_amount numeric)',
    'public.referral_on_purchase()',
    'public.rls_auto_enable()',
    'public.sale_fees(p_seller uuid, p_kind text, p_amount numeric, p_mode text)',
    'public.scan_shipping_label(p_qr_token text)',
    'public.suggest_delivery_vehicle(p_items jsonb)',
    'public.user_rating(p_user uuid, p_target text)',
    'public.validate_and_use_promo(p_code text, p_order_amount numeric)'] LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO service_role';
  END LOOP;
  -- safety net for every trigger function and internal helper, now and in older migrations
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.prosecdef AND (p.prorettype = 'trigger'::regtype OR p.proname LIKE '\_%')
             AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE')) LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || f || ' TO service_role';
  END LOOP;
END $$;
