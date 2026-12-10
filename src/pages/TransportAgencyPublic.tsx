// Public page of a verified rental company: presentation, rating, fleet with prices. Booking and questions only in the app.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { fcfa } from "@/lib/prefs";
import { fromPrice, mrpc, vehicleName, type Vehicle } from "@/lib/mobility";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BadgeCheck, Clock, Loader2, MapPin, Star, Users } from "lucide-react";
import { T, useT } from "@/lib/i18n";

type PublicAgency = { found: boolean; name: string; slug: string; logo_url: string | null; cover_url: string | null; city: string; country: string;
  description: string | null; opening_hours: string | null; since: string; drivers: number; rating: number | null; ratings: number; vehicles: Vehicle[] };

export default function TransportAgencyPublic() {
  const { t: trUi } = useT();
  const { slug = "" } = useParams();
  const [a, setA] = useState<PublicAgency | null>(null);
  useEffect(() => { mrpc<PublicAgency>("mobility_agency_public", { p_slug: slug }).then(setA).catch(() => setA({ found: false } as PublicAgency)); }, [slug]);

  if (!a) return <PageShell title={trUi("Agence de location")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!a.found) return <PageShell title={trUi("Agence introuvable")}><p className="text-sm text-muted-foreground"><T>{"Cette agence n'existe pas ou n'est plus active."}</T>{" "}<Link className="text-primary underline" to="/transport?onglet=rental"><T>{"Voir toutes les locations"}</T></Link></p></PageShell>;
  return (
    <PageShell wide photo={null} title={a.name} description={`Location de véhicules à ${a.city}`}>
      {a.cover_url && <img src={a.cover_url} alt="" className="mb-4 h-40 w-full rounded-2xl object-cover sm:h-56" />}
      <Card><CardContent className="flex flex-wrap items-start gap-4 p-4">
        {a.logo_url && <img src={a.logo_url} alt={`Logo ${a.name}`} className="h-16 w-16 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1 space-y-1 text-sm">
          <p className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><BadgeCheck className="h-4 w-4" /><T>{"Agence vérifiée par MIYASHI"}</T></p>
          <p className="flex flex-wrap gap-3 text-muted-foreground">
            <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{a.city}</span>
            {a.opening_hours && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{a.opening_hours}</span>}
            {a.rating && <span className="flex items-center gap-1"><Star className="h-3 w-3 text-amber-500" />{a.rating} ({a.ratings} {" "}<T>{"avis)"}</T></span>}
            {a.drivers > 0 && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{a.drivers} {" "}<T>{"chauffeurs"}</T></span>}
            <span><T>{"Sur MIYASHI depuis"}</T>{" "}{new Date(a.since).getFullYear()}</span>
          </p>
          {a.description && <p className="whitespace-pre-line pt-1">{a.description}</p>}
        </div>
      </CardContent></Card>
      <h2 className="mb-2 mt-6 font-display text-lg font-semibold"><T>{"Véhicules ("}</T>{a.vehicles.length})</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {a.vehicles.map((v) => {
          const p = fromPrice(v);
          return (
            <Card key={v.id} className="overflow-hidden">
              {v.photo_url ? <img src={v.photo_url} alt={vehicleName(v)} loading="lazy" className="h-36 w-full object-cover" /> : <div className="h-36 bg-muted" />}
              <CardContent className="space-y-1 p-3 text-sm">
                <p className="font-semibold">{vehicleName(v)}{v.year ? ` (${v.year})` : ""}</p>
                <p className="text-xs text-muted-foreground">{v.kind === "rental" ? `${v.with_driver ? "Avec chauffeur" : ""}${v.with_driver && v.self_drive ? " · " : ""}${v.self_drive ? "Sans chauffeur" : ""}` : v.kind === "car" ? trUi("Courses en voiture") : trUi("Zem")} · {v.seats} {" "}<T>{"places"}</T>{v.out_of_city ? trUi(" · hors ville possible") : ""}</p>
                {p && <p className="font-semibold">{fcfa(p.amount)} <span className="text-xs font-normal text-muted-foreground">{p.unit}</span></p>}
                {v.deposit > 0 && <p className="text-xs text-muted-foreground"><T>{"Caution"}</T>{" "}{fcfa(v.deposit)}<T>{", bloquée dans l'app et rendue au retour"}</T></p>}
                {v.kind === "rental" && <Button size="sm" className="mt-1 w-full" asChild><Link to="/transport?onglet=rental"><T>{"Réserver dans l'app"}</T></Link></Button>}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Réservation, caution et paiement se font uniquement dans l'app MIYASHI : jamais d'espèces ni de paiement par téléphone."}</T></p>
    </PageShell>
  );
}
