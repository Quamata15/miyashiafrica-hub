// Company account: rides and rentals billed once a month to the company, team with monthly caps, invoices paid from the wallet.
import { T } from "@/lib/i18n";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { mrpc } from "@/lib/mobility";
import { downloadCsv, esc, printHtml } from "@/lib/exporting";
import PageShell from "@/components/layout/PageShell";
import Checklist from "@/components/spaces/Checklist";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Building2, Copy, Download, Loader2, Printer, UserMinus } from "lucide-react";
import { useSync } from "@/lib/sync";

type Member = { user_id: string; name: string; role: "owner" | "manager" | "employee"; monthly_cap: number | null; month: number };
type Invoice = { id: string; number: string; period: string; amount: number; status: "open" | "issued" | "paid"; issued_at: string | null; due_at: string | null; paid_at: string | null };
type Charge = { id: string; invoice_id: string | null; amount: number; description: string; created_at: string; employee: string };
type MyCompany = {
  company: { id: string; name: string; tax_id: string | null; city: string | null; status: "pending" | "approved" | "rejected" | "suspended"; credit_limit: number; review_note: string | null; outstanding: number };
  role: Member["role"]; my_cap: number | null; my_month: number; members: Member[] | null; invoices: Invoice[] | null; charges: Charge[];
};

const ROLE: Record<Member["role"], string> = { owner: "Titulaire", manager: "Responsable", employee: "Collaborateur" };
const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "En vérification", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
  approved: { label: "Actif", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
  rejected: { label: "Refusé", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
  suspended: { label: "Suspendu", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
};
const INV: Record<Invoice["status"], string> = { open: "Mois en cours", issued: "À payer", paid: "Payée" };
const month = (p: string) => new Date(`${p.slice(0, 7)}-15T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");

function Start({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", tax: "", city: "" });
  const [busy, setBusy] = useState(false);
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await mrpc("create_company", { p_name: f.name, p_tax_id: f.tax || null, p_city: f.city || null }); toast.success("Demande envoyée : MIYASHI vérifie votre entreprise"); onDone(); }
    catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>Créer le compte de votre entreprise</T></CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={create} className="space-y-3">
            <div><Label htmlFor="c-name"><T>Nom de l'entreprise *</T></Label><Input id="c-name" required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="c-tax"><T>N° fiscal (NIF/IFU)</T></Label><Input id="c-tax" maxLength={40} value={f.tax} onChange={(e) => setF({ ...f, tax: e.target.value })} /></div>
              <div><Label htmlFor="c-city"><T>Ville</T></Label><Input id="c-city" maxLength={80} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Envoyer la demande</Button>
          </form>
        </CardContent></Card>
      <Card><CardContent className="space-y-2 p-4 text-sm">
        <p className="font-semibold"><T>Comment ça marche</T></p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li><T>MIYASHI valide votre entreprise et fixe un plafond de dépenses.</T></li>
          <li><T>Vous invitez vos collaborateurs par un lien ; chacun peut avoir un plafond mensuel.</T></li>
          <li><T>Ils réservent courses et voitures avec chauffeur en choisissant « Compte entreprise » : rien à avancer.</T></li>
          <li><T>Une facture par mois, détaillée par collaborateur, payable depuis votre portefeuille sous 15 jours.</T></li>
        </ul>
        <p className="text-xs text-muted-foreground"><T>Vous avez reçu un lien d'invitation ? Ouvrez-le simplement : vous rejoindrez l'entreprise.</T></p>
      </CardContent></Card>
    </div>
  );
}

export default function Company() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [c, setC] = useState<MyCompany | null | undefined>(undefined);
  const [invite, setInvite] = useState<string | null>(null);
  const [caps, setCaps] = useState<Record<string, string>>({});
  const token = params.get("token");

  const load = useCallback(() => { mrpc<MyCompany | null>("my_company").then(setC).catch((e) => { toast.error(errMsg(e)); setC(null); }); }, []);
  useSync(() => load());
  useEffect(() => { if (user) load(); }, [user, load]);

  useEffect(() => {
    if (!user || !token) return;
    mrpc<{ company: string }>("join_company", { p_token: token })
      .then((r) => { toast.success(`Bienvenue chez ${r.company}`); load(); })
      .catch((e) => toast.error(errMsg(e)))
      .finally(() => setParams({}, { replace: true }));
  }, [user, token]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loading && !user) {
    nav(`/auth?next=${encodeURIComponent(`/entreprise${token ? `/rejoindre?token=${token}` : ""}`)}`, { replace: true });
    return null;
  }

  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try { await mrpc(fn, args); toast.success(ok); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const makeInvite = async (role: "employee" | "manager") => {
    try {
      const r = await mrpc<{ token: string }>("company_invite", { p_role: role });
      const url = `${window.location.origin}/entreprise/rejoindre?token=${r.token}`;
      setInvite(url);
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      toast.success("Lien copié : envoyez-le à votre collaborateur (valable 7 jours, une seule fois)");
    } catch (e) { toast.error(errMsg(e)); }
  };

  const mgr = c && (c.role === "owner" || c.role === "manager");
  const printInvoice = (i: Invoice) => {
    if (!c) return;
    const rows = c.charges.filter((x) => x.invoice_id === i.id);
    printHtml(`Facture ${i.number}`, `<p class="brand">MIYASHI · Transport entreprise</p><h1>Facture ${esc(i.number)}</h1>
      <p>${esc(c.company.name)}${c.company.tax_id ? ` · N° fiscal ${esc(c.company.tax_id)}` : ""}${c.company.city ? ` · ${esc(c.company.city)}` : ""}</p>
      <p class="muted">Période : ${esc(month(i.period))} · émise le ${esc(day(i.issued_at))}${i.due_at ? ` · à payer avant le ${esc(day(i.due_at))}` : ""} · ${esc(INV[i.status])}</p>
      <table><thead><tr><th>Date</th><th>Collaborateur</th><th>Détail</th><th class="n">Montant</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(day(r.created_at))}</td><td>${esc(r.employee)}</td><td>${esc(r.description)}</td><td class="n">${esc(fcfa(r.amount))}</td></tr>`).join("")}
      </tbody></table><div class="tot"><div>Total : <b>${esc(fcfa(i.amount))}</b></div></div>`);
  };
  const csv = () => c && downloadCsv(`depenses-${c.company.name}`, ["Date", "Collaborateur", "Détail", "Montant (FCFA)", "Facture"],
    c.charges.map((r) => [day(r.created_at), r.employee, r.description, r.amount, c.invoices?.find((i) => i.id === r.invoice_id)?.number ?? ""]));

  return (
    <PageShell title="Compte entreprise" description="Courses et locations de vos équipes, une seule facture par mois.">
      {c === undefined ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : c === null ? <Start onDone={load} /> : (
        <div className="space-y-4">
          {mgr && <Checklist space="entreprise" />}
          <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="flex items-center gap-2 text-lg font-semibold"><Building2 className="h-5 w-5 text-primary" />{c.company.name}
                <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${STATUS[c.company.status].tone}`}>{STATUS[c.company.status].label}</span></p>
              <p className="text-sm text-muted-foreground">{ROLE[c.role]}{c.company.city ? ` · ${c.company.city}` : ""}{c.company.tax_id ? ` · N° fiscal ${c.company.tax_id}` : ""}</p>
              {c.company.review_note && c.company.status !== "approved" && <p className="text-sm text-red-700 dark:text-red-300">{c.company.review_note}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><p className="text-xs text-muted-foreground"><T>Mes dépenses ce mois</T></p><p className="font-bold">{fcfa(c.my_month)}{c.my_cap != null ? <span className="font-normal text-muted-foreground"> / {fcfa(c.my_cap)}</span> : ""}</p></div>
              {mgr && <div><p className="text-xs text-muted-foreground"><T>Encours / plafond</T></p><p className="font-bold">{fcfa(c.company.outstanding)} <span className="font-normal text-muted-foreground">/ {fcfa(c.company.credit_limit)}</span></p></div>}
            </div>
          </CardContent></Card>

          {c.company.status === "approved" && (
            <p className="text-sm"><T>Pour réserver :</T> <Link className="text-primary underline" to="/transport?onglet=voiture"><T>Transport</T></Link>, puis « Compte entreprise » dans le paiement.</p>
          )}

          {mgr && c.company.status === "approved" && (
            <Card><CardHeader className="pb-2"><CardTitle className="text-base">Équipe ({c.members?.length ?? 0})</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => makeInvite("employee")}><T>Inviter un collaborateur</T></Button>
                  {c.role === "owner" && <Button size="sm" variant="outline" onClick={() => makeInvite("manager")}><T>Inviter un responsable</T></Button>}
                </div>
                {invite && (
                  <div className="flex items-center gap-2"><Input readOnly value={invite} className="h-9 text-xs" onFocus={(e) => e.target.select()} />
                    <Button size="icon" variant="outline" aria-label="Copier le lien" onClick={() => navigator.clipboard?.writeText(invite).then(() => toast.success("Copié"))}><Copy className="h-4 w-4" /></Button></div>
                )}
                <div className="divide-y divide-border rounded-lg border">
                  {(c.members ?? []).map((m) => (
                    <div key={m.user_id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                      <span className="min-w-0 flex-1"><b>{m.name}</b> · {ROLE[m.role]} · {fcfa(m.month)} ce mois</span>
                      {m.role !== "owner" && (<>
                        <Input className="h-8 w-32" inputMode="numeric" placeholder="Sans plafond" aria-label={`Plafond mensuel de ${m.name}`}
                          value={caps[m.user_id] ?? (m.monthly_cap != null ? String(m.monthly_cap) : "")} onChange={(e) => setCaps((x) => ({ ...x, [m.user_id]: e.target.value.replace(/\D/g, "") }))} />
                        <Button size="sm" variant="outline" onClick={() => run("set_company_member_cap", { p_user: m.user_id, p_cap: caps[m.user_id] ? Number(caps[m.user_id]) : null }, "Plafond enregistré")}>OK</Button>
                        <Button size="icon" variant="ghost" aria-label={`Retirer ${m.name}`} onClick={() => window.confirm(`Retirer ${m.name} de l'entreprise ?`) && run("remove_company_member", { p_user: m.user_id }, "Collaborateur retiré")}><UserMinus className="h-4 w-4" /></Button>
                      </>)}
                    </div>
                  ))}
                </div>
              </CardContent></Card>
          )}

          {mgr && (
            <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>Factures</T></CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {(c.invoices ?? []).length === 0 && <p className="text-sm text-muted-foreground"><T>Pas encore de facture : elle est créée à la première course.</T></p>}
                {(c.invoices ?? []).map((i) => (
                  <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm">
                    <span className="min-w-0 flex-1"><b>{i.number}</b> · {month(i.period)} · {fcfa(i.amount)} · {INV[i.status]}{i.status === "issued" && i.due_at ? ` avant le ${day(i.due_at)}` : ""}{i.paid_at ? ` le ${day(i.paid_at)}` : ""}</span>
                    <Button size="sm" variant="outline" onClick={() => printInvoice(i)}><Printer className="mr-1 h-4 w-4" />PDF</Button>
                    {i.status === "issued" && <Button size="sm" onClick={() => window.confirm(`Payer ${fcfa(i.amount)} depuis votre portefeuille ?`) && run("pay_company_invoice", { p_invoice: i.id }, "Facture payée")}>Payer</Button>}
                  </div>
                ))}
              </CardContent></Card>
          )}

          <Card><CardHeader className="flex-row items-center justify-between pb-2"><CardTitle className="text-base">{mgr ? "Dépenses de l'équipe" : "Mes dépenses entreprise"}</CardTitle>
            {c.charges.length > 0 && <Button size="sm" variant="outline" onClick={csv}><Download className="mr-1 h-4 w-4" />CSV</Button>}</CardHeader>
            <CardContent>
              {c.charges.length === 0 ? <p className="text-sm text-muted-foreground"><T>Aucune dépense pour l'instant.</T></p> : (
                <ul className="divide-y divide-border text-sm">
                  {c.charges.slice(0, 50).map((r) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><span>{day(r.created_at)} · {r.employee} · {r.description}</span><b className="whitespace-nowrap">{fcfa(r.amount)}</b></li>)}
                </ul>
              )}
            </CardContent></Card>

          {c.role !== "owner" && <Button variant="ghost" size="sm" onClick={() => user && window.confirm("Quitter cette entreprise ?") && run("remove_company_member", { p_user: user.id }, "Vous avez quitté l'entreprise")}><T>Quitter l'entreprise</T></Button>}
        </div>
      )}
    </PageShell>
  );
}
