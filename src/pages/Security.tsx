// Account security: 2FA and recovery codes, passkeys, connected devices, "it wasn't me", payout numbers, history.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import PageShell from "@/components/layout/PageShell";
import { MfaSettings } from "@/components/security/Mfa";
import { ActivityLog, PendingWithdrawals, ShieldBanners, useShield, VaultCard } from "@/components/security/MoneyShield";
import { useStepUp } from "@/components/security/StepUp";
import { EVENT_LABEL, passkeySupported, secError } from "@/lib/security";
import { T } from "@/lib/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { AlertTriangle, Fingerprint, History, Laptop, Loader2, Lock, LogOut, Phone, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from "lucide-react";

type Sess = { id: string; device: string; ip: string | null; created_at: string; last_active: string; current: boolean; strong: boolean };
type Ev = { kind: string; detail: Record<string, unknown>; created_at: string };
type Num = { id: string; method: string; phone_masked: string; usable_from: string; created_at: string };
type Pk = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };
type Status = { withdraw_hold_until: string | null; has_mfa: boolean; recovery_codes_left: number; mfa_required_balance: number };

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const METHOD: Record<string, string> = { tmoney: "TMoney", flooz: "Flooz", orange_money: "Orange Money", wave: "Wave", free_money: "Free Money", mtn_money: "MTN Money", moov_money: "Moov Money", airtel_money: "Airtel Money", mobile_money: "Mobile money" };

export default function Security() {
  const { user } = useAuth();
  const { ask, dialog } = useStepUp();
  const [status, setStatus] = useState<Status | null>(null);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [events, setEvents] = useState<Ev[]>([]);
  const [numbers, setNumbers] = useState<Num[]>([]);
  const [passkeys, setPasskeys] = useState<Pk[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newNum, setNewNum] = useState({ method: "tmoney", phone: "" });
  const { shield, reload: reloadShield } = useShield();

  const load = useCallback(async () => {
    const [s, se, ev, nu] = await Promise.all([
      supabase.rpc("my_security_status"), supabase.rpc("my_sessions"), supabase.rpc("my_security_events", { p_limit: 30 }), supabase.rpc("my_payout_numbers"),
    ]);
    setStatus((s.data as Status) ?? null);
    setSessions((se.data as Sess[]) ?? []);
    setEvents((ev.data as Ev[]) ?? []);
    setNumbers((nu.data as Num[]) ?? []);
    if (passkeySupported()) {
      const pk = await supabase.auth.passkey.list().catch(() => ({ data: null }));
      setPasskeys((pk.data as Pk[] | null) ?? []);
    }
  }, []);
  useEffect(() => { if (user) load(); }, [user, load]);

  const run = async (key: string, fn: () => Promise<{ error: { message: string } | null }>, ok: string) => {
    setBusy(key);
    const { error } = await fn();
    setBusy(null);
    if (error) return toast.error(secError(error).text || "Action impossible");
    toast.success(ok); load();
  };

  const notMe = async () => {
    if (!window.confirm("Tous les autres appareils seront déconnectés et les retraits bloqués 48 h. Changez ensuite votre mot de passe. Continuer ?")) return;
    await run("notme", async () => supabase.rpc("not_me"), "Les autres appareils sont déconnectés. Changez maintenant votre mot de passe.");
  };
  const addPasskey = async () => {
    setBusy("pk");
    const { error } = await supabase.auth.registerPasskey();
    setBusy(null);
    if (error) return toast.error("Création annulée ou impossible sur cet appareil");
    toast.success("Clé d'accès créée : vous pourrez vous connecter avec votre empreinte ou votre visage");
    load();
  };
  const removePasskey = async (id: string) => {
    if (!window.confirm("Supprimer cette clé d'accès ?")) return;
    await run("pk" + id, async () => supabase.auth.passkey.delete({ passkeyId: id }), "Clé d'accès supprimée");
  };
  const addNumber = async () => {
    const call = () => supabase.rpc("add_payout_number", { p_method: newNum.method, p_phone: newNum.phone });
    setBusy("num");
    let { data, error } = await call();
    if (error && secError(error).code === "SEC_REAUTH" && (await ask())) ({ data, error } = await call());
    setBusy(null);
    if (error) return toast.error(secError(error).text);
    const r = data as { usable_from: string };
    toast.success(new Date(r.usable_from) > new Date() ? `Numéro ajouté : utilisable le ${fmt(r.usable_from)} (délai de sécurité)` : "Numéro ajouté");
    setNewNum({ ...newNum, phone: "" }); load();
  };

  const hold = status?.withdraw_hold_until && new Date(status.withdraw_hold_until) > new Date() ? status.withdraw_hold_until : null;

  return (
    <PageShell title="Sécurité du compte" description="Protégez votre compte et votre argent : appareils, double authentification, numéros de retrait." wide>
      {dialog}
      {hold && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p><T>Retraits bloqués par sécurité jusqu'au</T> <b>{fmt(hold)}</b>. <T>Un changement sensible a eu lieu sur le compte (mot de passe, téléphone, double authentification…). Si ce n'est pas vous, cliquez « Ce n'est pas moi » ci-dessous.</T></p>
        </div>
      )}
      <ShieldBanners shield={shield} />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <Card><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><ShieldCheck className="h-5 w-5 text-accent" /><T>Connexion</T></CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <MfaSettings />
              {status && !status.has_mfa && <p className="text-xs text-muted-foreground"><T>Obligatoire pour retirer quand le solde d'un vendeur, chauffeur ou prestataire dépasse</T> {Number(status.mfa_required_balance).toLocaleString("fr-FR")} F.</p>}
              {passkeys !== null && (
                <div className="space-y-2 border-t pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium"><Fingerprint className="h-5 w-5 text-primary" /><T>Clés d'accès (passkeys)</T></span>
                    <Button size="sm" variant="outline" onClick={addPasskey} disabled={busy === "pk"}>{busy === "pk" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<T>Ajouter cet appareil</T></Button>
                  </div>
                  <p className="text-sm text-muted-foreground"><T>Connectez-vous avec votre empreinte, votre visage ou le code de votre téléphone : rien à retenir, rien à voler.</T></p>
                  {passkeys.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border border-foreground/10 p-3 text-sm">
                      <span>{p.friendly_name || "Clé d'accès"} · <span className="text-muted-foreground">{p.last_used_at ? `utilisée le ${fmt(p.last_used_at)}` : `créée le ${fmt(p.created_at)}`}</span></span>
                      <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => removePasskey(p.id)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-sm"><Link to="/reset-password" className="text-primary underline"><T>Changer mon mot de passe</T></Link></p>
            </CardContent></Card>

          <Card><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Phone className="h-5 w-5 text-primary" /><T>Numéros de retrait</T></CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground"><T>Un nouveau numéro devient utilisable 48 h après son ajout : si quelqu'un vole votre compte, il ne peut pas vider votre portefeuille tout de suite. Les numéros sont chiffrés.</T></p>
              {numbers.map((n) => (
                <div key={n.id} className="flex items-center justify-between rounded-xl border border-foreground/10 p-3 text-sm">
                  <span><b>{METHOD[n.method] ?? n.method}</b> {n.phone_masked} {new Date(n.usable_from) > new Date() ? <Badge variant="secondary" className="ml-1">dès le {fmt(n.usable_from)}</Badge> : <Badge className="ml-1">utilisable</Badge>}</span>
                  <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => run("del" + n.id, async () => supabase.rpc("delete_payout_number", { p_id: n.id }), "Numéro supprimé")}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <div className="flex flex-col gap-2 sm:flex-row">
                <select value={newNum.method} onChange={(e) => setNewNum({ ...newNum, method: e.target.value })} className="h-10 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 text-sm" aria-label="Opérateur">
                  {Object.entries(METHOD).filter(([k]) => k !== "mobile_money").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <Input type="tel" inputMode="tel" placeholder="+228 90 00 00 00" value={newNum.phone} onChange={(e) => setNewNum({ ...newNum, phone: e.target.value })} aria-label="Numéro" />
                <Button onClick={addNumber} disabled={busy === "num" || newNum.phone.replace(/\D/g, "").length < 8}>{busy === "num" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<T>Ajouter</T></Button>
              </div>
            </CardContent></Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Laptop className="h-5 w-5 text-primary" /><T>Appareils connectés</T></CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-center gap-3 rounded-xl border border-foreground/10 p-3 text-sm">
                  {/(iPhone|Android|iPad)/.test(s.device) ? <Smartphone className="h-5 w-5 shrink-0 text-muted-foreground" /> : <Laptop className="h-5 w-5 shrink-0 text-muted-foreground" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{s.device} {s.current && <Badge className="ml-1">cet appareil</Badge>}</p>
                    <p className="text-xs text-muted-foreground">{s.ip ? `${s.ip} · ` : ""}actif le {fmt(s.last_active)} · connecté le {fmt(s.created_at)}</p>
                  </div>
                  {!s.current && <Button size="sm" variant="ghost" onClick={() => run("s" + s.id, async () => supabase.rpc("revoke_my_session", { p_session: s.id }), "Appareil déconnecté")}><LogOut className="mr-1 h-4 w-4" /><T>Déconnecter</T></Button>}
                </div>
              ))}
              <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <Button variant="outline" disabled={sessions.length < 2 || !!busy} onClick={() => run("others", async () => supabase.rpc("revoke_other_sessions"), "Les autres appareils sont déconnectés")}><T>Déconnecter les autres appareils</T></Button>
                <Button variant="destructive" disabled={!!busy} onClick={notMe}><ShieldAlert className="mr-2 h-4 w-4" /><T>Ce n'est pas moi</T></Button>
              </div>
              <p className="text-xs text-muted-foreground"><T>Une alerte vous est envoyée à chaque connexion depuis un nouvel appareil.</T></p>
            </CardContent></Card>

          <Card><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><History className="h-5 w-5 text-primary" /><T>Historique de sécurité</T></CardTitle></CardHeader>
            <CardContent>
              {events.length === 0 ? <p className="text-sm text-muted-foreground"><T>Rien à signaler.</T></p> : (
                <ul className="space-y-2 text-sm">{events.map((e, i) => (
                  <li key={i} className="flex justify-between gap-3 border-b border-foreground/5 pb-2 last:border-0">
                    <span>{EVENT_LABEL[e.kind] ?? e.kind}{typeof e.detail?.device === "string" ? ` — ${e.detail.device}` : ""}</span>
                    <span className="shrink-0 text-muted-foreground">{fmt(e.created_at)}</span>
                  </li>))}</ul>
              )}
            </CardContent></Card>

          <VaultCard shield={shield} onChange={reloadShield} />
          <PendingWithdrawals />
          <ActivityLog />
          <Card><CardContent className="space-y-2 p-4 text-sm">
            <p className="flex items-center gap-2 font-medium"><Lock className="h-4 w-4" /><T>Les règles d'or</T></p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li><T>MIYASHI ne vous demandera jamais un code reçu par SMS, votre mot de passe ou votre code secret mobile money.</T></li>
              <li><T>Payez toujours dans l'application : l'argent reste bloqué jusqu'à la livraison.</T></li>
              <li><T>Un lien inconnu dans une discussion est masqué : ne le recopiez pas.</T></li>
              <li><T>Ne donnez et n'acceptez jamais d'espèces : tout se paie dans l'application.</T></li>
            </ul>
            <p><Link to="/securite/signaler" className="text-primary underline"><T>Signaler une faille de sécurité</T></Link> · <Link to="/donnees/registre" className="text-primary underline"><T>Registre des traitements de données</T></Link></p>
          </CardContent></Card>
        </div>
      </div>
    </PageShell>
  );
}
