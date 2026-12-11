// Public page of a real estate agency checked by MIYASHI: presentation, services, listings. Contact and visits in the app.
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, Clock, Loader2, MapPin, Users } from "lucide-react";
import { rrpc, type ListingCard } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import ListingCardView from "@/components/realestate/ListingCardView";
import { Card, CardContent } from "@/components/ui/card";
import { T, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { fcfa } from "@/lib/prefs";
import { fontClass, sectionOrder, themeVars, type PageCfg } from "@/lib/pageThemes";
import { AnnouncementBand, PageHero } from "@/components/studio/PageHero";

const SECTIONS = ["featured", "listings", "story", "services", "team"] as const;

type PublicAgency = { found: boolean; name: string; slug: string; logo_url: string | null; cover_url: string | null; city: string; country: string; description: string | null;
  opening_hours: string | null; services: string[]; since: string; agents: number; deals: number; listings: ListingCard[]; page?: PageCfg | null };
const SERVICES: Record<string, string> = { location: "Location", vente: "Vente", gestion_locative: "Gestion locative", syndic: "Syndic", terrains: "Terrains", construction: "Construction",
  estimation: "Estimation", courte_duree: "Courte durée", bureaux: "Bureaux et commerces" };

export default function RealEstateAgencyPublic() {
  const { t: trUi } = useT();
  const { slug = "" } = useParams();
  const [a, setA] = useState<PublicAgency | null>(null);
  useEffect(() => { rrpc<PublicAgency>("re_agency_public", { p_slug: slug }).then(setA).catch(() => setA({ found: false } as PublicAgency)); }, [slug]);

  if (!a) return <PageShell title={trUi("Agence immobilière")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!a.found) return <PageShell title={trUi("Agence introuvable")}><p className="text-sm text-muted-foreground"><T>{"Cette agence n'existe pas ou n'est plus active."}</T>{" "}<Link className="text-primary underline" to="/immobilier"><T>{"Voir les annonces"}</T></Link></p></PageShell>;
  const cfg = a.page ?? null;
  const layout = cfg?.layout ?? "grille";
  const order = sectionOrder(cfg, SECTIONS);
  const featured = (cfg?.featured ?? []).map((id) => a.listings.find((l) => l.id === id)).filter((l): l is ListingCard => !!l);
  const grid = (list: ListingCard[]) => layout === "liste" ? (
    <div className="space-y-2">{list.map((l) => (
      <Link key={l.id} to={`/immobilier/annonce/${l.ref}`} className="flex gap-3 rounded-2xl border bg-card p-2 transition hover:shadow-md">
        {l.photo ? <img src={l.photo} alt="" loading="lazy" className="h-24 w-32 shrink-0 rounded-xl object-cover" /> : <span className="h-24 w-32 shrink-0 rounded-xl bg-muted" />}
        <span className="min-w-0 flex-1 text-sm"><b className="line-clamp-1">{l.title}</b><span className="block text-xs text-muted-foreground">{[l.district, l.city].filter(Boolean).join(", ")}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{[l.bedrooms ? `${l.bedrooms} ch.` : null, l.surface_m2 ? `${l.surface_m2} m²` : null, l.furnished === "furnished" ? trUi("meublé") : null].filter(Boolean).join(" · ")}</span>
          <b className="mt-1 block text-primary">{fcfa(l.price)}</b></span>
      </Link>))}</div>
  ) : (
    <div className={cn("grid gap-4 sm:grid-cols-2", layout === "vitrine" ? "lg:grid-cols-2 [&>*:first-child]:sm:col-span-2" : "lg:grid-cols-3")}>{list.map((l) => <ListingCardView key={l.id} l={l} />)}</div>
  );
  const blocks: Record<string, ReactNode> = {
    featured: featured.length > 0 && <section aria-label={trUi("Biens vedettes")}><h2 className="mb-2 font-display text-lg font-semibold">✨ <T>{"Biens vedettes"}</T></h2>{grid(featured)}</section>,
    listings: <section aria-label={trUi("Annonces")}><h2 className="mb-2 font-display text-lg font-semibold"><T>{"Toutes nos annonces"}</T> ({a.listings.length})</h2>
      {a.listings.length ? grid(a.listings) : <p className="text-sm text-muted-foreground"><T>{"Aucune annonce en ligne pour le moment."}</T></p>}</section>,
    story: (cfg?.story || a.description) && <section aria-label={trUi("Notre histoire")} className="rounded-2xl border bg-card p-4"><h2 className="mb-2 font-display text-lg font-semibold">📖 <T>{"Notre histoire"}</T></h2>
      <p className="whitespace-pre-line text-sm leading-relaxed">{cfg?.story || a.description}</p></section>,
    services: a.services.length > 0 && <section aria-label={trUi("Nos services")}><h2 className="mb-2 font-display text-lg font-semibold"><T>{"Nos services"}</T></h2>
      <div className="flex flex-wrap gap-2">{a.services.map((x) => <span key={x} className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-sm">{SERVICES[x] ?? x}</span>)}</div></section>,
    team: <section aria-label={trUi("L'équipe")} className="rounded-2xl border bg-card p-4 text-sm"><h2 className="mb-1 font-display text-lg font-semibold"><T>{"L'équipe"}</T></h2>
      <p className="text-muted-foreground">{a.agents} {trUi("agent(s) vérifié(s)")} · {trUi("sur MIYASHI depuis")} {new Date(a.since).getFullYear()}. <T>{"Écrivez-nous et réservez vos visites depuis chaque annonce : tout passe par l'application."}</T></p></section>,
  };
  return (
    <PageShell wide photo={null} hideTitle title={a.name} description={`Agence immobilière à ${a.city}`}>
      <SEOHead title={`${a.name} – agence immobilière à ${a.city}`} canonical={`/immobilier/agence/${a.slug}`} image={a.cover_url ?? a.logo_url ?? undefined}
        description={`${a.name}, agence vérifiée par MIYASHI à ${a.city} : ${a.listings.length} annonce(s) de location et de vente.`}
        jsonLd={{ "@context": "https://schema.org", "@type": "RealEstateAgent", name: a.name, image: a.logo_url ?? undefined, address: { "@type": "PostalAddress", addressLocality: a.city, addressCountry: a.country }, openingHours: a.opening_hours ?? undefined }} />
      <div style={themeVars(cfg)} className={cn("space-y-5", fontClass(cfg))}>
        <div className="space-y-2">
          <PageHero cfg={cfg} title={a.name} logo={a.logo_url} cover={a.cover_url} subtitle={`${trUi("Agence immobilière")} · ${a.city}`}
            badges={<span className="flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white"><BadgeCheck className="h-3.5 w-3.5" /><T>{"Vérifiée par MIYASHI"}</T></span>} />
          <AnnouncementBand text={cfg?.announcement} />
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <Fact icon={MapPin} label={trUi("Ville")} value={a.city} />
          <Fact icon={Users} label={trUi("Agents")} value={String(a.agents)} />
          <Fact icon={BadgeCheck} label={trUi("Contrats sur MIYASHI")} value={String(a.deals)} />
          <Fact icon={Clock} label={a.opening_hours ? trUi("Horaires") : trUi("Depuis")} value={a.opening_hours ?? String(new Date(a.since).getFullYear())} />
        </div>
        {order.map((k) => <Fragment key={k}>{blocks[k]}</Fragment>)}
      </div>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Visites, avance, caution et loyers se règlent uniquement dans l'app MIYASHI, jamais en espèces."}</T></p>
    </PageShell>
  );
}

function Fact({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return <div className="rounded-2xl border bg-card p-3"><p className="flex items-center gap-1 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5 text-primary" />{label}</p><p className="truncate font-semibold">{value}</p></div>;
}
