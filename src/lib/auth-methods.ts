// Which sign-up / sign-in methods actually work right now:
// - Google, Facebook, LinkedIn (OIDC), Apple: enabled in Supabase → Authentication → Providers (read from the public auth settings);
// - phone: phone provider enabled AND an SMS or WhatsApp provider configured on the server (auth-message function).
// A method appears on the page only once it can complete, so visitors never meet a dead button.
import { useEffect, useState } from "react";

export type AuthMethods = { google: boolean; facebook: boolean; linkedin: boolean; apple: boolean; phone: boolean; phoneChannel: "sms" | "whatsapp" | null };
const NONE: AuthMethods = { google: false, facebook: false, linkedin: false, apple: false, phone: false, phoneChannel: null };

const URL_ = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
let cached: Promise<AuthMethods> | null = null;

export function loadAuthMethods(): Promise<AuthMethods> {
  if (!cached) {
    cached = (async () => {
      try {
        const [settings, channels]: [{ external?: Record<string, boolean> }, { sms?: boolean; whatsapp?: boolean }] = await Promise.all([
          fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY } }).then((r) => (r.ok ? r.json() : {})),
          fetch(`${URL_}/functions/v1/auth-message`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
        ]);
        const ext = (settings?.external ?? {}) as Record<string, boolean>;
        const channel = channels?.sms ? "sms" : channels?.whatsapp ? "whatsapp" : null;
        return { google: !!ext.google, facebook: !!ext.facebook, linkedin: !!ext.linkedin_oidc, apple: !!ext.apple, phone: !!ext.phone && !!channel, phoneChannel: channel };
      } catch {
        return NONE;
      }
    })();
  }
  return cached;
}

export function useAuthMethods(): AuthMethods {
  const [m, setM] = useState<AuthMethods>(NONE);
  useEffect(() => { let on = true; loadAuthMethods().then((v) => on && setM(v)); return () => { on = false; }; }, []);
  return m;
}
