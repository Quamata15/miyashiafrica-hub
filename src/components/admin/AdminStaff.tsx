// Staff tools: withdrawals desk (finance), four-eyes approvals, team roles, audit-chain check,
// vulnerability reports and status incidents.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { secError } from "@/lib/security";
import CrudTable from "@/components/admin/CrudTable";
import { CheckCircle2, Eye, Loader2, ShieldCheck, ShieldAlert, UserPlus, XCircle } from "lucide-react";

const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} F`;
const when = (d: string | null) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");

/** When an admin action needs a second person, offer to send it for approval. Returns true when handled. */
export async function askSecondApproval(e: unknown, action: string, payload: Record<string, unknown>, amount?: number) {
  const err = secError(e);
  if (err.code !== "APPROVAL_REQUIRED") return false;
  const reason = window.prompt(`${err.text}\n\nExpliquez en une phrase pourquoi cette action est nécessaire. Un autre administrateur ou la finance devra la valider.`);
  if (reason === null) return true;
  const { error } = await supabase.rpc("admin_request_approval", { p_action: action, p_payload: payload as Json, p_amount: amount ?? 0, p_reason: reason });
  if (error) toast.error(secError(error).text); else toast.success("Demande envoyée. Elle sera exécutée dès qu'une autre personne l'aura validée.");
  return true;
}

type Withdrawal = { id: string; user_id: string; full_name: string; amount: number; method: string; phone_masked: string; status: string; created_at: string; flags: string[]; verified: boolean; account_age_days: number };

export function AdminWithdrawals() {
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<Withdrawal[] | null>(null);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    setRows(null);
    supabase.rpc("admin_withdrawals", { p_status: status }).then(({ data, error }) => { if (error) toast.error(secError(error).text); setRows((data as Withdrawal[]) ?? []); });
  }, [status]);
  useEffect(load, [load]);

  const reveal = async (id: string) => {
    const { data, error } = await supabase.rpc("admin_reveal_payout", { p_tx: id });
    if (error) return toast.error(secError(error).text);
    setShown((s) => ({ ...s, [id]: String(data ?? "") }));
  };
  const decide = async (w: Withdrawal, decision: "paid" | "rejected") => {
    const note = decision === "rejected" ? window.prompt("Motif du refus (visible par l'utilisateur) :") : window.prompt("Référence du transfert Mobile Money (facultatif) :") ?? "";
    if (decision === "rejected" && !note) return;
    setBusy(w.id);
    const { error } = await supabase.rpc("admin_withdrawal_decide", { p_tx: w.id, p_decision: decision, p_note: note ?? undefined });
    setBusy(null);
    if (error) {
      if (await askSecondApproval(error, "withdrawal_pay", { tx: w.id, note }, w.amount)) return;
      return toast.error(secError(error).text);
    }
    toast.success(decision === "paid" ? "Retrait marqué payé" : "Retrait refusé, montant recrédité");
    load();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {[["pending", "À payer"], ["completed", "Payés"], ["failed", "Refusés"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={status === k ? "default" : "outline"} onClick={() => setStatus(k)}>{l}</Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Le numéro complet n'apparaît qu'à la demande, et chaque consultation est enregistrée dans le journal. Les gros montants demandent l'accord d'une deuxième personne.</p>
      {rows === null ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : rows.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Aucun retrait dans cette liste.</CardContent></Card>
      ) : rows.map((w) => (
        <Card key={w.id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{fcfa(w.amount)} · {w.full_name || "Utilisateur"}</p>
            <p className="text-xs text-muted-foreground">{w.method} · {shown[w.id] ?? w.phone_masked} · {when(w.created_at)} · compte de {w.account_age_days} j {w.verified ? "· vérifié" : ""}</p>
            {w.flags?.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{w.flags.map((f) => <Badge key={f} variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">{f}</Badge>)}</div>}
          </div>
          {w.status === "pending" && (
            <div className="flex flex-wrap gap-2">
              {!shown[w.id] && <Button size="sm" variant="ghost" onClick={() => reveal(w.id)}><Eye className="mr-1 h-4 w-4" />Voir le numéro</Button>}
              <Button size="sm" disabled={busy === w.id} onClick={() => decide(w, "paid")}><CheckCircle2 className="mr-1 h-4 w-4" />Payé</Button>
              <Button size="sm" variant="outline" disabled={busy === w.id} onClick={() => decide(w, "rejected")}><XCircle className="mr-1 h-4 w-4" />Refuser</Button>
            </div>
          )}
        </CardContent></Card>
      ))}
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  resolve_dispute: "Trancher un litige", admin_resolve_mobility: "Rembourser une course", apply_sanction_lift: "Lever une sanction",
  admin_lift_rider_suspension: "Lever la suspension d'un client transport", withdrawal_pay: "Payer un retrait",
};
type Approval = { id: string; action: string; amount: number; status: string; reason: string; requester: string; decider: string; mine: boolean; created_at: string; decided_at: string; error: string; note: string };

export function AdminApprovals() {
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<Approval[] | null>(null);
  const load = useCallback(() => {
    setRows(null);
    supabase.rpc("admin_approvals_list", { p_status: status }).then(({ data, error }) => { if (error) toast.error(secError(error).text); setRows((data as Approval[]) ?? []); });
  }, [status]);
  useEffect(load, [load]);
  const decide = async (a: Approval, approve: boolean) => {
    const note = approve ? "" : window.prompt("Pourquoi refusez-vous ?") ?? "";
    const { data, error } = await supabase.rpc("admin_decide_approval", { p_id: a.id, p_approve: approve, p_note: note || undefined });
    if (error) return toast.error(secError(error).text);
    const r = data as { status: string; error?: string };
    if (r.status === "failed") toast.error(`L'action a échoué : ${r.error}`); else toast.success(approve ? "Validé et exécuté" : "Refusé");
    load();
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {[["pending", "En attente"], ["approved", "Validées"], ["rejected", "Refusées"], ["failed", "Échouées"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={status === k ? "default" : "outline"} onClick={() => setStatus(k)}>{l}</Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Règle des quatre yeux : les remboursements, paiements et levées de sanction importants doivent être validés par une autre personne que celle qui les demande.</p>
      {rows === null ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : rows.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Rien à valider.</CardContent></Card>
      ) : rows.map((a) => (
        <Card key={a.id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{ACTION_LABEL[a.action] ?? a.action}{a.amount > 0 ? ` · ${fcfa(a.amount)}` : ""}</p>
            <p className="text-xs text-muted-foreground">Demandé par {a.requester || "?"} le {when(a.created_at)}{a.decider ? ` · décidé par ${a.decider}` : ""}</p>
            {a.reason && <p className="mt-1 text-sm">« {a.reason} »</p>}
            {a.error && <p className="mt-1 text-xs text-destructive">{a.error}</p>}
          </div>
          {a.status === "pending" && (a.mine ? <Badge variant="outline">Votre demande</Badge> : (
            <div className="flex gap-2">
              <Button size="sm" onClick={() => decide(a, true)}><CheckCircle2 className="mr-1 h-4 w-4" />Valider</Button>
              <Button size="sm" variant="outline" onClick={() => decide(a, false)}><XCircle className="mr-1 h-4 w-4" />Refuser</Button>
            </div>
          ))}
        </CardContent></Card>
      ))}
    </div>
  );
}

const TEAMS = [["support", "Support"], ["moderator", "Modération"], ["finance", "Finance"]] as const;
type Staff = { user_id: string; full_name: string; teams: string[]; has_mfa: boolean };

export function AdminTeam() {
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [email, setEmail] = useState("");
  const load = useCallback(() => { supabase.rpc("admin_staff_list").then(({ data }) => setRows((data as Staff[]) ?? [])); }, []);
  useEffect(load, [load]);
  const set = async (user: string, team: string, on: boolean) => {
    const { error } = await supabase.rpc("admin_set_staff_role", { p_user: user, p_team: team, p_on: on });
    if (error) toast.error(secError(error).text); else load();
  };
  const add = async (team: string) => {
    const { data, error } = await supabase.rpc("admin_find_user", { p_email: email.trim() });
    if (error || !data) return toast.error("Aucun compte avec cet e-mail");
    await set(data, team, true); setEmail("");
  };
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle className="text-base">Ajouter un membre</CardTitle></CardHeader><CardContent className="space-y-2">
        <Input type="email" placeholder="E-mail du compte" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="flex flex-wrap gap-2">{TEAMS.map(([k, l]) => <Button key={k} size="sm" variant="outline" disabled={!email.includes("@")} onClick={() => add(k)}><UserPlus className="mr-1 h-4 w-4" />{l}</Button>)}</div>
        <p className="text-xs text-muted-foreground">Chaque équipe ne voit que ses sections. Un membre doit activer la double authentification pour agir. Seul un administrateur gère l'équipe.</p>
      </CardContent></Card>
      {rows === null ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : rows.map((s) => (
        <Card key={s.user_id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{s.full_name || "Sans nom"}</p>
            <p className={`text-xs ${s.has_mfa ? "text-emerald-600" : "text-destructive"}`}>{s.has_mfa ? "Double authentification active" : "Pas de double authentification : ne peut pas agir"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.teams.includes("admin") && <Badge>Administrateur</Badge>}
            {TEAMS.map(([k, l]) => <Button key={k} size="sm" variant={s.teams.includes(k) ? "default" : "outline"} onClick={() => set(s.user_id, k, !s.teams.includes(k))}>{l}</Button>)}
          </div>
        </CardContent></Card>
      ))}
    </div>
  );
}

export function AuditChainCheck() {
  const [r, setR] = useState<{ ok: boolean; checked: number; broken_at?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_verify_audit_chain");
    setBusy(false);
    if (error) return toast.error(secError(error).text);
    setR(data as typeof r);
  };
  return (
    <Card className="mb-4"><CardContent className="flex flex-wrap items-center gap-3 p-4">
      {r?.ok === false ? <ShieldAlert className="h-5 w-5 text-destructive" /> : <ShieldCheck className="h-5 w-5 text-primary" />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Journal infalsifiable</p>
        <p className="text-xs text-muted-foreground">{r ? (r.ok ? `Intact : ${r.checked} actions vérifiées, aucune modification ni suppression.` : `Rupture détectée à l'entrée ${r.broken_at}. Prévenez l'équipe technique.`) : "Chaque action d'administration est chaînée à la précédente. Vérifiez qu'aucune ligne n'a été modifiée."}</p>
      </div>
      <Button size="sm" variant="outline" disabled={busy} onClick={run}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Vérifier"}</Button>
    </CardContent></Card>
  );
}

type Vuln = { id: string; title: string; details: string; contact: string | null; status: string; created_at: string };
export function VulnReportsAdmin() {
  const [rows, setRows] = useState<Vuln[]>([]);
  const load = useCallback(() => { supabase.from("vulnerability_reports").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setRows((data as Vuln[]) ?? [])); }, []);
  useEffect(load, [load]);
  const set = async (id: string, status: string) => { await supabase.from("vulnerability_reports").update({ status }).eq("id", id); load(); };
  if (!rows.length) return null;
  return (
    <Card className="mb-4"><CardHeader><CardTitle className="text-base">Failles signalées</CardTitle></CardHeader><CardContent className="space-y-3">
      {rows.map((v) => (
        <div key={v.id} className="rounded-xl border p-3">
          <div className="flex flex-wrap items-center gap-2"><p className="flex-1 font-semibold">{v.title}</p><Badge variant="outline">{v.status}</Badge></div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{v.details}</p>
          <p className="mt-1 text-xs text-muted-foreground">{when(v.created_at)}{v.contact ? ` · ${v.contact}` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-2">{[["confirmed", "Confirmée"], ["fixed", "Corrigée"], ["invalid", "Non valable"]].map(([k, l]) => <Button key={k} size="sm" variant="outline" onClick={() => set(v.id, k)}>{l}</Button>)}</div>
        </div>
      ))}
    </CardContent></Card>
  );
}

type Incident = { id: string; title: string; message: string | null; severity: string; started_at: string; resolved_at: string | null };
export function IncidentsAdmin() {
  const [rows, setRows] = useState<Incident[]>([]);
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("minor");
  const load = useCallback(() => { supabase.from("status_incidents").select("*").order("started_at", { ascending: false }).limit(20).then(({ data }) => setRows((data as Incident[]) ?? [])); }, []);
  useEffect(load, [load]);
  const add = async () => {
    const { error } = await supabase.from("status_incidents").insert({ title: title.trim(), severity });
    if (error) return toast.error(error.message);
    setTitle(""); load();
  };
  const resolve = async (id: string) => { await supabase.from("status_incidents").update({ resolved_at: new Date().toISOString() }).eq("id", id); load(); };
  return (
    <Card className="mb-4"><CardHeader><CardTitle className="text-base">Incidents affichés sur la page d'état</CardTitle></CardHeader><CardContent className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-48 flex-1" placeholder="Ex. Paiements Mobile Money lents" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select className="h-10 rounded-md border bg-background px-2 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Gravité">
          <option value="minor">Mineur</option><option value="major">Majeur</option><option value="maintenance">Maintenance</option>
        </select>
        <Button disabled={title.trim().length < 4} onClick={add}>Publier</Button>
      </div>
      {rows.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
          <span className="flex-1">{i.title} <span className="text-xs text-muted-foreground">· {when(i.started_at)}</span></span>
          {i.resolved_at ? <Badge variant="outline">Résolu</Badge> : <Button size="sm" variant="outline" onClick={() => resolve(i.id)}>Marquer résolu</Button>}
        </div>
      ))}
    </CardContent></Card>
  );
}

// Local-language strings (#26): French text is the key; native speakers correct and mark as reviewed.
export function AdminTranslations() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Ces textes remplacent le français quand un visiteur choisit Éwé, Fon, Wolof, Haoussa ou Yoruba dans ses préférences. Les premiers mots ont été proposés automatiquement : faites-les relire par une personne qui parle la langue, puis cochez « Relu ».</p>
      <CrudTable table="ui_translations" pk="lang,key" order="lang" defaults={{ lang: "ee", reviewed: false }} fields={[
        { key: "lang", label: "Langue", type: "select", required: true, options: [["ee", "Éwé"], ["fon", "Fon"], ["wo", "Wolof"], ["ha", "Haoussa"], ["yo", "Yoruba"]] },
        { key: "key", label: "Texte français (exact)", required: true, placeholder: "Accueil" },
        { key: "value", label: "Traduction", required: true },
        { key: "reviewed", label: "Relu", type: "bool" },
      ]} />
    </div>
  );
}
