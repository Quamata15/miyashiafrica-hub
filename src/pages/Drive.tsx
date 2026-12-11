// Space for zems, drivers, taxi owners and rental companies: vehicles, going online, ride requests,
// trips in progress with navigation inside MIYASHI, rental bookings, earnings and the optional Flotte Pro plan.
import { pollMs } from "@/lib/net";
import { T } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { KINDS, mrpc, serviceLabel, STATUS_LABEL, STATUS_TONE, vehicleName, when, type Job, type MobilityExtras, type MobilityKind, type MyMobility, type OpenRequest, type Vehicle } from "@/lib/mobility";
import VehicleTools from "@/components/transport/VehicleTools";
import Checklist from "@/components/spaces/Checklist";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import TripView from "@/components/transport/TripView";
import InAppNavigation from "@/components/map/InAppNavigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Camera, CarFront, CheckCircle2, Crown, Loader2, Navigation, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useSync } from "@/lib/sync";
import { InvoiceLink, InvoicePicker } from "@/components/RepairInvoice";

const VSTATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "En vérification", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
  approved: { label: "Validé", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
  rejected: { label: "Refusé", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
  suspended: { label: "Suspendu", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
};

type Form = Record<string, string | boolean>;
const empty = (kind: MobilityKind): Form => ({
  kind, operator: "individual", company_name: "", make: "", model: "", color: "", year: "", seats: kind === "zem" ? "1" : "4", plate: "", photo_url: "",
  city: "", country: "TG", with_driver: true, self_drive: false, price_per_hour: "", price_per_day: "", price_per_day_driver: "", deposit: "", out_of_city: true, description: "",
});

function VehicleDialog({ initial, onClose, onSaved }: { initial: Form; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const rental = f.kind === "rental";

  const photo = async (file?: File) => {
    if (!file || !user) return;
    setUp(true);
    try { set("photo_url", await uploadFile("product-media", user.id, file)); } catch (e) { toast.error(errMsg(e)); } finally { setUp(false); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await mrpc("save_mobility_vehicle", { p: f });
      toast.success(f.id ? "Véhicule mis à jour" : "Véhicule envoyé : MIYASHI le vérifie avant sa mise en ligne");
      onSaved(); onClose();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };
  const num = (k: string) => ({ inputMode: "numeric" as const, value: String(f[k] ?? ""), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value.replace(/\D/g, "")) });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{f.id ? "Modifier le véhicule" : "Ajouter un véhicule"}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type">
            {KINDS.map((k) => (
              <button key={k.value} type="button" role="radio" aria-checked={f.kind === k.value} onClick={() => setF((p) => ({ ...p, kind: k.value, seats: k.value === "zem" ? "1" : p.seats === "1" ? "4" : p.seats }))}
                className={`rounded-lg border p-2 text-sm ${f.kind === k.value ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{k.emoji} {k.label}</button>
            ))}
          </div>
          {f.kind !== "zem" && (
            <div className="grid grid-cols-2 gap-2">
              {[["individual", "Particulier / taxi"], ["company", "Entreprise de location"]].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={f.operator === v} onClick={() => set("operator", v)} className={`rounded-lg border p-2 text-sm ${f.operator === v ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{l}</button>
              ))}
            </div>
          )}
          {f.operator === "company" && <div><Label htmlFor="v-co">Nom de l'entreprise</Label><Input id="v-co" maxLength={120} value={String(f.company_name)} onChange={(e) => set("company_name", e.target.value)} /></div>}
          <div className="grid grid-cols-2 gap-2">
            <div><Label htmlFor="v-make">Marque *</Label><Input id="v-make" required minLength={2} maxLength={40} value={String(f.make)} onChange={(e) => set("make", e.target.value)} placeholder={f.kind === "zem" ? "Haojue, Bajaj…" : "Toyota…"} /></div>
            <div><Label htmlFor="v-model">Modèle</Label><Input id="v-model" maxLength={40} value={String(f.model)} onChange={(e) => set("model", e.target.value)} /></div>
            <div><Label htmlFor="v-color">Couleur</Label><Input id="v-color" maxLength={30} value={String(f.color)} onChange={(e) => set("color", e.target.value)} /></div>
            <div><Label htmlFor="v-year">Année</Label><Input id="v-year" {...num("year")} maxLength={4} /></div>
            <div><Label htmlFor="v-plate">Plaque *</Label><Input id="v-plate" required minLength={3} maxLength={20} value={String(f.plate)} onChange={(e) => set("plate", e.target.value.toUpperCase())} placeholder="TG 1234 AB" /></div>
            <div><Label htmlFor="v-seats">Places passagers</Label><Input id="v-seats" {...num("seats")} maxLength={2} /></div>
            <div><Label htmlFor="v-city">Ville *</Label><Input id="v-city" required minLength={2} maxLength={80} value={String(f.city)} onChange={(e) => set("city", e.target.value)} placeholder="Lomé" /></div>
            <div><Label htmlFor="v-country">Pays</Label>
              <select id="v-country" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={String(f.country)} onChange={(e) => set("country", e.target.value)}>
                {[["TG", "Togo"], ["BJ", "Bénin"], ["CI", "Côte d'Ivoire"], ["SN", "Sénégal"], ["BF", "Burkina Faso"], ["GH", "Ghana"], ["NE", "Niger"], ["ML", "Mali"], ["CM", "Cameroun"], ["NG", "Nigeria"]].map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select></div>
          </div>
          <div className="flex items-center gap-3">
            {f.photo_url ? <img src={String(f.photo_url)} alt="" loading="lazy" className="h-16 w-24 rounded-md object-cover" /> : <div className="flex h-16 w-24 items-center justify-center rounded-md bg-muted text-2xl">{f.kind === "zem" ? "🛵" : "🚗"}</div>}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              {up ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}Photo du véhicule (plaque visible)
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => photo(e.target.files?.[0])} />
            </label>
          </div>
          {rental && (
            <Card><CardContent className="space-y-2 p-3">
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><Switch checked={!!f.with_driver} onCheckedChange={(v) => set("with_driver", v)} />Avec chauffeur</label>
                <label className="flex items-center gap-2"><Switch checked={!!f.self_drive} onCheckedChange={(v) => set("self_drive", v)} />Sans chauffeur</label>
                <label className="flex items-center gap-2"><Switch checked={!!f.out_of_city} onCheckedChange={(v) => set("out_of_city", v)} />Hors ville accepté</label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {f.with_driver && <div><Label htmlFor="v-ph">Prix / heure avec chauffeur</Label><Input id="v-ph" {...num("price_per_hour")} placeholder="Ex. 5000" /></div>}
                {f.with_driver && <div><Label htmlFor="v-pdd">Prix / jour avec chauffeur</Label><Input id="v-pdd" {...num("price_per_day_driver")} placeholder="Ex. 40000" /></div>}
                {f.self_drive && <div><Label htmlFor="v-pd">Prix / jour sans chauffeur</Label><Input id="v-pd" {...num("price_per_day")} placeholder="Ex. 30000" /></div>}
                {f.self_drive && <div><Label htmlFor="v-dep">Caution sans chauffeur</Label><Input id="v-dep" {...num("deposit")} placeholder="Ex. 50000" /></div>}
              </div>
              <p className="text-[11px] text-muted-foreground">Hors ville, le prix est majoré automatiquement. La caution est bloquée sur le portefeuille du client et lui est rendue au retour du véhicule.</p>
            </CardContent></Card>
          )}
          <div><Label htmlFor="v-desc">Description</Label><Textarea id="v-desc" rows={2} maxLength={600} value={String(f.description)} onChange={(e) => set("description", e.target.value)} placeholder="Climatisation, carburant, conditions… (pas de numéro de téléphone)" /></div>
          <p className="text-[11px] text-muted-foreground">MIYASHI vérifie chaque véhicule avant sa mise en ligne. Votre plaque n'est montrée au client qu'une fois la course acceptée. Pensez à faire vérifier votre identité (Paramètres → Identité) pour le badge « vérifié ».</p>
          <Button type="submit" className="w-full" disabled={busy || up}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Rental returned damaged: the deposit stays blocked and only goes to the owner on a repair invoice (now or within 7 days). */
function DamageDialog({ job, onClose, onDone }: { job: Job; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState(""), [inv, setInv] = useState<string | null>(null), [amount, setAmount] = useState(0), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await mrpc("advance_mobility", { p_trip: job.id, p_action: "complete", p_damage: text, p_invoice_path: inv, p_invoice_amount: inv ? amount : null });
      toast.success(inv ? "Dégâts et facture envoyés : MIYASHI examine le dossier" : "Dégâts signalés : joignez la facture des réparations sous 7 jours");
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Véhicule rendu avec dégâts · #{job.code}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">La location vous est payée. La caution ({fcfa(job.deposit)}) reste bloquée : elle ne peut vous revenir que sur <b>facture des réparations</b>, au plus son montant. Sans facture sous 7 jours, elle est rendue au client.</p>
        <Label htmlFor={`dmg-${job.id}`}>Dégâts constatés</Label>
        <Textarea id={`dmg-${job.id}`} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Rétroviseur cassé, portière rayée…" />
        <div className="flex flex-wrap items-end gap-2">
          <InvoicePicker folder={`mob-${job.id}`} value={inv} onChange={setInv} />
          {inv && <div><Label className="text-xs">Montant de la facture (FCFA)</Label><Input type="number" min={0} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} className="w-40" /></div>}
        </div>
        <p className="text-xs text-muted-foreground">Pas encore la facture ? Envoyez le signalement maintenant et joignez-la plus tard depuis cette page.</p>
        <Button disabled={busy || text.trim().length < 5 || (!!inv && amount <= 0)} onClick={send}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Signaler les dégâts</Button>
      </DialogContent>
    </Dialog>
  );
}

/** Damage reported: attach the repair invoice within 7 days, or see the one already sent. */
function DepositClaim({ job, onChanged }: { job: Job; onChanged: () => void }) {
  const [inv, setInv] = useState<string | null>(null), [amount, setAmount] = useState(0), [busy, setBusy] = useState(false);
  const left = Math.max(0, 7 - Math.floor((Date.now() - new Date(job.damage_reported_at as string).getTime()) / 86_400_000));
  const send = async () => {
    setBusy(true);
    try { await mrpc("mobility_attach_damage_invoice", { p_trip: job.id, p_path: inv, p_amount: amount }); toast.success("Facture envoyée : MIYASHI examine le dossier"); onChanged(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  if (job.damage_invoice) return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
      <span>Caution bloquée ({fcfa(job.deposit_held ?? 0)}) · facture de {fcfa(job.damage_amount ?? 0)} envoyée, MIYASHI examine le dossier.</span>
      <InvoiceLink path={job.damage_invoice} />
    </div>
  );
  return (
    <div className="space-y-2 rounded-xl border border-amber-400/60 p-3 text-sm">
      <p><b>Caution bloquée ({fcfa(job.deposit_held ?? 0)})</b> : joignez la facture des réparations. Il vous reste {left} jour{left > 1 ? "s" : ""}, sinon elle est rendue au client.</p>
      <div className="flex flex-wrap items-end gap-2">
        <InvoicePicker folder={`mob-${job.id}`} value={inv} onChange={setInv} />
        {inv && <div><Label className="text-xs">Montant de la facture (FCFA)</Label><Input type="number" min={0} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} className="w-40" /></div>}
        <Button size="sm" disabled={busy || !inv || amount <= 0} onClick={send}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Envoyer la facture</Button>
      </div>
    </div>
  );
}

function JobCard({ job, onChanged }: { job: Job; onChanged: () => void }) {
  const [nav, setNav] = useState<"pickup" | "drop" | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(job.status !== "requested");
  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await mrpc(fn, args); toast.success(ok); onChanged(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const rental = job.kind === "rental";
  const [damage, setDamage] = useState(false);
  const pick = { point: job.pickup_lat != null ? { lat: job.pickup_lat, lng: job.pickup_lng as number } : null, address: job.pickup_address, label: "Départ du client" };
  const drop = { point: job.dropoff_lat != null ? { lat: job.dropoff_lat, lng: job.dropoff_lng as number } : null, address: job.dropoff_address, label: "Destination" };

  return (
    <Card className={job.status === "requested" ? "border-amber-400/60" : ""}>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{serviceLabel(job)} · {job.rider_name} <span className="font-mono text-xs text-muted-foreground">#{job.code}</span></p>
            <p className="text-sm text-muted-foreground">{job.pickup_address}{job.dropoff_address ? ` → ${job.dropoff_address}` : ""}</p>
            <p className="text-xs text-muted-foreground">{when(job.start_at)}{job.end_at && rental ? ` → ${when(job.end_at)}` : ""}</p>
          </div>
          <div className="text-right">
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[job.status]}`}>{STATUS_LABEL[job.status]}</span>
            <p className="mt-1 font-bold">{fcfa(job.price)}</p>
            <p className="text-[11px] text-muted-foreground">{job.payment_mode === "cash" ? "À encaisser en espèces" : job.payment_mode === "company" ? "Compte entreprise : versé sur votre portefeuille à la fin" : "Versé sur votre portefeuille à la fin"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {job.status === "requested" && (<>
            <Button size="sm" disabled={busy} onClick={() => act("accept_mobility", { p_trip: job.id }, "Location confirmée")}><CheckCircle2 className="mr-1 h-4 w-4" />Accepter</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { const r = window.prompt("Motif du refus (le client est remboursé)"); if (r !== null) act("cancel_mobility", { p_trip: job.id, p_reason: r || "Indisponible" }, "Demande refusée"); }}>Refuser</Button>
          </>)}
          {!rental && ["accepted", "arrived"].includes(job.status) && <Button size="sm" variant="outline" onClick={() => setNav("pickup")}><Navigation className="mr-1 h-4 w-4" />Aller au client</Button>}
          {!rental && job.status === "in_progress" && drop.address && <Button size="sm" variant="outline" onClick={() => setNav("drop")}><Navigation className="mr-1 h-4 w-4" />Itinéraire</Button>}
          {!rental && job.status === "accepted" && <Button size="sm" disabled={busy} onClick={() => act("advance_mobility", { p_trip: job.id, p_action: "arrived" }, "Le client est prévenu")}>Je suis arrivé</Button>}
          {["accepted", "arrived"].includes(job.status) && <Button size="sm" disabled={busy} onClick={() => act("advance_mobility", { p_trip: job.id, p_action: "start" }, rental ? "Remise du véhicule enregistrée" : "Course démarrée")}>{rental ? "Véhicule remis au client" : "Client à bord"}</Button>}
          {job.status === "in_progress" && (
            rental ? (<>
              <Button size="sm" disabled={busy} onClick={() => act("advance_mobility", { p_trip: job.id, p_action: "complete" }, "Location terminée : paiement versé")}>Véhicule rendu en bon état</Button>
              {job.deposit > 0 && !job.with_driver && <Button size="sm" variant="outline" disabled={busy} onClick={() => setDamage(true)}>Rendu avec dégâts</Button>}
            </>) : <Button size="sm" disabled={busy} onClick={() => act("advance_mobility", { p_trip: job.id, p_action: "complete" }, job.payment_mode === "cash" ? "Course terminée : encaissez le client" : "Course terminée : paiement versé")}>Arrivé à destination</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>{open ? "Masquer le détail" : "Détail et messages"}</Button>
        </div>
        {job.status === "disputed" && !!job.damage_reported_at && <DepositClaim job={job} onChanged={onChanged} />}
        {open && <TripView tripId={job.id} onChanged={onChanged} compact />}
      </CardContent>
      {damage && <DamageDialog job={job} onClose={() => setDamage(false)} onDone={() => { setDamage(false); onChanged(); }} />}
      {nav && <InAppNavigation open onClose={() => setNav(null)} destination={nav === "pickup" ? pick : drop} tripId={job.id} title={nav === "pickup" ? "Vers le client" : "Vers la destination"} />}
    </Card>
  );
}

export default function Drive() {
  const sp = useSpaces();
  const canDrive = sp.loading || sp.can("drive");
  const { user, loading } = useAuth();
  const [d, setD] = useState<MyMobility | null>(null);
  const [extras, setExtras] = useState<MobilityExtras | null>(null);
  const [reqs, setReqs] = useState<OpenRequest[]>([]);
  const [edit, setEdit] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const watch = useRef<number | null>(null);

  const load = useCallback(() => {
    mrpc<MobilityExtras>("my_mobility_extras").then(setExtras).catch(() => undefined);
    return mrpc<MyMobility>("my_mobility").then(setD).catch((e) => toast.error(errMsg(e)));
  }, []);
  useSync(() => load());
  const rateRider = async (trip: string, stars: number) => {
    try { await mrpc("rate_mobility_rider", { p_trip: trip, p_rating: stars }); toast.success("Merci : votre note aide les autres chauffeurs"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  useEffect(() => { if (user) load(); }, [user, load]);

  const online = d?.vehicles.find((v) => v.kind !== "rental" && v.is_available);
  // While a zem / taxi is online: share the position every minute and look for nearby requests every 15 s.
  useEffect(() => {
    if (!online) { setReqs([]); return; }
    const vid = online.id;
    let last = 0;
    if (navigator.geolocation) {
      watch.current = navigator.geolocation.watchPosition((p) => {
        if (Date.now() - last < 60000) return;
        last = Date.now();
        mrpc("set_mobility_presence", { p_vehicle: vid, p_available: true, p_lat: p.coords.latitude, p_lng: p.coords.longitude }).catch(() => undefined);
      }, () => undefined, { enableHighAccuracy: true, maximumAge: 30000 });
    }
    const poll = () => { if (document.visibilityState === "visible") mrpc<OpenRequest[]>("mobility_open_requests").then(setReqs).catch(() => undefined); };
    poll();
    const id = setInterval(poll, pollMs(15000));
    return () => { clearInterval(id); if (watch.current != null) navigator.geolocation.clearWatch(watch.current); };
  }, [online?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (v: Vehicle, on: boolean) => {
    const go = (lat?: number, lng?: number) => mrpc("set_mobility_presence", { p_vehicle: v.id, p_available: on, p_lat: lat ?? null, p_lng: lng ?? null })
      .then(() => { toast.success(on ? "Vous êtes en ligne : les clients proches vous voient" : "Vous êtes hors ligne"); load(); }).catch((e) => toast.error(errMsg(e)));
    if (on && v.kind !== "rental" && navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => go(p.coords.latitude, p.coords.longitude), () => go(), { timeout: 8000 });
    else go();
  };
  const accept = async (r: OpenRequest) => {
    setBusy(true);
    try { await mrpc("accept_mobility", { p_trip: r.id, p_vehicle: r.vehicle_id }); toast.success("Course acceptée : allez chercher le client"); setReqs((l) => l.filter((x) => x.id !== r.id)); load(); }
    catch (e) { toast.error(errMsg(e)); load(); } finally { setBusy(false); }
  };
  const fleet = async (months: number) => {
    if (!d) return;
    if (!window.confirm(`Activer Flotte Pro pour ${months} mois ? Le montant est pris sur votre portefeuille.`)) return;
    try { await mrpc("subscribe_fleet_pro", { p_months: months }); toast.success("Flotte Pro activée"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (v: Vehicle) => {
    if (!window.confirm(`Supprimer ${vehicleName(v)} ?`)) return;
    try { await mrpc("delete_mobility_vehicle", { p_id: v.id }); toast.success("Véhicule supprimé"); load(); } catch (e) { toast.error(errMsg(e)); }
  };

  if (!loading && !user) {
    return (
      <PageShell title="Conduire ou louer" description="Zems, taxis, chauffeurs et loueurs : recevez des clients sur MIYASHI.">
        <Card><CardContent className="space-y-3 p-6 text-center">
          <CarFront className="mx-auto h-10 w-10 text-primary" />
          <p>Connectez-vous pour inscrire votre moto, votre taxi ou vos véhicules de location.</p>
          <Button asChild><Link to={`/auth?next=${encodeURIComponent("/transport/conduire")}`}>Se connecter</Link></Button>
        </CardContent></Card>
      </PageShell>
    );
  }

  const proActive = d?.fleet_pro_until && new Date(d.fleet_pro_until) > new Date();
  return (
    <PageShell title="Conduire ou louer" description="Vos véhicules, vos clients et vos gains. Zem : 0 % de commission."
      actions={<>
        {canDrive && <Button onClick={() => setEdit(empty("zem"))}><Plus className="mr-1 h-4 w-4" />Ajouter un véhicule</Button>}
        {canDrive && <Button variant="outline" asChild><Link to="/transport/chauffeur">Espace chauffeur</Link></Button>}
        {canDrive && <Button variant="outline" asChild><Link to="/transport/entreprise">Espace agence</Link></Button>}
      </>}>
      {!d ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> : (
        <div className="space-y-4">
          <Checklist space="transport" />
          {extras && extras.to_rate.length > 0 && (
            <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>Notez vos derniers clients</T></CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {extras.to_rate.slice(0, 5).map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{t.rider_name} · <span className="font-mono text-xs text-muted-foreground">#{t.code}</span></span>
                    <span className="flex gap-0.5" role="group" aria-label={`Noter ${t.rider_name}`}>
                      {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} étoile(s)`} onClick={() => rateRider(t.id, n)}><Star className="h-5 w-5 text-amber-400 hover:fill-amber-400" /></button>)}
                    </span>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">Les clients très mal notés sont suspendus automatiquement. Notez dans les 7 jours.</p>
              </CardContent></Card>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Gagné ce mois</p><p className="text-2xl font-bold">{fcfa(d.earned_month)}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Courses et locations ce mois</p><p className="text-2xl font-bold">{d.trips_month}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Commission MIYASHI</p>
              <p className="text-sm"><b>Zem 0 %</b> · voiture {d.rates.car} % · location {d.rates.rental} %</p></CardContent></Card>
          </div>

          {reqs.length > 0 && (
            <Card className="border-primary/40"><CardHeader className="pb-2"><CardTitle className="text-base">Clients qui attendent près de vous</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {reqs.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">{r.kind === "zem" ? "🛵" : "🚕"} {r.rider_name}{r.rider_ratings ? <span className="ml-1 text-xs text-muted-foreground"><Star className="inline h-3 w-3 fill-amber-400 text-amber-400" /> {Number(r.rider_rating).toFixed(1)} ({r.rider_ratings})</span> : <span className="ml-1 text-xs text-muted-foreground">· nouveau client</span>} · {serviceLabel(r)}{r.km_to_pickup != null ? ` · à ${r.km_to_pickup} km` : ""}</p>
                      <p className="truncate text-muted-foreground">{r.pickup_address}{r.dropoff_address ? ` → ${r.dropoff_address}` : ""}{r.hours ? ` · ${r.hours} h` : ""}</p>
                      {r.note && <p className="text-xs text-muted-foreground">« {r.note} »</p>}
                    </div>
                    <div className="text-right">
                      <p className="font-bold">{fcfa(r.price)}</p>
                      <p className="text-[11px] text-muted-foreground">{r.payment_mode === "cash" ? "Espèces" : r.payment_mode === "company" ? "Compte entreprise" : "Payé par MIYASHI"}{r.commission_pct ? ` · commission ${r.commission_pct} %` : ""}</p>
                      <Button size="sm" className="mt-1" disabled={busy} onClick={() => accept(r)}>Accepter</Button>
                    </div>
                  </div>
                ))}
              </CardContent></Card>
          )}

          {d.jobs.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-semibold">En cours et à venir</h2>
              {d.jobs.map((j) => <JobCard key={j.id} job={j} onChanged={load} />)}
            </div>
          )}

          <div className="space-y-2">
            <h2 className="font-semibold">Mes véhicules</h2>
            {d.vehicles.length === 0 && !canDrive ? <SpaceLocked feature="drive" className="mx-0 max-w-none" title="Pour proposer un véhicule, activez l'espace Conducteur" /> : d.vehicles.length === 0 ? (
              <EmptyState icon={<CarFront className="h-6 w-6" />} title="Aucun véhicule">
                Ajoutez votre moto (zem), votre taxi ou vos véhicules de location. MIYASHI les vérifie, puis vous recevez des clients.
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {KINDS.map((k) => <Button key={k.value} size="sm" variant="outline" onClick={() => setEdit(empty(k.value))}>{k.emoji} {k.label}</Button>)}
                </div>
              </EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {d.vehicles.map((v) => (
                  <Card key={v.id}><CardContent className="flex gap-3 p-3">
                    {v.photo_url ? <img src={v.photo_url} alt="" className="h-20 w-28 rounded-md object-cover" loading="lazy" /> : <div className="flex h-20 w-28 items-center justify-center rounded-md bg-muted text-3xl">{KINDS.find((k) => k.value === v.kind)?.emoji}</div>}
                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{vehicleName(v)}</p>
                        {v.status && <span className={`rounded-full px-2 py-0.5 text-[11px] ${VSTATUS[v.status].tone}`}>{VSTATUS[v.status].label}</span>}
                      </div>
                      <p className="text-xs text-muted-foreground">{KINDS.find((k) => k.value === v.kind)?.label} · {v.plate} · {v.city}{v.ratings_count ? ` · ★ ${Number(v.rating).toFixed(1)}` : ""} · {v.trips} trajet(s)</p>
                      {v.review_note && v.status !== "approved" && <p className="text-xs text-red-700 dark:text-red-300">{v.review_note}</p>}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {v.status === "approved" && (
                          <label className="flex items-center gap-2 text-xs"><Switch checked={!!v.is_available} onCheckedChange={(on) => toggle(v, on)} />{v.kind === "rental" ? "Disponible à la location" : v.is_available ? "En ligne" : "Hors ligne"}</label>
                        )}
                        {v.assigned_from ? <span className="text-xs text-muted-foreground">Véhicule confié par {v.assigned_from}</span> : (<>
                          {v.driver_name && <span className="text-xs text-muted-foreground">Confié à {v.driver_name}</span>}
                          <Button size="icon" variant="ghost" aria-label="Modifier" onClick={() => setEdit(Object.fromEntries(Object.entries({ ...empty(v.kind), ...v }).map(([k, x]) => [k, typeof x === "boolean" ? x : x == null ? "" : String(x)])))}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => remove(v)}><Trash2 className="h-4 w-4" /></Button>
                        </>)}
                      </div>
                      {!v.assigned_from && <VehicleTools vehicle={v} extras={extras} onSaved={load} />}
                    </div>
                  </CardContent></Card>
                ))}
              </div>
            )}
          </div>

          {d.vehicles.some((v) => v.kind !== "zem") && (
            <Card className="border-amber-400/40"><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="text-sm">
                <p className="flex items-center gap-2 font-semibold"><Crown className="h-4 w-4 text-amber-500" />Flotte Pro {proActive && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">active jusqu'au {new Date(d.fleet_pro_until as string).toLocaleDateString("fr-FR")}</span>}</p>
                <p className="text-muted-foreground">Pour les flottes et agences : commission réduite à {d.rates.fleet_pro_pct} % sur toutes vos courses et locations, pour {fcfa(d.rates.fleet_pro_price)} par mois (−10 % sur 6 mois, −20 % sur 12 mois). Facultatif : sans abonnement, vous payez seulement la commission normale.</p>
              </div>
              <div className="flex gap-2">
                {[1, 6, 12].map((m) => <Button key={m} size="sm" variant={m === 1 ? "default" : "outline"} onClick={() => fleet(m)}>{m} mois</Button>)}
              </div>
            </CardContent></Card>
          )}
        </div>
      )}
      {edit && <VehicleDialog initial={edit} onClose={() => setEdit(null)} onSaved={load} />}
    </PageShell>
  );
}
