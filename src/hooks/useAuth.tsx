import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, redirectTo?: string, role?: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithPhone: (phone: string, password: string, fullName: string, role?: string) => Promise<{ error: Error | null }>;
  signInWithPhone: (phone: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const ACTIVE_KEY = "miyashi-last-active";
const MAX_IDLE_MS = 30 * 24 * 3600_000;
const isStale = () => {
  try { const t = Number(localStorage.getItem(ACTIVE_KEY)); return !!t && Date.now() - t > MAX_IDLE_MS; } catch { return false; }
};
const touch = () => { try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch { /* private mode */ } };
const lockedMessage = (s = 900) => `Trop de tentatives. Réessayez dans ${Math.max(1, Math.ceil(s / 60))} minute${s > 60 ? "s" : ""}, ou réinitialisez votre mot de passe.`;

/** Assurance level of the session ("aal1" = password only, "aal2" = 2FA code verified), read from the access token. */
export const sessionAal = (session: Session | null): string => {
  try { return JSON.parse(atob(session!.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal ?? "aal1"; } catch { return "aal1"; }
};

export const RECOVERY_KEY = "miyashi_recovery";
// Device preferences kept after signing out; every other saved item belonged to the account.
const KEEP = new Set(["miyashi_ui_lang", "miyashi_lang", "miyashi_country", "miyashi_cookie_consent", "miyashi_tour_done", "theme", "vite-ui-theme",
  "app-nav-collapsed", "admin-nav-collapsed", "miyashi_console_device"]);
export function clearAccountStorage() {
  try {
    for (const k of Object.keys(localStorage)) if (!KEEP.has(k)) localStorage.removeItem(k);
    sessionStorage.clear();
  } catch { /* storage unavailable */ }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // A session left unused for 30 days on this device is closed (shared or lost phones).
    let stale = isStale();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session && stale) { await supabase.auth.signOut(); session = null; }
      stale = false;
      if (session) touch();
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { try { sessionStorage.setItem(RECOVERY_KEY, "1"); } catch { /* private mode */ } }
      if (session && stale && event !== "SIGNED_IN") return; // closed by the idle check above
      if (session) { stale = false; touch(); if (!session.user.is_anonymous) void import("@/lib/fingerprint").then((m) => m.registerDevice(session.user.id)); }
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, fullName: string, redirectTo?: string, role?: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // `role` is read by the handle_new_user trigger, so it is saved even
        // when email confirmation leaves the user without a session.
        data: { full_name: fullName, ...(role ? { role } : {}) },
        ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
      }
    });
    return { error };
  };

  const signIn = async (email: string, password: string) => {
    // Too many wrong passwords for this address: wait before trying again (checked in the database).
    const { data: guard } = await supabase.rpc("login_guard" as never, { p_email: email } as never);
    const g = guard as { locked?: boolean; retry_after?: number } | null;
    if (g?.locked) return { error: new Error(lockedMessage(g.retry_after)) };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (/invalid login credentials/i.test(error.message)) {
        const { data } = await supabase.rpc("login_failed" as never, { p_email: email } as never);
        const f = data as { locked?: boolean; retry_after?: number; left?: number } | null;
        if (f?.locked) return { error: new Error(lockedMessage(f.retry_after)) };
        return { error: new Error(`E-mail ou mot de passe incorrect.${f?.left && f.left <= 2 ? ` Encore ${f.left} essai${f.left > 1 ? "s" : ""} avant un blocage de 15 minutes.` : ""}`) };
      }
      return { error };
    }
    void supabase.rpc("login_ok");
    return { error: null };
  };

  // Phone accounts: Supabase sends a code by SMS (Send SMS hook → auth-message); the account is active once verified.
  const signUpWithPhone = async (phone: string, password: string, fullName: string, role?: string) => {
    const { error } = await supabase.auth.signUp({ phone, password, options: { data: { full_name: fullName, role: role ?? "buyer" } } });
    return { error };
  };

  const signInWithPhone = async (phone: string, password: string) => {
    const key = `tel:${phone}`;
    const { data: guard } = await supabase.rpc("login_guard" as never, { p_email: key } as never);
    const g = guard as { locked?: boolean; retry_after?: number } | null;
    if (g?.locked) return { error: new Error(lockedMessage(g.retry_after)) };
    const { error } = await supabase.auth.signInWithPassword({ phone, password });
    if (error) {
      if (/invalid login credentials/i.test(error.message)) {
        const { data } = await supabase.rpc("login_failed" as never, { p_email: key } as never);
        const f = data as { locked?: boolean; retry_after?: number; left?: number } | null;
        if (f?.locked) return { error: new Error(lockedMessage(f.retry_after)) };
        return { error: new Error(`Numéro ou mot de passe incorrect.${f?.left && f.left <= 2 ? ` Encore ${f.left} essai${f.left > 1 ? "s" : ""} avant un blocage de 15 minutes.` : ""}`) };
      }
      if (/phone not confirmed/i.test(error.message)) return { error: new Error("Numéro pas encore vérifié : saisissez le code reçu par SMS.") };
      return { error };
    }
    void supabase.rpc("login_ok");
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    // Shared phones: drop any API data the offline cache may hold, and everything this account left in the
    // browser (cart, chosen space, drafts, pending actions). Only device preferences stay.
    try { if ("caches" in window) for (const k of await caches.keys()) if (k.startsWith("supabase")) await caches.delete(k); } catch { /* ignore */ }
    clearAccountStorage();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signUpWithPhone, signInWithPhone, signOut }}>
      {!loading ? children : null}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
