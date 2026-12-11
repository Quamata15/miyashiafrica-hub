import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { withConsoleDevice } from '@/lib/consoleDevice';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  // admin console: the approved-device header rides along on database, storage and admin-function calls
  global: { fetch: (input, init) => withConsoleDevice(fetch)(input, init) },
});
