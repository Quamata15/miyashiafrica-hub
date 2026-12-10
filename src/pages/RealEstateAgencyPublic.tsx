// Public page of a real estate agency checked by MIYASHI: presentation, services, listings. Contact and visits in the app.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, Clock, Loader2, MapPin, Users } from "lucide-react";
import { rrpc, type ListingCard } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import ListingCardView from "@/components/realestate/ListingCardView";
import { Card, CardContent } from "@/components/ui/card";
import { T, useT } from "@/lib/i18n";

type PublicAgency = { found: boolean; name: string; slug: string; logo_url: string | null; cover_url: string | null; city: string; country: string; description: string | null;
  opening_hours: string | null; services: string[]; since: string; agents: number; deals: number; listings: ListingCard[] };
const SERVICES: Record<string, string> = { location: "Location", vente: "Vente", gestion_locative: "Gestion locative", syndic: "Syndic", terrains: "Terrains", construction: "Construction",
  estimation: "Estimation", courte_duree: "Courte durée", bureaux: "Bureaux et commerces" };

export default function RealEstateAgencyPublic() {
  const { t: trUi } = useT();
  const { slug = "" } = useParams();
  const [a, setA] = useState<PublicAgency | null>(null);
  useEffect(() => { rrpc<PublicAgency>("re_agency_public", { p_slug: slug }).then(setA).catch(() => setA({ found: false } as PublicAgency)); }, [slug]);

  if (!a) return <PageShell title={trUi("Agence immobilière")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!a.found) return <PageShell title={trUi("Agence introuvable")}><p className="text-sm text-muted-foreground"><T>{"Cette agence n'existe pas ou n'est plus active."}</T>{" "}<Link className="text-primary underline" to="/immobilier"><T>{"Voir les annonces"}</T></Link></p></PageShell>;
  return (
    <PageShell wide photo={null} title={a.name} description={`Agence immobilière à ${a.city}`}>
      <SEOHead title={`${a.name} – agence immobilière à ${a.city}`} canonical={`/immobilier/agence/${a.slug}`} image={a.cover_url ?? a.logo_url ?? undefined}
        description={`${a.name}, agence vérifiée par MIYASHI à ${a.city} : ${a.listings.length} annonce(s) de location et de vente.`}
        jsonLd={{ "@context": "https://schema.org", "@type": "RealEstateAgent", name: a.name, image: a.logo_url ?? undefined, address: { "@type": "PostalAddress", addressLocality: a.city, addressCountry: a.country }, openingHours: a.opening_hours ?? undefined }} />
      {a.cover_url && <img src={a.cover_url} alt="" className="mb-4 h-40 w-full rounded-2xl object-cover sm:h-56" />}
      <Card><CardContent className="flex flex-wrap items-start gap-4 p-4">
        {a.logo_url && <img src={a.logo_url} alt={`Logo ${a.name}`} className="h-16 w-16 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1 space-y-1 text-sm">
          <p className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><BadgeCheck className="h-4 w-4" /><T>{"Agence vérifiée par MIYASHI"}</T></p>
          <p className="flex flex-wrap gap-3 text-muted-foreground">
            <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{a.city}</span>
            {a.opening_hours && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{a.opening_hours}</span>}
            <span className="flex items-center gap-1"><Users className="h-3 w-3" />{a.agents} {" "}<T>{"agent(s)"}</T></span>
            <span>{a.deals} {" "}<T>{"contrat(s) conclus sur MIYASHI"}</T></span><span><T>{"Depuis"}</T>{" "}{new Date(a.since).getFullYear()}</span>
          </p>
          {a.services.length > 0 && <div className="flex flex-wrap gap-1">{a.services.map((s) => <span key={s} className="rounded-full bg-muted px-2 py-0.5 text-xs">{SERVICES[s] ?? s}</span>)}</div>}
          {a.description && <p className="whitespace-pre-line pt-1">{a.description}</p>}
        </div>
      </CardContent></Card>
      <h2 className="mb-2 mt-6 font-display text-lg font-semibold"><T>{"Annonces ("}</T>{a.listings.length})</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{a.listings.map((l) => <ListingCardView key={l.id} l={l} />)}</div>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Visites, avance, caution et loyers se règlent uniquement dans l'app MIYASHI, jamais en espèces."}</T></p>
    </PageShell>
  );
}
