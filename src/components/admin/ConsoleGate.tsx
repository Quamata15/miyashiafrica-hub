// Admin console gate: besides the 2FA code, the console opens only on a device approved by the primary admin,
// from an allowed network, and after fewer than 5 failures. The database decides (console_status); this file
// only shows the right screen and keeps the device checked in.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { consoleDeviceToken } from "@/lib/consoleDevice";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Clock, Loader2, MonitorSmartphone, ShieldOff, Wifi, WifiOff } from "lucide-react";

export type ConsoleStatus = {
  console: boolean; teams?: string[]; aal?: string;
  device?: "none" | "pending" | "approved" | "revoked"; device_label?: string | null; code?: string | null;
  locked_until?: string | null; network_ok?: boolean; network_rules?: boolean; is_primary?: boolean; has_primary?: boolean;
};

/** undefined while loading, null when signed out. Re-checks every 5 min (30 s while a device waits for approval). */
export function useConsoleStatus(userId: string | undefined, aal: string | undefined) {
  const [status, setStatus] = useState<ConsoleStatus | null | undefined>(undefined);
  const busy = useRef(false);
  const refresh = useCallback(async () => {
    if (!userId) { setStatus(null); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      let { data, error } = await supabase.rpc("console_status");
      let s = (data as ConsoleStatus | null) ?? { console: false };
      // a team member opening the console for the first time on this browser: create its device token
      if (!error && s.console && !s.code && consoleDeviceToken(true)) {
        ({ data, error } = await supabase.rpc("console_status"));
        s = (data as ConsoleStatus | null) ?? { console: false };
      }
      if (error) { toast.error(error.message); setStatus((prev) => prev ?? { console: false }); return; }
      setStatus(s);
    } finally { busy.current = false; }
  }, [userId]);
  useEffect(() => { void refresh(); }, [refresh, aal]);
  const waiting = status?.device === "pending";
  useEffect(() => {
    if (!status?.console) return;
    const t = window.setInterval(() => { void refresh(); }, waiting ? 30_000 : 5 * 60_000);
    return () => window.clearInterval(t);
  }, [status?.console, waiting, refresh]);
  return { status, refresh };
}

/** True when the database will grant team rights to this browser right now. */
export const consoleOpen = (s: ConsoleStatus) => s.device === "approved" && !s.locked_until && s.network_ok !== false;

const Frame = ({ icon: Icon, title, children, tone = "primary" }: { icon: typeof Clock; title: string; children: React.ReactNode; tone?: "primary" | "destructive" }) => (
  <div className="grid min-h-screen place-items-center bg-background p-4">
    <Card className="w-full max-w-md"><CardContent className="space-y-4 p-6 sm:p-8">
      <div className="text-center">
        <Icon className={`mx-auto mb-3 h-12 w-12 ${tone === "destructive" ? "text-destructive" : "text-primary"}`} />
        <h1 className="mb-1 font-display text-2xl font-bold">{title}</h1>
      </div>
      {children}
      <Button variant="ghost" asChild className="w-full"><Link to="/">Retour au site</Link></Button>
    </CardContent></Card>
  </div>
);

const DeviceCode = ({ code }: { code?: string | null }) => code ? (
  <p className="rounded-xl border bg-muted/40 p-3 text-center text-sm">Code de cet appareil<span className="mt-1 block font-mono text-2xl font-bold tracking-[0.3em]">{code}</span></p>
) : null;

/** The screen shown while the console is closed for this browser. */
export function ConsoleBlocked({ status, refresh }: { status: ConsoleStatus; refresh: () => Promise<void> }) {
  const [label, setLabel] = useState(() => {
    const ua = navigator.userAgent;
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Appareil";
    return `${os} – ${new Date().toLocaleDateString("fr-FR")}`;
  });
  const [busy, setBusy] = useState(false);

  if (status.locked_until) {
    return (
      <Frame icon={ShieldOff} title="Console bloquée" tone="destructive">
        <p className="text-center text-sm text-muted-foreground">Trop d'essais ont échoué. La console est fermée jusqu'à{" "}
          <b>{new Date(status.locked_until).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</b>. L'administrateur principal a été prévenu et peut la rouvrir.</p>
      </Frame>
    );
  }
  if (status.network_ok === false) {
    return (
      <Frame icon={WifiOff} title="Réseau non autorisé" tone="destructive">
        <p className="text-center text-sm text-muted-foreground">La console ne s'ouvre que depuis les réseaux autorisés par l'administrateur principal. Connectez-vous depuis le réseau du bureau.</p>
        <Button variant="outline" className="w-full" onClick={() => void refresh()}><Wifi className="mr-2 h-4 w-4" />Réessayer</Button>
      </Frame>
    );
  }
  if (status.device === "revoked") {
    return (
      <Frame icon={ShieldOff} title="Appareil retiré" tone="destructive">
        <p className="text-center text-sm text-muted-foreground">Cet appareil n'a plus accès à la console. Si c'est une erreur, contactez l'administrateur principal.</p>
        <DeviceCode code={status.code} />
      </Frame>
    );
  }
  if (status.device === "pending") {
    return (
      <Frame icon={Clock} title="En attente de validation">
        <p className="text-center text-sm text-muted-foreground">L'administrateur principal doit valider cet appareil depuis sa console. Donnez-lui ce code pour qu'il le reconnaisse. Cette page s'ouvrira seule une fois validée.</p>
        <DeviceCode code={status.code} />
        <Button variant="outline" className="w-full" onClick={() => void refresh()}>Vérifier maintenant</Button>
      </Frame>
    );
  }
  if (!status.code) {
    return (
      <Frame icon={ShieldOff} title="Appareil non reconnu" tone="destructive">
        <p className="text-center text-sm text-muted-foreground">Ce navigateur ne peut pas garder la clé de l'appareil (navigation privée ?). Ouvrez la console dans une fenêtre normale.</p>
      </Frame>
    );
  }
  const register = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("console_register_device", { p_label: label });
    setBusy(false);
    const r = data as { success?: boolean; error?: string; status?: string } | null;
    if (error || !r?.success) { toast.error(error?.message ?? r?.error ?? "Enregistrement impossible"); }
    else toast.success(r.status === "approved" ? "Appareil validé : bienvenue dans la console." : "Demande envoyée à l'administrateur principal.");
    await refresh();
  };
  const first = status.is_primary;
  return (
    <Frame icon={MonitorSmartphone} title="Nouvel appareil">
      <p className="text-center text-sm text-muted-foreground">{first
        ? "Votre premier appareil est validé tout de suite ; les suivants se valident depuis un appareil déjà validé (onglet « Accès console »). Chaque appareil de l'équipe passera aussi par vous."
        : "La console ne s'ouvre que sur les appareils validés par l'administrateur principal. Donnez un nom à cet appareil et envoyez la demande."}</p>
      <DeviceCode code={status.code} />
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void register(); }}>
        <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} aria-label="Nom de l'appareil" placeholder="Ex. PC du bureau" />
        <Button type="submit" className="w-full" disabled={busy || !label.trim()}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{first ? "Enregistrer cet appareil" : "Demander l'accès"}</Button>
      </form>
    </Frame>
  );
}
