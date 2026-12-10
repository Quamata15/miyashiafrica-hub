// Individual's transport space: book a zem / car / rental, upcoming trips (with reports to sign), favourite places
// and routes, spending, deposits held, company account, rider rating, and the vehicle he rents out himself.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { KINDS, mrpc, serviceLabel, STATUS_LABEL, STATUS_TONE, when } from "@/lib/mobility";
import type { RiderSpace } from "@/lib/mobility-spaces";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Building2, CarFront, Crosshair, Home, Loader2, MapPin, ShieldCheck, Star, Trash2, Wallet } from "lucide-react";

export default function TransportRider() {
  const [s, setS] = useState<RiderSpace | null>(null);
  const [place, setPlace] = useState({ label: "", address: "", lat: null as number | null, lng: null as number | null });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => mrpc<RiderSpace>("mobility_rider_space").then(setS).catch((e) => toast.error(errMsg(e))), []);
  useEffect(() => { load(); }, [load]);

  const here = () => navigator.geolocation?.getCurrentPosition((p) => { setPlace((x) => ({ ...x, lat: p.coords.latitude, lng: p.coords.longitude })); toast.success("Position ajoutée"); },
    () => toast.error("Autorisez la localisation"), { enableHighAccuracy: true, timeout: 10000 });
  const savePlace = async () => {
    setBusy(true);
    try { await mrpc("save_mobility_place", { p_label: place.label, p_address: place.address, p_lat: place.lat, p_lng: place.lng }); setPlace({ label: "", address: "", lat: null, lng: null }); load(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const delPlace = async (id: string) => { try { await mrpc("delete_mobility_place", { p_id: id }); load(); } catch (e) { toast.error(errMsg(e)); } };

  if (!s) return <PageShell title="Mon espace transport"><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  return (
    <PageShell wide title="Mon espace transport" description="Réservez, suivez et payez vos trajets dans l'app. Vous pouvez aussi louer votre propre véhicule."
      actions={<Button variant="outline" asChild><Link to="/transport/mes-trajets">Tous mes trajets</Link></Button>}>
      <div className="grid grid-cols-3 gap-2">
        {KINDS.map((k) => (
          <Link key={k.value} to={k.value === "zem" ? "/transport" : `/transport?onglet=${k.value}`} className="rounded-xl border p-3 transition hover:border-primary hover:bg-primary/5">
            <span className="text-2xl" aria-hidden>{k.emoji}</span><span className="block font-semibold">{k.label}</span><span className="hidden text-xs text-muted-foreground sm:block">{k.hint}</span>
          </Link>
        ))}
      </div>

      {s.rider?.suspended_until && new Date(s.rider.suspended_until) > new Date() && (
        <Card className="mt-4 border-destructive"><CardContent className="p-3 text-sm">Votre accès au transport est suspendu jusqu'au {new Date(s.rider.suspended_until).toLocaleDateString("fr-FR")}. Contactez le support.</CardContent></Card>
      )}

      <Card className="mt-4"><CardHeader className="pb-2"><CardTitle className="text-base">À venir et en cours ({s.upcoming.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {s.upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Aucun trajet prévu.</p> : s.upcoming.map((t) => (
            <Link key={t.id} to={`/transport/mes-trajets?trajet=${t.id}`} className="block rounded-lg border p-2 text-sm hover:bg-muted/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{serviceLabel(t)} · {t.code}</p>
                <span className="flex gap-1">
                  {t.to_sign && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground">État des lieux à signer</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{when(t.start_at)} · {t.pickup_address}{t.dropoff_address ? ` → ${t.dropoff_address}` : ""} · {fcfa(t.price)}{t.deposit_held > 0 ? ` · caution bloquée ${fcfa(t.deposit_held)}` : ""}</p>
            </Link>
          ))}
          {s.to_rate > 0 && <p className="text-xs text-primary">{s.to_rate} trajet(s) à noter : vos avis aident les autres clients.</p>}
        </CardContent></Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Home className="h-4 w-4" />Adresses favorites</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {s.places.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
                <p><span className="font-medium">{p.label}</span> · <span className="text-muted-foreground">{p.address}</span>{p.lat !== null && <MapPin className="ml-1 inline h-3 w-3 text-primary" />}</p>
                <Button size="icon" variant="ghost" aria-label={`Supprimer ${p.label}`} onClick={() => delPlace(p.id)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            {s.places.length < 10 && (
              <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto_auto]">
                <Input value={place.label} onChange={(e) => setPlace({ ...place, label: e.target.value })} placeholder="Maison, Bureau…" maxLength={40} aria-label="Nom" />
                <Input value={place.address} onChange={(e) => setPlace({ ...place, address: e.target.value })} placeholder="Quartier, repère" maxLength={200} aria-label="Adresse" />
                <Button type="button" variant="outline" size="icon" aria-label="Utiliser ma position" onClick={here}><Crosshair className={`h-4 w-4 ${place.lat !== null ? "text-primary" : ""}`} /></Button>
                <Button disabled={busy || !place.label || place.address.length < 2} onClick={savePlace}>Ajouter</Button>
              </div>
            )}
          </CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">Trajets habituels</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.favourite_routes.length === 0 ? <p className="text-muted-foreground">Vos trajets fréquents apparaîtront ici.</p>
              : s.favourite_routes.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                  <p className="min-w-0 truncate">{r.kind === "zem" ? "🛵" : "🚕"} {r.pickup} → {r.dropoff} <span className="text-xs text-muted-foreground">({r.times} fois)</span></p>
                  <Button size="sm" variant="outline" asChild><Link to={r.kind === "zem" ? "/transport" : "/transport?onglet=car"}>Refaire</Link></Button>
                </div>
              ))}
          </CardContent></Card>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Dépensé ce mois</p><p className="text-xl font-bold">{fcfa(s.spent.month)}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Cette année</p><p className="text-xl font-bold">{fcfa(s.spent.year)}</p>
          {s.spent.saved_promo > 0 && <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{fcfa(s.spent.saved_promo)} économisés</p>}</CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Trajets</p><p className="text-xl font-bold">{s.spent.trips}</p>
          <p className="text-[11px] text-muted-foreground">🛵 {s.spent.zem} · 🚕 {s.spent.car} · 🚙 {s.spent.rental}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Portefeuille</p><p className="text-xl font-bold">{fcfa(s.balance ?? 0)}</p>
          {s.deposits_held > 0 && <p className="text-[11px] text-muted-foreground">{fcfa(s.deposits_held)} de caution bloquée</p>}</CardContent></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Star className="h-4 w-4 text-amber-500" />Ma note de client</CardTitle></CardHeader>
          <CardContent className="text-sm">{s.rider && s.rider.count > 0 ? `${s.rider.rating} / 5 (${s.rider.count} avis de chauffeurs)` : "Pas encore notée. Soyez à l'heure et respectueux : les chauffeurs vous notent aussi."}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" />Compte entreprise</CardTitle></CardHeader>
          <CardContent className="text-sm">{s.company ? <p>Vos trajets pro sont facturés à <b>{s.company.name}</b>{s.company.monthly_cap ? ` (plafond ${fcfa(s.company.monthly_cap)} / mois)` : ""}.</p>
            : <p className="text-muted-foreground">Votre employeur peut payer vos trajets pro. <Link className="text-primary underline" to="/entreprise">En savoir plus</Link></p>}</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CarFront className="h-4 w-4" />Louer mon véhicule</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {s.owned.vehicles > 0 ? (<>
              <p>{s.owned.approved} / {s.owned.vehicles} véhicule(s) validé(s) · {fcfa(s.owned.earned_month)} gagnés ce mois</p>
              {s.owned.requests > 0 && <p className="font-medium text-primary">{s.owned.requests} demande(s) de location à traiter</p>}
              <Button size="sm" asChild><Link to="/transport/conduire">Gérer mes véhicules et mon calendrier</Link></Button>
            </>) : (<>
              <p className="text-muted-foreground">Votre voiture dort au garage ? Louez-la avec ou sans chauffeur : caution et paiement dans l'app, état des lieux signé.</p>
              <Button size="sm" asChild><Link to="/transport/conduire">Proposer mon véhicule</Link></Button>
            </>)}
          </CardContent></Card>
      </div>

      <Card className="mt-4"><CardContent className="flex flex-wrap items-start gap-3 p-3 text-sm">
        <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
        <p className="flex-1">Chauffeurs et véhicules vérifiés, trajet partageable avec un proche, bouton SOS pendant la course. Tout se paie dans l'app <Wallet className="inline h-3 w-3" /> : ne donnez jamais d'espèces et ne partagez pas votre numéro.</p>
      </CardContent></Card>
    </PageShell>
  );
}
