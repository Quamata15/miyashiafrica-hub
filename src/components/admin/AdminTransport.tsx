// Admin → Transport: vehicles to check, disputes (refund, deposit), figures and transport prices / commissions.
import AdminTransportAgencies from "./AdminTransportAgencies";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { KINDS, mrpc, vehicleName, type Vehicle } from "@/lib/mobility";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { askSecondApproval } from "@/components/admin/AdminStaff";
import { BadgeCheck, Loader2 } from "lucide-react";
import AdminTransportSafety from "./AdminTransportSafety";
import { useSync } from "@/lib/sync";
import { InvoiceLink } from "@/components/RepairInvoice";

type Pending = Vehicle & { owner_name: string; owner_kyc: boolean; plate: string; created_at: string };
type Dispute = { id: string; code: string; kind: string; price: number; deposit_held: number; payment_mode: string; dispute_reason: string; rider: string; provider: string; completed_at: string | null; damage_amount?: number | null; damage_invoice?: string | null; damage_reported_at?: string | null };
type Overview = { pending_vehicles: Pending[]; disputes: Dispute[]; stats: { vehicles: Record<string, number> | null; online: number; trips_month: number; revenue_month: number; open_now: number } };

const SETTINGS: { key: string; label: string; unit: string }[] = [
  { key: "mobility_zem_per_km", label: "Zem : prix indicatif au km", unit: "F" },
  { key: "mobility_zem_min", label: "Zem : course minimum", unit: "F" },
  { key: "mobility_car_per_km", label: "Voiture : prix au km", unit: "F" },
  { key: "mobility_car_min", label: "Voiture : course minimum", unit: "F" },
  { key: "mobility_car_hour", label: "Voiture à disposition : prix de l'heure", unit: "F" },
  { key: "mobility_ride_commission_pct", label: "Commission courses en voiture", unit: "%" },
  { key: "mobility_rental_commission_pct", label: "Commission locations", unit: "%" },
  { key: "mobility_fleet_pro_price", label: "Flotte Pro : prix par mois", unit: "F" },
  { key: "mobility_fleet_pro_commission_pct", label: "Flotte Pro : commission", unit: "%" },
  { key: "mobility_out_of_city_pct", label: "Location hors ville : majoration", unit: "%" },
  { key: "mobility_cancel_fee", label: "Frais d'annulation tardive (voiture)", unit: "F" },
  { key: "mobility_rider_min_rating", label: "Note minimum des clients (suspension)", unit: "/5" },
  { key: "mobility_driver_min_rating", label: "Note minimum des véhicules (suspension)", unit: "/5" },
  { key: "mobility_doc_reminder_days", label: "Rappel avant expiration des papiers", unit: "jours" },
];

function DisputeRow({ d, onDone }: { d: Dispute; onDone: () => void }) {
  const [refund, setRefund] = useState("0");
  const cap = Math.min(d.deposit_held || 0, d.damage_amount ?? 0);
  const [dep, setDep] = useState(String(cap));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await mrpc("admin_resolve_mobility", { p_trip: d.id, p_refund: Number(refund) || 0, p_deposit_to_owner: Number(dep) || 0, p_note: note || null }); toast.success("Litige tranché"); onDone(); }
    catch (e) {
      if (!(await askSecondApproval(e, "admin_resolve_mobility", { trip: d.id, refund: Number(refund) || 0, deposit: Number(dep) || 0, note: note || "" }, (Number(refund) || 0) + (Number(dep) || 0)))) toast.error(errMsg(e));
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
      <p className="font-medium">#{d.code} · {d.kind} · {fcfa(d.price)} ({d.payment_mode === "cash" ? "espèces (ancienne course)" : d.payment_mode === "company" ? "entreprise" : "portefeuille"}) · client {d.rider} · {d.kind === "rental" ? "loueur" : "chauffeur"} {d.provider}</p>
      <p className="text-muted-foreground">{d.dispute_reason}</p>
      {d.deposit_held > 0 && <div className="flex flex-wrap items-center gap-2 text-xs">
        {d.damage_invoice ? <>Facture des réparations : <b>{fcfa(d.damage_amount ?? 0)}</b><InvoiceLink path={d.damage_invoice} /></> : <span className="text-muted-foreground">Aucune facture de réparation : la caution revient au client (rendue d'office 7 jours après le signalement).</span>}
      </div>}
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
        <div><Label htmlFor={`r-${d.id}`}>Rembourser au client</Label><Input id={`r-${d.id}`} inputMode="numeric" disabled={d.payment_mode === "cash"} value={refund} onChange={(e) => setRefund(e.target.value.replace(/\D/g, ""))} /></div>
        <div><Label htmlFor={`c-${d.id}`}>Caution au loueur (max {fcfa(cap)} sur {fcfa(d.deposit_held)})</Label><Input id={`c-${d.id}`} inputMode="numeric" disabled={!cap} value={dep} onChange={(e) => setDep(String(Math.min(cap, Number(e.target.value.replace(/\D/g, "")) || 0)))} /></div>
        <div><Label htmlFor={`n-${d.id}`}>Décision expliquée aux deux parties</Label><Input id={`n-${d.id}`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <Button disabled={busy} onClick={go}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Trancher</Button>
      </div>
    </div>
  );
}

export default function AdminTransport() {
  const [o, setO] = useState<Overview | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    mrpc<Overview>("admin_mobility_overview").then(setO).catch((e) => toast.error(errMsg(e)));
    supabase.from("platform_settings").select("key, value").like("key", "mobility_%").then(({ data }) => setVals(Object.fromEntries((data ?? []).map((r) => [r.key, String(r.value)]))));
  }, []);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);

  const review = async (id: string, status: string) => {
    try { await mrpc("admin_review_vehicle", { p_vehicle: id, p_status: status, p_note: notes[id] || null }); toast.success(status === "approved" ? "Véhicule validé" : "Décision enregistrée"); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const saveSettings = async () => {
    setBusy(true);
    try {
      for (const s of SETTINGS) {
        const v = Number(vals[s.key]);
        if (vals[s.key] === undefined) continue;
        if (!(v >= 0) || (s.unit === "%" && v > 50) || (s.unit === "/5" && v > 5)) throw new Error(`${s.label} : valeur invalide${s.unit === "%" ? " (0 à 50 %)" : ""}`);
        const { error } = await supabase.from("platform_settings").update({ value: v, updated_at: new Date().toISOString() }).eq("key", s.key);
        if (error) throw error;
      }
      toast.success("Tarifs transport enregistrés");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (!o) return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const s = o.stats;
  return (
    <div className="space-y-4">
      <AdminTransportSafety />
      <AdminTransportAgencies />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {KINDS.map((k) => <Card key={k.value}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{k.emoji} {k.label} validés</p><p className="text-xl font-bold">{s.vehicles?.[k.value] ?? 0}</p></CardContent></Card>)}
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">En ligne / demandes ouvertes</p><p className="text-xl font-bold">{s.online} / {s.open_now}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Ce mois : trajets · commissions</p><p className="text-xl font-bold">{s.trips_month} · {fcfa(s.revenue_month)}</p></CardContent></Card>
      </div>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Véhicules à vérifier ({o.pending_vehicles.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {o.pending_vehicles.length === 0 && <p className="text-sm text-muted-foreground">Rien à vérifier.</p>}
          {o.pending_vehicles.map((v) => (
            <div key={v.id} className="flex flex-wrap gap-3 rounded-lg border border-border p-3 text-sm">
              {v.photo_url ? <a href={v.photo_url} target="_blank" rel="noreferrer"><img src={v.photo_url} alt="" loading="lazy" className="h-20 w-28 rounded-md object-cover" /></a> : <div className="flex h-20 w-28 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">Pas de photo</div>}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{KINDS.find((k) => k.value === v.kind)?.emoji} {vehicleName(v)}{v.year ? ` (${v.year})` : ""} · <span className="font-mono">{v.plate}</span></p>
                <p className="text-muted-foreground">{v.city} · {v.seats} places · {v.operator === "company" ? `Entreprise ${v.company_name ?? ""}` : "Particulier"} · {v.owner_name}
                  {v.owner_kyc ? <span className="ml-1 text-emerald-700 dark:text-emerald-300"><BadgeCheck className="inline h-3.5 w-3.5" /> identité vérifiée</span> : <span className="ml-1 text-amber-700 dark:text-amber-300">identité non vérifiée</span>}</p>
                {v.kind === "rental" && <p className="text-xs text-muted-foreground">{v.price_per_hour ? `${fcfa(v.price_per_hour)}/h · ` : ""}{v.price_per_day_driver ? `${fcfa(v.price_per_day_driver)}/j avec chauffeur · ` : ""}{v.price_per_day ? `${fcfa(v.price_per_day)}/j sans chauffeur · ` : ""}caution {fcfa(v.deposit)}</p>}
                {v.description && <p className="text-xs">{v.description}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input className="h-8 max-w-xs" placeholder="Note au propriétaire (facultatif)" value={notes[v.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [v.id]: e.target.value }))} />
                  <Button size="sm" onClick={() => review(v.id, "approved")}>Valider</Button>
                  <Button size="sm" variant="outline" onClick={() => review(v.id, "rejected")}>Refuser</Button>
                </div>
              </div>
            </div>
          ))}
        </CardContent></Card>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Litiges transport ({o.disputes.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {o.disputes.length === 0 && <p className="text-sm text-muted-foreground">Aucun litige ouvert.</p>}
          {o.disputes.map((d) => <DisputeRow key={d.id} d={d} onDone={load} />)}
        </CardContent></Card>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Prix et commissions transport</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SETTINGS.map((x) => (
              <div key={x.key}><Label htmlFor={x.key}>{x.label} ({x.unit})</Label>
                <Input id={x.key} inputMode="decimal" value={vals[x.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [x.key]: e.target.value.replace(/[^\d.]/g, "") }))} /></div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Les zems restent gratuits (0 % de commission). Les nouveaux prix s'appliquent aux prochaines demandes.</p>
          <Button disabled={busy} onClick={saveSettings}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enregistrer</Button>
        </CardContent></Card>
    </div>
  );
}
