// "Accès console" (primary admin only): approve or remove devices, optional network rules (IP list, countries),
// unlock accounts and read the console journal. Every rule is enforced by the database.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { CheckCircle2, Globe, Loader2, LockOpen, MonitorSmartphone, Plus, ScrollText, Trash2, XCircle } from "lucide-react";

type Device = { id: string; user: string; teams: string[]; label: string; status: "pending" | "approved" | "revoked"; code: string; created_at: string;
  created_ip: string | null; created_country: string | null; last_seen_at: string | null; last_ip: string | null; last_country: string | null; current: boolean };
type Overview = {
  settings: { ip_allowlist_on: boolean; countries: string[]; max_attempts: number; lock_minutes: number };
  my_ip: string | null; my_country: string | null; devices: Device[];
  allowlist: { id: string; cidr: string; label: string | null; created_at: string }[];
  locks: { user_id: string; user: string; locked_until: string }[];
  events: { at: string; user: string | null; kind: string; ip: string | null; country: string | null; detail: string | null }[];
};

const when = (d: string | null) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const KIND: Record<string, string> = {
  device_bootstrap: "Premier appareil validé", device_pending: "Appareil en attente", device_approved: "Appareil validé", device_revoked: "Appareil retiré",
  device_rejected: "Appareil refusé", "fail:mfa": "Code 2FA faux", "fail:network": "Réseau refusé", "fail:revoked_device": "Appareil retiré utilisé",
  "fail:too_many_devices": "Trop d'appareils en attente", "fail:other": "Échec", locked: "Console bloquée", unlocked: "Console débloquée",
  network_rules: "Règles réseau modifiées", ip_allowed: "Adresse ajoutée", ip_removed: "Adresse retirée", recovery: "Accès principal réinitialisé",
};
const STATUS: Record<Device["status"], { label: string; cls: string }> = {
  pending: { label: "En attente", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  approved: { label: "Validé", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  revoked: { label: "Retiré", cls: "bg-muted text-muted-foreground" },
};

export default function AdminConsoleSecurity() {
  const [o, setO] = useState<Overview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cidr, setCidr] = useState("");
  const [cidrLabel, setCidrLabel] = useState("");
  const [countries, setCountries] = useState("");
  const load = useCallback(() => {
    supabase.rpc("console_admin_overview").then(({ data, error }) => {
      if (error) return toast.error(error.message);
      const v = data as Overview;
      setO(v); setCountries((v.settings.countries ?? []).join(", "));
    });
  }, []);
  useEffect(load, [load]);

  const run = async (key: string, call: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(key);
    const { error } = await call();
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(ok); load();
  };

  if (!o) return <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  const pending = o.devices.filter((d) => d.status === "pending");
  const others = o.devices.filter((d) => d.status !== "pending");
  const list = (countries.match(/[A-Za-z]{2}/g) ?? []).map((c) => c.toUpperCase());
  const decide = (d: Device, action: "approve" | "reject" | "revoke", ok: string) =>
    run(d.id + action, () => supabase.rpc("console_decide_device", { p_device: d.id, p_action: action }), ok);

  const DeviceRow = ({ d }: { d: Device }) => (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{d.label} <span className="font-normal text-muted-foreground">· {d.user} ({d.teams.join(", ") || "sans équipe"})</span>{d.current && <Badge variant="outline" className="ml-2">cet appareil</Badge>}</p>
        <p className="text-xs text-muted-foreground">Code <span className="font-mono font-semibold">{d.code}</span> · demandé le {when(d.created_at)} depuis {d.created_ip ?? "?"} {d.created_country ?? ""}
          {d.last_seen_at && <> · vu le {when(d.last_seen_at)} ({d.last_ip ?? "?"} {d.last_country ?? ""})</>}</p>
      </div>
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[d.status].cls}`}>{STATUS[d.status].label}</span>
      {d.status === "pending" && <>
        <Button size="sm" disabled={!!busy} onClick={() => decide(d, "approve", "Appareil validé")}><CheckCircle2 className="mr-1 h-4 w-4" />Valider</Button>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => decide(d, "reject", "Demande refusée")}><XCircle className="mr-1 h-4 w-4" />Refuser</Button>
      </>}
      {d.status === "approved" && !d.current && (
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { if (window.confirm(`Retirer l'accès de « ${d.label} » ?`)) void decide(d, "revoke", "Appareil retiré"); }}><Trash2 className="mr-1 h-4 w-4" />Retirer</Button>
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><MonitorSmartphone className="h-5 w-5 text-primary" />Appareils de la console</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Mot de passe + code 2FA ne suffisent pas : la console ne s'ouvre que sur un appareil que vous avez validé. Comparez le code affiché sur l'écran de la personne avant de valider.</p>
          {pending.length > 0 && <><p className="text-sm font-semibold">À valider ({pending.length})</p><ul className="space-y-2">{pending.map((d) => <DeviceRow key={d.id} d={d} />)}</ul></>}
          <ul className="space-y-2">{others.map((d) => <DeviceRow key={d.id} d={d} />)}</ul>
          {!o.devices.length && <p className="text-sm text-muted-foreground">Aucun appareil.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Globe className="h-5 w-5 text-primary" />Réseau privé (facultatif)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Votre connexion actuelle : <b>{o.my_ip ?? "inconnue"}</b> ({o.my_country ?? "pays inconnu"}). Les règles s'appliquent à toute l'équipe ; vous ne pouvez pas activer une règle qui vous bloquerait.</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">Liste blanche d'adresses IP</span>
              <Switch checked={o.settings.ip_allowlist_on} disabled={!!busy} aria-label="Activer la liste blanche d'adresses IP"
                onCheckedChange={(v) => run("ipon", () => supabase.rpc("console_set_network", { p_ip_allowlist_on: v, p_countries: o.settings.countries }), v ? "Liste blanche activée" : "Liste blanche désactivée")} />
            </div>
            <ul className="space-y-1">
              {o.allowlist.map((a) => (
                <li key={a.id} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                  <span className="font-mono">{a.cidr}</span><span className="flex-1 truncate text-muted-foreground">{a.label}</span>
                  <Button size="icon" variant="ghost" aria-label={`Retirer ${a.cidr}`} disabled={!!busy} onClick={() => run(a.id, () => supabase.rpc("console_remove_ip", { p_id: a.id }), "Adresse retirée")}><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("add", () => supabase.rpc("console_allow_ip", { p_cidr: cidr, p_label: cidrLabel }), "Adresse ajoutée").then(() => { setCidr(""); setCidrLabel(""); }); }}>
              <Input className="w-44" value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="41.207.10.5 ou /24" aria-label="Adresse ou plage IP" />
              <Input className="min-w-0 flex-1" value={cidrLabel} onChange={(e) => setCidrLabel(e.target.value)} placeholder="Bureau Lomé" aria-label="Nom" maxLength={60} />
              <Button type="submit" variant="outline" disabled={!!busy || !cidr.trim()}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>
              {o.my_ip && !o.allowlist.some((a) => a.cidr.split("/")[0] === o.my_ip) && (
                <Button type="button" variant="secondary" disabled={!!busy} onClick={() => run("mine", () => supabase.rpc("console_allow_ip", { p_cidr: o.my_ip!, p_label: "Ma connexion" }), "Votre adresse est ajoutée")}>Ajouter mon adresse</Button>
              )}
            </form>
            <p className="text-xs text-muted-foreground">Les box internet changent souvent d'adresse : ajoutez une plage (/24) ou activez plutôt la règle des pays.</p>
          </div>
          <div className="space-y-2">
            <span className="text-sm font-semibold">Pays autorisés</span>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("cc", () => supabase.rpc("console_set_network", { p_ip_allowlist_on: o.settings.ip_allowlist_on, p_countries: list }), list.length ? `Pays autorisés : ${list.join(", ")}` : "Tous les pays autorisés"); }}>
              <Input className="min-w-0 flex-1" value={countries} onChange={(e) => setCountries(e.target.value)} placeholder="TG, BJ, CI (vide = tous)" aria-label="Codes pays autorisés" />
              <Button type="submit" variant="outline" disabled={!!busy}>Enregistrer</Button>
            </form>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><LockOpen className="h-5 w-5 text-primary" />Comptes bloqués</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">{o.settings.max_attempts} échecs en une heure (code 2FA faux, appareil retiré, réseau refusé) ferment la console du compte pendant {o.settings.lock_minutes} minutes.</p>
          {o.locks.length ? o.locks.map((l) => (
            <div key={l.user_id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="flex-1">{l.user} · jusqu'à {when(l.locked_until)}</span>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(l.user_id, () => supabase.rpc("console_unlock", { p_user: l.user_id }), "Compte débloqué")}>Débloquer</Button>
            </div>
          )) : <p className="text-sm text-muted-foreground">Aucun compte bloqué.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ScrollText className="h-5 w-5 text-primary" />Journal de la console</CardTitle></CardHeader>
        <CardContent>
          {o.events.length ? (
            <ul className="divide-y text-sm">
              {o.events.map((e, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 py-1.5">
                  <span className="w-28 shrink-0 text-xs text-muted-foreground">{when(e.at)}</span>
                  <span className="font-medium">{KIND[e.kind] ?? e.kind}</span>
                  <span className="text-muted-foreground">{e.user ?? ""} {e.ip ? `· ${e.ip}` : ""} {e.country ?? ""} {e.detail ? `· ${e.detail}` : ""}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Rien pour l'instant.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
