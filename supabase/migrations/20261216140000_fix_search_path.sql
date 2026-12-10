-- Fixed search_path for a pure helper (advisor: function_search_path_mutable).
ALTER FUNCTION public.auth_provider_name(text) SET search_path = '';
