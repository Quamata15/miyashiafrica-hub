// Rental company / fleet owner space: agency profile and public page, fleet with revenue, occupancy and papers,
// drivers (invite by code, share, vehicle), rental bookings (driver, check-in / check-out), maintenance log and reminders.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { mrpc, STATUS_LABEL, STATUS_TONE, when } from "@/lib/mobility";
import { AGENCY_STATUS, DOCS_LABEL, MAINTENANCE_KINDS, type Agency, type Booking, type FleetSpace } from "@/lib/mobility-spaces";
import PageShell from "@/components/layout/PageShell";
import MiniBars from "@/components/transport/MiniBars";
import InspectionPanel from "@/components/transport/InspectionPanel";
import TripView from "@/components/transport/TripView";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { AlertTriangle, Building2, Copy, ExternalLink, ImagePlus, Loader2, Plus, Trash2, UserPlus, Users, Wrench } from "lucide-react";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type AgencyForm = { name: string; city: string; country: string; address: string; opening_hours: string; license_number: string; description: string;
  logo_url: string; cover_url: string; default_driver_share: string };
const toForm = (a: Agency | null): AgencyForm => ({ name: a?.name ?? "", city: a?.city ?? "", country: a?.country ?? "TG", address: a?.address ?? "",
  opening_hours: a?.opening_hours ?? "", license_number: a?.license_number ?? "", description: a?.description ?? "", logo_url: a?.logo_url ?? "",
  cover_url: a?.cover_url ?? "", default_driver_share: String(a?.default_driver_share ?? 30) });

function AgencyEditor({ agency, onSaved }: { agency: Agency | null; onSaved: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [f, setF] = useState<AgencyForm>(toForm(agency));
  const [busy, setBusy] = useState(false);
  const set = (k: keyof AgencyForm, v: string) => setF((p) => ({ ...p, [k]: v }));
  const img = async (k: "logo_url" | "cover_url", file?: File) => {
    if (!file || !user) return;
    try { set(k, await uploadFile("product-media", user.id, file)); } catch (e) { toast.error(errMsg(e)); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await mrpc<{ status: string; masked: boolean }>("save_mobility_agency", { p: f });
      toast.success(r.status === "approved" ? "Agence mise à jour" : "Agence enregistrée : MIYASHI la vérifie avant de l'afficher");
      if (r.masked) toast.info("Les numéros et liens ont été retirés de la description : les clients réservent dans l'app.");
      onSaved();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor="ag-name"><T>{"Nom de l'agence"}</T></Label><Input id="ag-name" required maxLength={80} value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
      <div><Label htmlFor="ag-city"><T>{"Ville"}</T></Label><Input id="ag-city" required value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
      <div><Label htmlFor="ag-addr"><T>{"Quartier / repère"}</T></Label><Input id="ag-addr" maxLength={200} value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
      <div><Label htmlFor="ag-hours"><T>{"Horaires"}</T></Label><Input id="ag-hours" maxLength={120} placeholder={trUi("Lun–Sam 8 h–19 h")} value={f.opening_hours} onChange={(e) => set("opening_hours", e.target.value)} /></div>
      <div><Label htmlFor="ag-lic"><T>{"N° d'agrément / RCCM"}</T></Label><Input id="ag-lic" maxLength={60} value={f.license_number} onChange={(e) => set("license_number", e.target.value)} /></div>
      <div><Label htmlFor="ag-share"><T>{"Part des chauffeurs par défaut (%)"}</T></Label><Input id="ag-share" inputMode="numeric" value={f.default_driver_share} onChange={(e) => set("default_driver_share", e.target.value.replace(/[^\d.]/g, ""))} /></div>
      <div className="sm:col-span-2"><Label htmlFor="ag-desc"><T>{"Présentation"}</T></Label><Textarea id="ag-desc" rows={3} maxLength={1500} value={f.description} onChange={(e) => set("description", e.target.value)}
        placeholder={trUi("Vos véhicules, vos services (aéroport, mariages, longue durée…). Pas de numéro : les clients réservent dans l'app.")} /></div>
      {(["logo_url", "cover_url"] as const).map((k) => (
        <label key={k} className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed p-2 text-sm">
          {f[k] ? <img src={f[k]} alt="" className="h-12 w-12 rounded object-cover" /> : <ImagePlus className="h-6 w-6 text-muted-foreground" />}
          {k === "logo_url" ? trUi("Logo") : trUi("Photo de couverture")}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => img(k, e.target.files?.[0])} />
        </label>
      ))}
      <Button className="sm:col-span-2" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{agency ? trUi("Enregistrer") : trUi("Créer mon agence")}</Button>
    </form>
  );
}

function MaintenanceForm({ vehicles, onSaved }: { vehicles: FleetSpace["vehicles"]; onSaved: () => void }) {
  const { t: trUi } = useT();
  const [f, setF] = useState({ vehicle_id: vehicles[0]?.id ?? "", kind: "vidange", done_on: new Date().toISOString().slice(0, 10), km: "", cost: "", next_due_on: "", next_due_km: "", note: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await mrpc("save_mobility_maintenance", { p: f }); toast.success("Entretien enregistré"); setF({ ...f, km: "", cost: "", next_due_on: "", next_due_km: "", note: "" }); onSaved(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <select className="h-10 rounded-md border bg-background px-2 text-sm" aria-label={trUi("Véhicule")} value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>
        {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <select className="h-10 rounded-md border bg-background px-2 text-sm" aria-label={trUi("Type d'entretien")} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
        {Object.entries(MAINTENANCE_KINDS).map(([k, l]) => <option key={k} value={k}>{trUi(l)}</option>)}
      </select>
      <Input type="date" aria-label={trUi("Date")} value={f.done_on} onChange={(e) => setF({ ...f, done_on: e.target.value })} />
      <Input inputMode="numeric" placeholder={trUi("Coût (FCFA)")} aria-label={trUi("Coût")} value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value.replace(/\D/g, "") })} />
      <Input inputMode="numeric" placeholder={trUi("Compteur (km)")} aria-label={trUi("Kilométrage")} value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, "") })} />
      <div><Label htmlFor="m-next" className="text-xs"><T>{"Prochain entretien le"}</T></Label><Input id="m-next" type="date" value={f.next_due_on} onChange={(e) => setF({ ...f, next_due_on: e.target.value })} /></div>
      <Input inputMode="numeric" placeholder={trUi("ou à (km)")} aria-label={trUi("Prochain entretien au kilométrage")} value={f.next_due_km} onChange={(e) => setF({ ...f, next_due_km: e.target.value.replace(/\D/g, "") })} className="self-end" />
      <Input placeholder={trUi("Note (garage, pièces…)")} aria-label={trUi("Note")} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className="self-end" />
      <Button className="sm:col-span-4" disabled={busy || !f.vehicle_id} onClick={save}><Plus className="mr-1 h-4 w-4" /><T>{"Ajouter l'entretien"}</T></Button>
    </div>
  );
}

export default function TransportAgency() {
  const sp = useSpaces();
  const { t: trUi } = useT();
  const [s, setS] = useState<FleetSpace | null>(null);
  const [edit, setEdit] = useState(false);
  const [trip, setTrip] = useState<Booking | null>(null);
  const [shares, setShares] = useState<Record<string, string>>({});
  const load = useCallback(() => mrpc<FleetSpace>("mobility_fleet_space").then(setS).catch((e) => toast.error(errMsg(e))), []);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);

  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try { await mrpc(fn, args); toast.success(ok); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const invite = async () => {
    try {
      const r = await mrpc<{ code: string }>("agency_create_invite");
      const link = `${window.location.origin}/transport/chauffeur?code=${r.code}`;
      await navigator.clipboard?.writeText(link).catch(() => undefined);
      toast.success(`Code ${r.code} copié avec son lien : envoyez-le à votre chauffeur (valable 7 jours)`);
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };

  if (!s) return <PageShell title={trUi("Espace agence de location")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const a = s.agency;
  if (!a) return (
    <PageShell title={trUi("Créer mon agence de location")} description="Flotte de véhicules, chauffeurs salariés ou partenaires, réservations et cautions payées dans l'app.">
      <Card><CardContent className="space-y-3 p-4">
        <ul className="grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
          <li><T>{"✔ Page publique de votre agence avec toute votre flotte"}</T></li><li><T>{"✔ Chauffeurs invités par code, part de chaque course versée automatiquement"}</T></li>
          <li><T>{"✔ Réservations, cautions et états des lieux signés dans l'app"}</T></li><li><T>{"✔ Carnet d'entretien avec rappels et rentabilité par véhicule"}</T></li>
        </ul>
        {sp.loading || sp.can("drive") ? <AgencyEditor agency={null} onSaved={load} /> : <SpaceLocked feature="drive" className="mx-0 max-w-none" title={trUi("Pour créer une agence de location, activez l'espace Conducteur")} />}
        <p className="text-xs text-muted-foreground"><T>{"Un seul véhicule à louer ? Pas besoin d'agence :"}</T>{" "}<Link className="text-primary underline" to="/transport/particulier"><T>{"espace particulier"}</T></Link>.</p>
      </CardContent></Card>
    </PageShell>
  );

  const online = s.vehicles.filter((v) => v.is_available).length;
  const revenueMonth = s.vehicles.reduce((n, v) => n + Number(v.revenue_month), 0);
  const name = (id: string | null) => s.vehicles.find((v) => v.id === id)?.name ?? "";
  return (
    <PageShell wide title={a.name} description={`${a.city} · espace agence de location`}
      actions={<>
        {a.status === "approved" && <Button variant="outline" asChild><Link to={`/transport/agence/${a.slug}`}><ExternalLink className="mr-1 h-4 w-4" /><T>{"Page publique"}</T></Link></Button>}
        <Button variant="outline" onClick={() => setEdit((x) => !x)}><Building2 className="mr-1 h-4 w-4" />{edit ? trUi("Fermer") : trUi("Modifier l'agence")}</Button>
        <Button asChild><Link to="/transport/conduire"><Plus className="mr-1 h-4 w-4" /><T>{"Ajouter un véhicule"}</T></Link></Button>
      </>}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs ${AGENCY_STATUS[a.status].tone}`}><T>{AGENCY_STATUS[a.status].label}</T></span>
        {a.review_note && a.status !== "approved" && <span className="text-xs text-muted-foreground"><T>{"Note MIYASHI :"}</T>{" "}{a.review_note}</span>}
        {s.fleet_pro_until && new Date(s.fleet_pro_until) > new Date() && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"><T>{"Flotte Pro jusqu'au"}</T>{" "}{new Date(s.fleet_pro_until).toLocaleDateString("fr-FR")}</span>}
      </div>
      {edit && <Card className="mb-4"><CardContent className="p-4"><AgencyEditor agency={a} onSaved={() => { setEdit(false); load(); }} /></CardContent></Card>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[["Véhicules", `${s.vehicles.length}`, `${online} en ligne`], ["Chauffeurs", `${s.drivers.length}`, `${s.drivers.filter((d) => d.online).length} en ligne`],
          ["Réservations", `${s.bookings.length}`, `${s.bookings.filter((b) => b.status === "requested").length} à accepter`], ["Revenus du mois", fcfa(revenueMonth), "net de commission"],
          ["Portefeuille", fcfa(s.balance ?? 0), "retrait Mobile Money"]].map(([l, v, h]) => (
          <Card key={l}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-bold">{v}</p><p className="text-[11px] text-muted-foreground">{h}</p></CardContent></Card>
        ))}
      </div>

      {s.due_soon.length > 0 && (
        <Card className="mt-4 border-amber-400"><CardContent className="space-y-1 p-3 text-sm">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-amber-500" /><T>{"Entretiens à prévoir"}</T></p>
          {s.due_soon.map((d, i) => <p key={i}>{MAINTENANCE_KINDS[d.kind]} · {name(d.vehicle_id)} {" "}<T>{"· avant le"}</T>{" "}{new Date(d.next_due_on).toLocaleDateString("fr-FR")}</p>)}
        </CardContent></Card>
      )}

      <Card className="mt-4"><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Revenus et entretien sur 6 mois"}</T></CardTitle></CardHeader>
        <CardContent><MiniBars label="Revenus et dépenses par mois" data={s.revenue_months.map((m) => ({ key: m.month, short: new Date(m.month + "-01").toLocaleDateString("fr-FR", { month: "short" }), value: Number(m.revenue), second: Number(m.maintenance) }))} />
          <p className="mt-1 text-xs text-muted-foreground"><span className="inline-block h-2 w-2 rounded bg-primary/80" /> {" "}<T>{"revenus ·"}</T>{" "}<span className="inline-block h-2 w-2 rounded bg-amber-400/80" /> {" "}<T>{"entretien"}</T></p></CardContent></Card>

      <Card className="mt-4"><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Flotte"}</T></CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {s.vehicles.length === 0 ? <p className="text-sm text-muted-foreground"><T>{"Ajoutez vos véhicules : ils sont vérifiés par MIYASHI avant d'être proposés."}</T></p> : s.vehicles.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-2 text-sm">
              {v.photo_url ? <img src={v.photo_url} alt="" className="h-12 w-16 rounded object-cover" loading="lazy" /> : <div className="h-12 w-16 rounded bg-muted" />}
              <div className="min-w-[180px] flex-1">
                <p className="font-medium">{v.name}{v.plate ? ` · ${v.plate}` : ""}</p>
                <p className="text-xs text-muted-foreground">{v.kind === "rental" ? `Location ${v.with_driver ? "avec" : ""}${v.with_driver && v.self_drive ? " ou " : ""}${v.self_drive ? "sans" : ""} chauffeur` : v.kind === "car" ? trUi("Courses voiture") : trUi("Zem")}
                  {v.price_per_day ? ` · ${fcfa(v.price_per_day)}/j` : ""}{v.price_per_day_driver ? ` · ${fcfa(v.price_per_day_driver)}/j avec chauffeur` : ""} · {v.trips} {" "}<T>{"trajets"}</T>{v.ratings_count ? ` · ★ ${Number(v.rating).toFixed(1)}` : ""}</p>
              </div>
              <div className="text-xs"><p>{fcfa(v.revenue_month)} {" "}<T>{"ce mois"}</T></p><p className="text-muted-foreground">{v.kind === "rental" ? `${v.booked_days_30} j réservés / 30` : v.is_available ? trUi("en ligne") : trUi("hors ligne")} {" "}<T>{"· entretien"}</T>{" "}{fcfa(v.maintenance_cost_year)}<T>{"/an"}</T></p></div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${DOCS_LABEL[v.docs].tone}`}>{v.status === "approved" ? DOCS_LABEL[v.docs].label : v.status === "pending" ? trUi("En vérification") : v.status}</span>
              <span className="text-xs">{v.driver ? `Chauffeur : ${v.driver.name}` : ""}</span>
            </div>
          ))}
          <p className="text-xs text-muted-foreground"><T>{"Photos, prix, papiers et calendrier de chaque véhicule :"}</T>{" "}<Link className="text-primary underline" to="/transport/conduire"><T>{"gestion des véhicules"}</T></Link>.</p>
        </CardContent></Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader className="flex-row items-center justify-between pb-2"><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" /><T>{"Chauffeurs"}</T></CardTitle>
          <Button size="sm" disabled={a.status !== "approved"} onClick={invite}><UserPlus className="mr-1 h-4 w-4" /><T>{"Inviter"}</T></Button></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {a.status !== "approved" && <p className="text-xs text-muted-foreground"><T>{"Vous pourrez inviter des chauffeurs dès que l'agence est vérifiée."}</T></p>}
            {s.invites.map((i) => (
              <p key={i.code} className="flex items-center justify-between rounded-lg bg-muted/40 p-2 text-xs">
                <span><T>{"Code"}</T>{" "}<b className="font-mono">{i.code}</b> {" "}<T>{"· valable jusqu'au"}</T>{" "}{new Date(i.expires_at).toLocaleDateString("fr-FR")}</span>
                <Button size="icon" variant="ghost" aria-label={trUi("Copier le lien")} onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/transport/chauffeur?code=${i.code}`); toast.success("Lien copié"); }}><Copy className="h-3 w-3" /></Button>
              </p>
            ))}
            {s.drivers.length === 0 ? <p className="text-muted-foreground"><T>{"Aucun chauffeur. Invitez-les avec un code : ils gardent leur part de chaque course, versée automatiquement."}</T></p> : s.drivers.map((d) => (
              <div key={d.id} className="space-y-2 rounded-lg border p-2">
                <p className="flex flex-wrap justify-between gap-2"><span className="font-medium">{d.name}{d.online ? trUi(" · 🟢 en ligne") : ""}</span>
                  <span className="text-xs text-muted-foreground">{d.trips_month} {" "}<T>{"trajets ce mois"}</T>{d.rating ? ` · ★ ${d.rating}` : ""}</span></p>
                <div className="flex flex-wrap items-center gap-2">
                  <select className="h-9 rounded-md border bg-background px-2 text-xs" aria-label={`Véhicule de ${d.name}`} value={d.vehicle_id ?? ""}
                    onChange={(e) => call("agency_update_driver", { p_driver: d.id, p_vehicle: e.target.value || null, p_share: d.share_pct }, "Véhicule confié")}>
                    <option value="">{trUi("Aucun véhicule")}</option>
                    {s.vehicles.filter((v) => v.kind !== "rental" || v.with_driver).map((v) => <option key={v.id} value={v.id} disabled={!!v.driver && v.driver.id !== d.id}>{v.name}{v.driver && v.driver.id !== d.id ? ` (${v.driver.name})` : ""}</option>)}
                  </select>
                  <Input className="h-9 w-20" inputMode="numeric" aria-label={`Part de ${d.name} en %`} value={shares[d.id] ?? String(d.share_pct)} onChange={(e) => setShares({ ...shares, [d.id]: e.target.value.replace(/[^\d.]/g, "") })} />
                  <span className="text-xs">%</span>
                  {shares[d.id] !== undefined && shares[d.id] !== String(d.share_pct) && <Button size="sm" variant="outline" onClick={() => call("agency_update_driver", { p_driver: d.id, p_vehicle: d.vehicle_id, p_share: Number(shares[d.id]) }, "Part mise à jour")}><T>{"OK"}</T></Button>}
                  <Button size="icon" variant="ghost" aria-label={`Retirer ${d.name}`} onClick={() => window.confirm(`Retirer ${d.name} de l'agence ?`) && call("agency_remove_driver", { p_driver: d.id }, "Chauffeur retiré")}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Réservations de location ("}</T>{s.bookings.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.bookings.length === 0 ? <p className="text-muted-foreground"><T>{"Aucune réservation en cours."}</T></p> : s.bookings.map((b) => (
              <div key={b.id} className="space-y-1 rounded-lg border p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setTrip(b)}>{b.code} · {name(b.vehicle_id)}</button>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_TONE[b.status]}`}>{STATUS_LABEL[b.status]}</span>
                </div>
                <p className="text-xs text-muted-foreground">{b.rider_name} · {when(b.start_at)}{b.end_at ? ` → ${when(b.end_at)}` : ""} · {fcfa(b.price)}{b.deposit ? ` · caution ${fcfa(b.deposit)}` : ""}
                  {" · "}{b.pickup_done ? trUi("départ ✔") : trUi("départ à faire")}{b.status === "in_progress" ? (b.return_done ? trUi(" · retour ✔") : trUi(" · retour à faire")) : ""}</p>
                {b.with_driver && (
                  <select className="h-9 rounded-md border bg-background px-2 text-xs" aria-label={trUi("Chauffeur de la location")} value={b.driver_id ?? ""}
                    onChange={(e) => call("assign_rental_driver", { p_trip: b.id, p_driver: e.target.value || null }, "Chauffeur affecté")}>
                    <option value="">{trUi("Chauffeur : à choisir")}</option>
                    {s.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                )}
              </div>
            ))}
          </CardContent></Card>
      </div>

      <Card className="mt-4"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Wrench className="h-4 w-4" /><T>{"Carnet d'entretien"}</T></CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {s.vehicles.length > 0 && <MaintenanceForm vehicles={s.vehicles} onSaved={load} />}
          <div className="space-y-1 text-sm">
            {s.maintenance.length === 0 ? <p className="text-muted-foreground"><T>{"Notez vidanges, pneus, réparations : vous recevez un rappel 7 jours avant la prochaine échéance."}</T></p> : s.maintenance.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-1 last:border-0">
                <p>{new Date(m.done_on).toLocaleDateString("fr-FR")} · <b>{MAINTENANCE_KINDS[m.kind]}</b> · {name(m.vehicle_id)}{m.km ? ` · ${m.km.toLocaleString("fr-FR")} km` : ""} · {fcfa(m.cost)}
                  {m.next_due_on ? <span className="text-xs text-muted-foreground"> {" "}<T>{"· prochain le"}</T>{" "}{new Date(m.next_due_on).toLocaleDateString("fr-FR")}</span> : null}{m.note ? <span className="text-xs text-muted-foreground"> · {m.note}</span> : null}</p>
                <Button size="icon" variant="ghost" aria-label={trUi("Supprimer l'entretien")} onClick={() => call("delete_mobility_maintenance", { p_id: m.id }, "Entretien supprimé")}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        </CardContent></Card>

      <Dialog open={!!trip} onOpenChange={(o) => !o && setTrip(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle><T>{"Location"}</T>{" "}{trip?.code}</DialogTitle></DialogHeader>
          {trip && <div className="space-y-3"><TripView tripId={trip.id} compact onChanged={load} />
            {["accepted", "in_progress"].includes(trip.status) && <InspectionPanel tripId={trip.id} status={trip.status} side="provider" />}</div>}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
