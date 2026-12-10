-- Staff tools (finance, support, moderation, transport) require a 2FA session for everyone, admins included,
-- like is_admin() and has_role(..., 'admin') already do.
CREATE OR REPLACE FUNCTION public.is_staff(p_team text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2' AND (
    EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'admin')
    OR EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role::text = p_team))
$function$;
