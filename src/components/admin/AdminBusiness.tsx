// Admin: company accounts, transport promo codes and loyalty budget, all disputes in one list (with the 48 h flag).
import { useCallback, useEffect, useState } from "react";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { mrpc } from "@/lib/mobility";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";

type Co = { id: string; name: string; tax_id: string | null; city: string | null; status: string; credit_limit: number; review_note: string | null; owner: string; created_at: string; members: number; outstanding: number; overdue: number };
const CO_STATUS: Record<string, string> = { pending: "À valider", approved: "Actif", rejected: "Refusé", suspended: "Suspendu" };

export function AdminCompanies() {
  const [rows, setRows] = useState<Co[] | null>(null);
  const [limit, setLimit] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const load = useCallback(() => { mrpc<Co[]>("admin_companies").then(setRows).catch((e) => toast.error(errMsg(e))); }, []);
  useEffect(load, [load]);
  const review = async (c: Co, status: string) => {
    try {
      await mrpc("admin_review_company", { p_company: c.id, p_status: status, p_credit_limit: limit[c.id] ? Number(limit[c.id]) : null, p_note: note[c.id] || null });
      toast.success("Décision enregistrée"); load();
    } catch (e) { toast.error(errMsg(e)); }
  };
  if (!rows) return <Loader2 className="h-5 w-5 animate-spin" />;
  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">Aucun compte entreprise pour l'instant.</p>}
      {rows.map((c) => (
        <Card key={c.id} className={c.status === "pending" ? "border-amber-400/60" : ""}><CardContent className="space-y-2 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p><b>{c.name}</b> · {CO_STATUS[c.status] ?? c.status} · titulaire {c.owner} · {c.members} membre(s){c.city ? ` · ${c.city}` : ""}{c.tax_id ? ` · N° fiscal ${c.tax_id}` : ""}</p>
            <p className="text-xs">Encours {fcfa(c.outstanding)} / plafond {fcfa(c.credit_limit)}{c.overdue > 0 ? <span className="ml-1 font-semibold text-red-700 dark:text-red-300">· en retard {fcfa(c.overdue)}</span> : null}</p>
          </div>
          {c.review_note && <p className="text-xs text-muted-foreground">Note : {c.review_note}</p>}
          <div className="flex flex-wrap items-end gap-2">
            <div><Label className="text-xs" htmlFor={`l-${c.id}`}>Plafond mensuel (F)</Label><Input id={`l-${c.id}`} className="h-8 w-36" inputMode="numeric" placeholder={String(c.credit_limit)} value={limit[c.id] ?? ""} onChange={(e) => setLimit((x) => ({ ...x, [c.id]: e.target.value.replace(/\D/g, "") }))} /></div>
            <Input className="h-8 max-w-xs" placeholder="Note à l'entreprise (facultatif)" value={note[c.id] ?? ""} onChange={(e) => setNote((x) => ({ ...x, [c.id]: e.target.value }))} />
            <Button size="sm" onClick={() => review(c, "approved")}>{c.status === "approved" ? "Mettre à jour" : "Valider"}</Button>
            {c.status !== "rejected" && c.status !== "approved" && <Button size="sm" variant="outline" onClick={() => review(c, "rejected")}>Refuser</Button>}
            {c.status === "approved" && <Button size="sm" variant="outline" onClick={() => review(c, "suspended")}>Suspendre</Button>}
          </div>
        </CardContent></Card>
      ))}
      <p className="text-xs text-muted-foreground">Les factures du mois sont émises automatiquement le 1er et doivent être payées sous 15 jours ; au-delà, le compte est suspendu jusqu'au paiement.</p>
    </div>
  );
}

type Promo = { id: string; code: string; discount_type: "percentage" | "fixed"; discount_value: number; min_order_amount: number | null; max_uses: number | null; used_count: number;
  is_active: boolean; expires_at: string; per_user_limit: number | null; first_ride_only: boolean; max_discount: number | null; budget: number | null; spent: number; description: string | null; redemptions: number };
type Promos = { promos: Promo[]; loyalty_month: number; loyalty_budget: number; promo_month: number };
const blank = { id: "", code: "", discount_type: "percentage", discount_value: "", min_order_amount: "", max_uses: "", per_user_limit: "1", first_ride_only: false, max_discount: "", budget: "", description: "", expires_at: "", is_active: true };

export function AdminPromos() {
  const [d, setD] = useState<Promos | null>(null);
  const [f, setF] = useState<Record<string, string | boolean>>(blank);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { mrpc<Promos>("admin_promos").then(setD).catch((e) => toast.error(errMsg(e))); }, []);
  useEffect(load, [load]);
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      await mrpc("admin_save_promo", { p: { ...f, expires_at: f.expires_at ? new Date(String(f.expires_at)).toISOString() : "" } });
      toast.success("Code enregistré"); setF(blank); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  const edit = (p: Promo) => setF({ ...blank, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "boolean" ? v : v == null ? "" : String(v)])), expires_at: p.expires_at.slice(0, 10) });
  const toggle = async (p: Promo) => {
    try { await mrpc("admin_save_promo", { p: { ...p, is_active: !p.is_active } }); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const num = (k: string) => ({ inputMode: "numeric" as const, value: String(f[k] ?? ""), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value.replace(/\D/g, "")) });
  if (!d) return <Loader2 className="h-5 w-5 animate-spin" />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Remises promo ce mois</p><p className="text-xl font-bold">{fcfa(d.promo_month)}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Points fidélité convertis ce mois</p><p className="text-xl font-bold">{fcfa(d.loyalty_month)} <span className="text-sm font-normal text-muted-foreground">/ {fcfa(d.loyalty_budget)}</span></p></CardContent></Card>
        <Card><CardContent className="p-3 text-xs text-muted-foreground">Le budget fidélité mensuel, la valeur d'un point et le minimum de conversion se règlent dans Paramètres (loyalty_*).</CardContent></Card>
      </div>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">{f.id ? `Modifier ${f.code}` : "Nouveau code promo transport"}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={save} className="grid gap-2 sm:grid-cols-4">
            <div><Label className="text-xs" htmlFor="pc-code">Code *</Label><Input id="pc-code" required value={String(f.code)} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="BIENVENUE" /></div>
            <div><Label className="text-xs" htmlFor="pc-type">Type</Label>
              <select id="pc-type" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={String(f.discount_type)} onChange={(e) => set("discount_type", e.target.value)}>
                <option value="percentage">Pourcentage</option><option value="fixed">Montant fixe</option></select></div>
            <div><Label className="text-xs" htmlFor="pc-val">Remise * ({f.discount_type === "percentage" ? "%" : "F"})</Label><Input id="pc-val" required {...num("discount_value")} /></div>
            <div><Label className="text-xs" htmlFor="pc-max">Remise maximum (F)</Label><Input id="pc-max" {...num("max_discount")} /></div>
            <div><Label className="text-xs" htmlFor="pc-min">Course minimum (F)</Label><Input id="pc-min" {...num("min_order_amount")} /></div>
            <div><Label className="text-xs" htmlFor="pc-uses">Utilisations au total</Label><Input id="pc-uses" {...num("max_uses")} placeholder="Illimité" /></div>
            <div><Label className="text-xs" htmlFor="pc-pu">Par personne</Label><Input id="pc-pu" {...num("per_user_limit")} /></div>
            <div><Label className="text-xs" htmlFor="pc-bud">Budget total (F)</Label><Input id="pc-bud" {...num("budget")} placeholder="Illimité" /></div>
            <div><Label className="text-xs" htmlFor="pc-exp">Expire le</Label><Input id="pc-exp" type="date" value={String(f.expires_at)} onChange={(e) => set("expires_at", e.target.value)} /></div>
            <div className="sm:col-span-2"><Label className="text-xs" htmlFor="pc-desc">Description (vue par le client)</Label><Input id="pc-desc" maxLength={200} value={String(f.description)} onChange={(e) => set("description", e.target.value)} /></div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={!!f.first_ride_only} onCheckedChange={(v) => set("first_ride_only", v)} />Première course seulement</label>
            <div className="flex gap-2 sm:col-span-4">
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enregistrer</Button>
              {f.id && <Button type="button" variant="ghost" onClick={() => setF(blank)}>Annuler</Button>}
            </div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">La remise est payée par MIYASHI : le chauffeur reçoit le prix normal. Pas de code promo sur les courses payées par une entreprise. Les codes boutique restent gérés par chaque vendeur.</p>
        </CardContent></Card>
      <div className="space-y-2">
        {d.promos.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm">
            <span className="min-w-0 flex-1"><b className="font-mono">{p.code}</b> · {p.discount_type === "percentage" ? `${p.discount_value} %` : fcfa(p.discount_value)}{p.max_discount ? ` (max ${fcfa(p.max_discount)})` : ""}
              {p.first_ride_only ? " · 1re course" : ""} · {p.redemptions} utilisation(s) · dépensé {fcfa(p.spent)}{p.budget ? ` / ${fcfa(p.budget)}` : ""} · expire le {new Date(p.expires_at).toLocaleDateString("fr-FR")}</span>
            <label className="flex items-center gap-1 text-xs"><Switch checked={p.is_active} onCheckedChange={() => toggle(p)} />{p.is_active ? "Actif" : "Coupé"}</label>
            <Button size="sm" variant="outline" onClick={() => edit(p)}>Modifier</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

type Disp = { source: "order" | "service" | "transport"; id: string; ref: string; status: string; reason: string | null; description: string | null; amount: number | null;
  opened_by: string; against: string; opened_at: string; age_hours: number; overdue: boolean; events: number; kind?: string };
const SRC: Record<Disp["source"], string> = { order: "Commande", service: "Service", transport: "Transport" };

export function AdminDisputesAll({ go }: { go: (s: string) => void }) {
  const [rows, setRows] = useState<Disp[] | null>(null);
  const [filter, setFilter] = useState<"all" | Disp["source"]>("all");
  useEffect(() => { mrpc<Disp[]>("admin_disputes_unified").then(setRows).catch((e) => toast.error(errMsg(e))); }, []);
  if (!rows) return <Loader2 className="h-5 w-5 animate-spin" />;
  const list = rows.filter((r) => filter === "all" || r.source === filter);
  const late = rows.filter((r) => r.overdue).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "order", "service", "transport"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs ${filter === k ? "border-primary bg-primary/10 font-semibold" : ""}`}>
            {k === "all" ? `Tous (${rows.length})` : `${SRC[k]} (${rows.filter((r) => r.source === k).length})`}</button>
        ))}
        {late > 0 && <span className="text-xs font-semibold text-red-700 dark:text-red-300"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />{late} sans décision depuis plus de 48 h</span>}
      </div>
      {list.length === 0 && <p className="text-sm text-muted-foreground">Aucun litige ouvert.</p>}
      {list.map((r) => (
        <Card key={`${r.source}-${r.id}`} className={r.overdue ? "border-red-500/50" : ""}><CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="min-w-0 flex-1">
            <b>{SRC[r.source]} {r.ref}</b> · {r.reason ?? "—"}{r.amount ? ` · ${fcfa(r.amount)}` : ""} · {r.opened_by} contre {r.against}
            <span className={`ml-1 text-xs ${r.overdue ? "font-semibold text-red-700 dark:text-red-300" : "text-muted-foreground"}`}>· ouvert il y a {r.age_hours} h</span>
            {r.description && <span className="block truncate text-xs text-muted-foreground">{r.description}</span>}
          </span>
          <Button size="sm" variant="outline" onClick={() => go(r.source === "transport" ? "transport" : "disputes")}>Trancher</Button>
        </CardContent></Card>
      ))}
    </div>
  );
}
