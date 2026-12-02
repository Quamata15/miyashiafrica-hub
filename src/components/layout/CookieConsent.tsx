// Cookie and storage consent. Essential storage (session, cart, preferences, offline cache) is always on.
// Audience measurement and personalisation need a choice, as easy to refuse as to accept; the choice
// lasts 13 months, is asked again when the version changes, and is recorded for signed-in users.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { COOKIE_MAX_AGE_DAYS, COOKIE_VERSION, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { setTrackingConsent } from "@/lib/tracking";

const KEY = "miyashi_cookie_consent";
const PENDING = "miyashi_pending_consent";
const EVT = "miyashi:cookie-consent";
type Choice = { analytics: boolean; personalization: boolean; advertising?: boolean; at: string; version: number };

function read(): Choice | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || "null") as Choice | null;
    if (!c || c.version !== COOKIE_VERSION) return null;
    if (Date.now() - new Date(c.at).getTime() > COOKIE_MAX_AGE_DAYS * 86400000) return null;
    return c;
  } catch { return null; }
}
export const hasAnalyticsConsent = () => read()?.analytics === true;
export const hasPersonalizationConsent = () => read()?.personalization === true;
export const hasAdvertisingConsent = () => read()?.advertising === true;
export function resetCookieConsent() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVT));
}
/** Remembered at sign-up, sent once the account exists (the e-mail may need confirming first). */
export function rememberSignupConsent(marketing: boolean) {
  try { localStorage.setItem(PENDING, JSON.stringify({ marketing, at: new Date().toISOString() })); } catch { /* ignore */ }
}

export default function CookieConsent() {
  const { user } = useAuth();
  const [show, setShow] = useState(false);
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [personalization, setPersonalization] = useState(false);
  const [advertising, setAdvertising] = useState(false);

  useEffect(() => {
    const check = () => {
      const c = read();
      setShow(!c); setCustom(false);
      setTrackingConsent({ analytics: !!c?.analytics, advertising: !!c?.advertising });
    };
    check();
    window.addEventListener(EVT, check);
    return () => window.removeEventListener(EVT, check);
  }, []);

  // Sign-up consents (terms, privacy, marketing) are recorded as soon as the user is signed in.
  useEffect(() => {
    if (!user || user.is_anonymous) return;
    let p: { marketing: boolean } | null = null;
    try { p = JSON.parse(localStorage.getItem(PENDING) || "null"); } catch { /* ignore */ }
    if (!p) return;
    try { localStorage.removeItem(PENDING); } catch { /* ignore */ }
    const country = (() => { try { return localStorage.getItem("miyashi_country") || undefined; } catch { return undefined; } })();
    void supabase.rpc("record_consent", { p_kind: "terms", p_version: TERMS_VERSION, p_granted: true, p_country: country });
    void supabase.rpc("record_consent", { p_kind: "privacy", p_version: PRIVACY_VERSION, p_granted: true, p_country: country });
    void supabase.rpc("record_consent", { p_kind: "marketing", p_version: PRIVACY_VERSION, p_granted: p.marketing, p_country: country });
  }, [user]);

  const choose = (a: boolean, p: boolean, ad: boolean) => {
    const value: Choice = { analytics: a, personalization: p, advertising: ad, at: new Date().toISOString(), version: COOKIE_VERSION };
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* ignore */ }
    if (!p) { try { localStorage.removeItem("miyashi_recent"); } catch { /* ignore */ } }
    if (user && !user.is_anonymous) void supabase.rpc("record_consent", { p_kind: "cookies", p_version: String(COOKIE_VERSION), p_granted: a || p || ad, p_details: { analytics: a, personalization: p, advertising: ad } });
    setTrackingConsent({ analytics: a, advertising: ad });
    setShow(false);
  };

  if (!show) return null;
  return (
    <div role="dialog" aria-label="Cookies" className="no-print fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-2xl rounded-2xl border border-foreground/10 bg-card/95 p-4 shadow-elevated backdrop-blur-xl">
      <p className="text-sm font-semibold">Vos données, votre choix</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Nous utilisons le stockage du navigateur pour votre session, votre panier et vos préférences (indispensable).
        Avec votre accord, nous mesurons aussi les produits consultés (statistiques) et retenons ce que vous avez vu (recommandations).
        Si vous l'acceptez, Google et Meta mesurent l'efficacité de nos publicités (aucune revente de vos données). <Link to="/confidentialite#cookies" className="text-primary underline">En savoir plus</Link>
      </p>
      {custom && (
        <div className="mt-3 space-y-2 rounded-xl border border-foreground/10 p-3 text-sm">
          <label className="flex items-center justify-between gap-3"><span><b>Indispensables</b> — session, panier, sécurité</span><Switch checked disabled aria-label="Indispensables" /></label>
          <label className="flex items-center justify-between gap-3"><span><b>Mesure d'audience</b> — produits consultés, statistiques vendeurs</span><Switch checked={analytics} onCheckedChange={setAnalytics} aria-label="Mesure d'audience" /></label>
          <label className="flex items-center justify-between gap-3"><span><b>Personnalisation</b> — « vus récemment », recommandations</span><Switch checked={personalization} onCheckedChange={setPersonalization} aria-label="Personnalisation" /></label>
          <label className="flex items-center justify-between gap-3"><span><b>Publicité</b> — mesure de nos annonces Google et Meta</span><Switch checked={advertising} onCheckedChange={setAdvertising} aria-label="Publicité" /></label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {custom ? (
          <Button size="sm" onClick={() => choose(analytics, personalization, advertising)}>Enregistrer mes choix</Button>
        ) : (<>
          <Button variant="ghost" size="sm" onClick={() => setCustom(true)}>Personnaliser</Button>
          <Button variant="outline" size="sm" onClick={() => choose(false, false, false)}>Tout refuser</Button>
          <Button size="sm" onClick={() => choose(true, true, true)}>Tout accepter</Button>
        </>)}
      </div>
    </div>
  );
}
