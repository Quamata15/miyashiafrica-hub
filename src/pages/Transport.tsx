// MIYASHI Transport: find a zem (moto-taxi, free), a car for a ride or for some hours, or rent a vehicle with or without driver.
import { T, useT } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { useMayOffer } from "@/hooks/useMayOffer";
import { useSpaces } from "@/hooks/useSpaces";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { fromPrice, KINDS, mrpc, RATE_LABEL, toLocalInput, vehicleName, type MobilityKind, type Quote, type Vehicle } from "@/lib/mobility";
import BusyCalendar from "@/components/transport/BusyCalendar";
import PageShell from "@/components/layout/PageShell";
import PlacePicker from "@/components/map/PlacePicker";
import type { LatLng } from "@/lib/route";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { BadgeCheck, Building2, CarFront, Crosshair, FileCheck2, Loader2, MapPin, Search, Star, Users } from "lucide-react";

type Gps = { lat: number; lng: number } | null;

function useGps() {
  const [gps, setGps] = useState<Gps>(null);
  const locate = (onOk?: () => void) => {
    if (!navigator.geolocation) return toast.error("La localisation n'est pas disponible sur cet appareil");
    navigator.geolocation.getCurrentPosition((p) => { setGps({ lat: p.coords.latitude, lng: p.coords.longitude }); onOk?.(); },
      () => toast.error("Autorisez la localisation pour utiliser votre position"), { enableHighAccuracy: true, timeout: 10000 });
  };
  return { gps, locate };
}

function RideForm({ kind }: { kind: "zem" | "car" }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const nav = useNavigate();
  const { gps, locate } = useGps();
  const [f, setF] = useState({ pickup: "", dropoff: "", service: "point_to_point", hours: "2", passengers: "1", payment: "wallet", note: "", later: false, start: toLocalInput(new Date(Date.now() + 3600e3)), promo: "" });
  const [pickPt, setPickPt] = useState<LatLng | null>(null);
  const [dropPt, setDropPt] = useState<LatLng | null>(null);
  const [company, setCompany] = useState<{ name: string } | null>(null);
  const [promo, setPromo] = useState<{ code: string; discount: number; description?: string | null } | null>(null);
  const [promoErr, setPromoErr] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [nearby, setNearby] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const full = kind === "car" && f.service === "full_course";

  const payload = useMemo(() => ({
    kind, service: kind === "car" ? f.service : "point_to_point", hours: full ? Number(f.hours) : null,
    pickup_address: f.pickup.trim(), pickup_lat: (pickPt ?? gps)?.lat ?? null, pickup_lng: (pickPt ?? gps)?.lng ?? null,
    dropoff_address: full ? null : f.dropoff.trim(), dropoff_lat: full ? null : dropPt?.lat ?? null, dropoff_lng: full ? null : dropPt?.lng ?? null,
    passengers: Number(f.passengers) || 1,
    payment_mode: kind === "zem" ? "wallet" : f.payment, note: f.note.trim() || null,
    start_at: f.later ? new Date(f.start).toISOString() : null,
  }), [kind, f.service, f.hours, f.pickup, f.dropoff, f.passengers, f.payment, f.note, f.later, f.start, gps, pickPt, dropPt, full]);

  useEffect(() => {
    if (!user || kind !== "car") return;
    mrpc<{ company: { name: string; status: string } } | null>("my_company").then((c) => setCompany(c?.company.status === "approved" ? { name: c.company.name } : null)).catch(() => undefined);
  }, [user, kind]);

  // promo code: checked against the current price, never with company payment
  useEffect(() => {
    const code = f.promo.trim();
    if (!user || !code || !quote || f.payment === "company") { setPromo(null); setPromoErr(""); return; }
    const id = setTimeout(() => {
      mrpc<{ code: string; discount: number; description?: string | null }>("check_mobility_promo", { p_code: code, p_price: quote.price })
        .then((r) => { setPromo(r); setPromoErr(""); }).catch((e) => { setPromo(null); setPromoErr(errMsg(e)); });
    }, 500);
    return () => clearTimeout(id);
  }, [f.promo, quote, user, f.payment]);

  useEffect(() => {
    if (payload.pickup_address.length < 3 || (!full && (payload.dropoff_address ?? "").length < 3)) { setQuote(null); return; }
    const id = setTimeout(() => { mrpc<Quote>("quote_mobility", { p: payload }).then(setQuote).catch(() => setQuote(null)); }, 500);
    return () => clearTimeout(id);
  }, [payload, full]);

  useEffect(() => {
    if (!gps) return;
    mrpc<Vehicle[]>("search_mobility", { p_kind: kind, p_lat: gps.lat, p_lng: gps.lng }).then((v) => setNearby(v.filter((x) => x.available_now).length)).catch(() => undefined);
  }, [gps, kind]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return nav(`/auth?next=${encodeURIComponent("/transport")}`);
    setBusy(true);
    try {
      const r = await mrpc<{ trip_id: string; drivers_notified: number }>("request_mobility", { p: { ...payload, promo_code: promo && f.payment !== "company" ? promo.code : null } });
      toast.success(r.drivers_notified > 0 ? `${r.drivers_notified} ${kind === "zem" ? "zem(s)" : "chauffeur(s)"} prévenu(s)` : "Demande envoyée : les chauffeurs de votre ville sont prévenus");
      nav(`/transport/mes-trajets?trajet=${r.trip_id}`);
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
      <Card><CardContent className="space-y-3 p-4">
        {kind === "car" && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={trUi("Formule")}>
            {[{ v: "point_to_point", l: "D'un point à un autre", h: "Prix au km" }, { v: "full_course", l: "Voiture à disposition", h: "À l'heure, plusieurs arrêts" }].map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={f.service === o.v} onClick={() => set("service", o.v)}
                className={`rounded-lg border p-2 text-left text-sm ${f.service === o.v ? "border-primary bg-primary/5" : "border-border"}`}>
                <span className="block font-medium"><T>{o.l}</T></span><span className="text-xs text-muted-foreground">{o.h}</span>
              </button>
            ))}
          </div>
        )}
        <div><Label htmlFor="t-pick"><T>Départ *</T></Label>
          <div className="flex gap-2">
            <div className="flex-1"><PlacePicker id="t-pick" required value={f.pickup} onChange={(v) => set("pickup", v)} point={pickPt} onPoint={setPickPt} near={gps} placeholder={trUi("Quartier, rue, repère, ville")} /></div>
            <Button type="button" variant="outline" aria-label={trUi("Utiliser ma position")} title={trUi("Utiliser ma position")} onClick={() => locate(() => { if (!f.pickup) set("pickup", "Ma position actuelle"); })}><Crosshair className="h-4 w-4" /></Button>
          </div>
          {gps && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300"><T>{"Position GPS enregistrée"}</T>{nearby != null ? ` · ${nearby} ${kind === "zem" ? "zem(s)" : "voiture(s)"} en ligne à proximité` : ""}.</p>}
        </div>
        {!full ? (
          <div><Label htmlFor="t-drop"><T>Destination *</T></Label>
            <PlacePicker id="t-drop" required value={f.dropoff} onChange={(v) => set("dropoff", v)} point={dropPt} onPoint={setDropPt} near={pickPt ?? gps} placeholder={trUi("Où allez-vous ?")} /></div>
        ) : (
          <div><Label htmlFor="t-hours"><T>Durée</T></Label>
            <div className="flex flex-wrap gap-2" id="t-hours">
              {["1", "2", "3", "4", "6", "8", "12"].map((h) => (
                <button key={h} type="button" aria-pressed={f.hours === h} onClick={() => set("hours", h)} className={`rounded-full border px-3 py-1 text-sm ${f.hours === h ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{h} h</button>
              ))}
            </div></div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {kind === "car" && (
            <div><Label htmlFor="t-pax"><Users className="mr-1 inline h-3.5 w-3.5" /><T>Passagers</T></Label>
              <Input id="t-pax" type="number" min={1} max={8} value={f.passengers} onChange={(e) => set("passengers", e.target.value)} /></div>
          )}
          <div className={kind === "zem" ? "sm:col-span-2" : ""}><Label htmlFor="t-note"><T>Indication</T></Label>
            <Input id="t-note" maxLength={300} value={f.note} onChange={(e) => set("note", e.target.value)} placeholder={trUi("Ex. devant la pharmacie, bagage")} /></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.later} onChange={(e) => set("later", e.target.checked)} /><T>Réserver pour plus tard</T></label>
        {f.later && <Input type="datetime-local" aria-label={trUi("Date et heure de départ")} value={f.start} min={toLocalInput(new Date())} onChange={(e) => set("start", e.target.value)} />}
      </CardContent></Card>

      <div className="space-y-4 lg:sticky lg:top-24">
        {kind === "car" && (
          <Card><CardContent className="space-y-2 p-4">
            <p className="font-semibold"><T>Paiement</T></p>
            {[{ v: "wallet", l: "Portefeuille MIYASHI", h: "Bloqué maintenant, versé au chauffeur à l'arrivée. Remboursé si personne n'accepte." },
              ...(company ? [{ v: "company", l: `Compte entreprise · ${company.name}`, h: "Rien à payer maintenant : la course est ajoutée à la facture mensuelle de votre entreprise." }] : [])].map((o) => (
              <label key={o.v} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm ${f.payment === o.v ? "border-primary bg-primary/5" : "border-border"}`}>
                <input type="radio" name="pay" className="mt-1" checked={f.payment === o.v} onChange={() => set("payment", o.v)} />
                <span><span className="block font-medium"><T>{o.l}</T></span><span className="text-xs text-muted-foreground">{o.h}</span></span>
              </label>
            ))}
            {f.payment !== "company" && (
              <div className="pt-1"><Label htmlFor="t-promo" className="text-xs"><T>Code promo</T></Label>
                <Input id="t-promo" maxLength={40} value={f.promo} onChange={(e) => set("promo", e.target.value.toUpperCase())} placeholder={trUi("Facultatif")} className="h-9 uppercase" />
                {promo && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">-{fcfa(promo.discount)}{promo.description ? ` · ${promo.description}` : ""}</p>}
                {promoErr && <p className="mt-1 text-xs text-destructive">{promoErr}</p>}
              </div>
            )}
          </CardContent></Card>
        )}
        <Card className="border-primary/30"><CardContent className="space-y-2 p-4">
          {quote ? (<>
            <p className="flex items-baseline justify-between"><span className="text-sm text-muted-foreground">{kind === "zem" ? trUi("Prix indicatif") : trUi("Prix")}</span><span className="text-2xl font-bold">{promo ? <><s className="mr-2 text-base font-normal text-muted-foreground">{fcfa(quote.price)}</s>{fcfa(Math.max(0, quote.price - promo.discount))}</> : fcfa(quote.price)}</span></p>
            <p className="text-xs text-muted-foreground">
              {quote.distance_km ? `${quote.distance_km} km environ` : ""}{quote.minutes ? ` · ${quote.minutes} min` : ""}{full ? `${quote.hours} h de voiture avec chauffeur` : ""}.
              {kind === "zem" ? trUi(" Payé depuis votre portefeuille, versé au zem à l'arrivée. Aucune commission MIYASHI. Ne donnez jamais d'espèces.") : trUi(" Prix fixé à l'avance, sans marchandage. Tout se paie dans l'app, jamais en espèces.")}
            </p>
          </>) : <p className="text-sm text-muted-foreground">{full ? trUi("Saisissez le point de départ pour voir le prix.") : trUi("Saisissez le départ et la destination pour voir le prix.")}</p>}
          <Button type="submit" className="h-12 w-full" disabled={busy || !quote}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <span className="mr-2">{kind === "zem" ? "🛵" : "🚕"}</span>}
            {user ? (kind === "zem" ? trUi("Trouver un zem") : trUi("Trouver un chauffeur")) : trUi("Se connecter pour réserver")}
          </Button>
        </CardContent></Card>
      </div>
    </form>
  );
}

function RentalSearch() {
  const { t: trUi } = useT();
  const [city, setCity] = useState("");
  const [driver, setDriver] = useState<"any" | "with" | "without">("any");
  const [start, setStart] = useState(toLocalInput(new Date(Date.now() + 24 * 3600e3)));
  const [end, setEnd] = useState(toLocalInput(new Date(Date.now() + 48 * 3600e3)));
  const [list, setList] = useState<Vehicle[] | null>(null);
  const [pick, setPick] = useState<Vehicle | null>(null);

  const search = () => {
    setList(null);
    mrpc<Vehicle[]>("search_mobility", {
      p_kind: "rental", p_city: city || null, p_with_driver: driver === "any" ? null : driver === "with",
      p_start: new Date(start).toISOString(), p_end: new Date(end).toISOString(),
    }).then(setList).catch((e) => { toast.error(errMsg(e)); setList([]); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(search, []);

  return (
    <div className="space-y-4">
      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-3 sm:items-end">
        <div><Label htmlFor="r-city"><T>Ville</T></Label><Input id="r-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder={trUi("Lomé, Cotonou, Abidjan…")} /></div>
        <div><Label htmlFor="r-start"><T>{"Début"}</T></Label><Input id="r-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><Label htmlFor="r-end"><T>{"Fin"}</T></Label><Input id="r-end" type="datetime-local" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-3">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={trUi("Chauffeur")}>
          {([["any", "Tous"], ["with", "Avec chauffeur"], ["without", "Sans chauffeur"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={driver === v} onClick={() => setDriver(v)} className={`rounded-lg border px-3 py-2 text-sm ${driver === v ? "border-primary bg-primary/5 font-medium" : "border-border"}`}>{l}</button>
          ))}
        </div>
        <Button type="button" onClick={search}><Search className="mr-1 h-4 w-4" /><T>Chercher</T></Button>
        </div>
      </CardContent></Card>

      {list === null ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : list.length === 0 ? (
          <Card><CardContent className="space-y-2 p-6 text-center">
            <CarFront className="mx-auto h-10 w-10 text-muted-foreground" />
            <p><T>{"Aucun véhicule libre sur ces dates"}</T>{city ? ` à ${city}` : ""}.</p>
            <p className="text-sm text-muted-foreground"><T>{"Essayez d'autres dates ou une autre ville. Vous avez des véhicules ?"}</T>{" "}<Link className="text-primary underline" to="/transport/conduire"><T>{"Proposez-les en location"}</T></Link>.</p>
          </CardContent></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((v) => {
              const p = fromPrice(v);
              return (
                <Card key={v.id} className="overflow-hidden">
                  {v.photo_url ? <img src={v.photo_url} alt={vehicleName(v)} className="h-40 w-full object-cover" loading="lazy" />
                    : <div className="flex h-40 items-center justify-center bg-muted text-5xl">🚙</div>}
                  <CardContent className="space-y-1.5 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">{vehicleName(v)}{v.year ? ` · ${v.year}` : ""}</p>
                      {p && <p className="whitespace-nowrap text-right font-bold">{fcfa(p.amount)}<span className="text-xs font-normal text-muted-foreground"> {p.unit}</span></p>}
                    </div>
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span><MapPin className="inline h-3 w-3" /> {v.city}</span><span><Users className="inline h-3 w-3" /> {v.seats} {" "}<T>{"places"}</T></span>
                      {v.ratings_count > 0 && <span><Star className="inline h-3 w-3 fill-amber-400 text-amber-400" /> {v.rating} ({v.ratings_count})</span>}
                    </p>
                    <p className="text-xs">
                      {v.operator === "company" ? <><Building2 className="inline h-3 w-3" /> {v.company_name ?? trUi("Agence de location")}</> : <><T>{"Particulier ·"}</T>{" "}{v.owner_name}</>}
                      {v.verified && <BadgeCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-600" aria-label={trUi("Identité vérifiée")} />}
                    </p>
                    <div className="flex flex-wrap gap-1 text-[11px]">
                      {v.with_driver && <span className="rounded-full bg-muted px-2 py-0.5"><T>{"Avec chauffeur"}</T></span>}
                      {v.self_drive && <span className="rounded-full bg-muted px-2 py-0.5"><T>{"Sans chauffeur"}</T>{v.deposit > 0 ? ` · caution ${fcfa(v.deposit)}` : ""}</span>}
                      {v.out_of_city && <span className="rounded-full bg-muted px-2 py-0.5"><T>{"Hors ville possible"}</T></span>}
                      {v.price_per_week ? <span className="rounded-full bg-muted px-2 py-0.5">{fcfa(v.price_per_week)} {" "}<T>{"/ semaine"}</T></span> : null}
                      {v.price_per_month ? <span className="rounded-full bg-muted px-2 py-0.5">{fcfa(v.price_per_month)} {" "}<T>{"/ mois"}</T></span> : null}
                      {v.docs_verified && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300"><FileCheck2 className="mr-0.5 inline h-3 w-3" /><T>Papiers vérifiés</T></span>}
                    </div>
                    <Button className="mt-1 w-full" size="sm" onClick={() => setPick(v)}><T>{"Réserver"}</T></Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      {pick && <RentDialog vehicle={pick} start={start} end={end} onClose={() => setPick(null)} />}
    </div>
  );
}

function RentDialog({ vehicle: v, start: s0, end: e0, onClose }: { vehicle: Vehicle; start: string; end: string; onClose: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const nav = useNavigate();
  const [start, setStart] = useState(s0);
  const [end, setEnd] = useState(e0);
  const [withDriver, setWithDriver] = useState(v.with_driver);
  const [scope, setScope] = useState<"city" | "out_of_city">("city");
  const [place, setPlace] = useState("");
  const [placePt, setPlacePt] = useState<LatLng | null>(null);
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [company, setCompany] = useState<string | null>(null);
  const [payCompany, setPayCompany] = useState(false);
  const p = useMemo(() => ({ kind: "rental", vehicle_id: v.id, with_driver: withDriver, scope, start_at: new Date(start).toISOString(), end_at: new Date(end).toISOString(),
    pickup_address: place.trim() || v.city, pickup_lat: placePt?.lat ?? null, pickup_lng: placePt?.lng ?? null, note: note.trim() || null,
    payment_mode: withDriver && payCompany ? "company" : "wallet" }), [v, withDriver, scope, start, end, place, placePt, note, payCompany]);
  useEffect(() => {
    if (!user) return;
    mrpc<{ company: { name: string; status: string } } | null>("my_company").then((c) => setCompany(c?.company.status === "approved" ? c.company.name : null)).catch(() => undefined);
  }, [user]);
  const viaCompany = withDriver && payCompany && !!company;
  useEffect(() => {
    mrpc<Quote>("quote_mobility", { p }).then((q) => { setQuote(q); setQErr(null); }).catch((e) => { setQuote(null); setQErr(errMsg(e)); });
  }, [p]);

  const book = async () => {
    if (!user) return nav(`/auth?next=${encodeURIComponent("/transport?onglet=location")}`);
    setBusy(true);
    try {
      const r = await mrpc<{ trip_id: string }>("request_mobility", { p });
      toast.success("Demande envoyée au loueur : réponse sous 24 h, sinon vous êtes remboursé");
      nav(`/transport/mes-trajets?trajet=${r.trip_id}`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle><T>{"Louer"}</T>{" "}{vehicleName(v)}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div><Label htmlFor="d-start"><T>{"Début"}</T></Label><Input id="d-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div><Label htmlFor="d-end"><T>{"Fin"}</T></Label><Input id="d-end" type="datetime-local" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={!v.with_driver} aria-pressed={withDriver} onClick={() => setWithDriver(true)} className={`rounded-lg border p-2 text-sm disabled:opacity-40 ${withDriver ? "border-primary bg-primary/5 font-medium" : "border-border"}`}><T>{"Avec chauffeur"}</T></button>
            <button type="button" disabled={!v.self_drive} aria-pressed={!withDriver} onClick={() => setWithDriver(false)} className={`rounded-lg border p-2 text-sm disabled:opacity-40 ${!withDriver ? "border-primary bg-primary/5 font-medium" : "border-border"}`}><T>{"Sans chauffeur"}</T></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={scope === "city"} onClick={() => setScope("city")} className={`rounded-lg border p-2 text-sm ${scope === "city" ? "border-primary bg-primary/5 font-medium" : "border-border"}`}><T>{"En ville"}</T></button>
            <button type="button" disabled={!v.out_of_city} aria-pressed={scope === "out_of_city"} onClick={() => setScope("out_of_city")} className={`rounded-lg border p-2 text-sm disabled:opacity-40 ${scope === "out_of_city" ? "border-primary bg-primary/5 font-medium" : "border-border"}`}><T>{"Hors ville"}</T></button>
          </div>
          <div>
            <button type="button" className="text-xs text-primary underline" onClick={() => setShowCal((x) => !x)}>{showCal ? trUi("Masquer les disponibilités") : trUi("Voir les jours libres")}</button>
            {showCal && <div className="mt-2 rounded-lg border p-2"><BusyCalendar vehicleId={v.id} selStart={start} selEnd={end} /></div>}
          </div>
          <div><Label htmlFor="d-place"><T>{"Lieu de prise en charge"}</T></Label><PlacePicker id="d-place" value={place} onChange={setPlace} point={placePt} onPoint={setPlacePt} placeholder={`Quartier à ${v.city}, ou à l'agence`} /></div>
          <div><Label htmlFor="d-note"><T>Message au loueur</T></Label><Input id="d-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={trUi("Ex. mariage à Kpalimé, retour dimanche soir")} /></div>
          {v.description && <p className="rounded-lg bg-muted p-2 text-xs">{v.description}</p>}
          {company && withDriver && (
            <label className="flex items-start gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" className="mt-1" checked={payCompany} onChange={(e) => setPayCompany(e.target.checked)} />
              <span><span className="block font-medium"><T>{"Payer avec le compte entreprise ·"}</T>{" "}{company}</span><span className="text-xs text-muted-foreground"><T>{"Ajouté à la facture mensuelle, rien n'est bloqué sur votre portefeuille."}</T></span></span></label>
          )}
          <Card className="border-primary/30"><CardContent className="space-y-1 p-3 text-sm">
            {quote ? (<>
              <p className="flex justify-between"><span><T>{"Location"}</T>{" "}{quote.days ? `${quote.days} jour(s)` : `${quote.hours} h`}{scope === "out_of_city" ? trUi(" · hors ville") : ""}</span><b>{fcfa(quote.price)}</b></p>
              {quote.rate && quote.rate !== "day" && quote.rate !== "hour" && <p className="text-xs text-emerald-700 dark:text-emerald-300"><span className="first-letter:uppercase">{RATE_LABEL[quote.rate] ?? quote.rate}</span> {" "}<T>{"appliqué : moins cher que le prix au jour."}</T></p>}
              {quote.deposit > 0 && !viaCompany && <p className="flex justify-between text-muted-foreground"><span><T>{"Caution (rendue au retour du véhicule)"}</T></span><span>{fcfa(quote.deposit)}</span></p>}
              <p className="flex justify-between border-t border-border pt-1 font-semibold"><span>{viaCompany ? trUi("Facturé à l'entreprise") : trUi("Bloqué sur votre portefeuille")}</span><span>{fcfa(viaCompany ? quote.price : quote.price + quote.deposit)}</span></p>
              <p className="text-[11px] text-muted-foreground"><T>{"Le loueur confirme sous 24 h, sinon vous êtes remboursé. Annulation gratuite jusqu'à 24 h avant le début."}</T></p>
            </>) : <p className="text-destructive">{qErr ?? trUi("Calcul du prix…")}</p>}
          </CardContent></Card>
          <Button className="h-11 w-full" disabled={busy || !quote} onClick={book}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{user ? trUi("Envoyer la demande") : trUi("Se connecter pour réserver")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Transport() {
  const { t: trUi } = useT();
  const mayOffer = useMayOffer();
  const sp = useSpaces();
  const [params, setParams] = useSearchParams();
  const o = params.get("onglet");
  const tab: MobilityKind = o === "car" || o === "voiture" ? "car" : o === "rental" || o === "location" ? "rental" : "zem";
  const setTab = (k: MobilityKind) => setParams(k === "zem" ? {} : { onglet: k }, { replace: true });
  return (
    <PageShell title={trUi("Transport")} description="Zem, voiture avec chauffeur ou location : prix affiché à l'avance, chauffeurs vérifiés, suivi en direct."
      actions={<div className="flex gap-2">
        <Button variant="outline" asChild><Link to="/transport/mes-trajets"><T>Mes trajets</T></Link></Button>
        {mayOffer("chauffeur") && <Button variant="outline" asChild><Link to="/transport/conduire"><T>{sp.has("chauffeur") ? "Mes véhicules" : "Conduire ou louer"}</T></Link></Button>}
      </div>}>
      <div className="mb-4 grid grid-cols-3 gap-2" role="tablist" aria-label={trUi("Type de transport")}>
        {KINDS.map((k) => (
          <button key={k.value} role="tab" aria-selected={tab === k.value} onClick={() => setTab(k.value)}
            className={`rounded-xl border p-3 text-left transition ${tab === k.value ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:bg-muted/50"}`}>
            <span className="text-2xl" aria-hidden>{k.emoji}</span>
            <span className="block font-semibold"><T>{k.label}</T></span>
            <span className="hidden text-xs text-muted-foreground sm:block"><T>{k.hint}</T></span>
          </button>
        ))}
      </div>
      {tab === "rental" ? <RentalSearch /> : <RideForm key={tab} kind={tab} />}
      <div className="mt-6 grid gap-2 sm:grid-cols-3">
        {[["/transport/particulier", "👤", "Espace particulier", "Vos trajets, adresses favorites, dépenses, louer votre véhicule"],
          ["/transport/chauffeur", "🧑‍✈️", "Espace chauffeur", "Gains, courses, véhicule, agence, zones de forte demande"],
          ["/transport/entreprise", "🏢", "Espace agence de location", "Flotte, chauffeurs, réservations, entretien, page publique"]].map(([to, e, l, h]) => (
          <Link key={to} to={to} className="rounded-xl border p-3 transition hover:border-primary hover:bg-primary/5">
            <span className="text-xl" aria-hidden>{e}</span><span className="block font-semibold"><T>{l}</T></span><span className="text-xs text-muted-foreground"><T>{h}</T></span>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
