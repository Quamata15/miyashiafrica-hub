// « Le marché » : the heart of MIYASHI. Every sector and its aisles on one screen — products, meals, zem and taxi,
// homes to rent, services, jobs, parcels — for every account, with or without a space. It is the home screen of
// signed-in buyers; sellers and other pros reach their space from the menu.
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search, ShieldCheck } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { SECTORS } from "@/lib/market";
import { PHOTOS, photoUrl } from "@/lib/photos";
import { Recommendations, RecentlyViewed } from "@/components/commerce/ProductTiles";
import { SiteBanners, SponsoredStrip } from "@/components/home/SiteBanners";

export default function Market() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const go = (e: FormEvent) => { e.preventDefault(); const t = q.trim(); navigate(t ? `/recherche?q=${encodeURIComponent(t)}` : "/recherche"); };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Le marché" description="Tout le marché d'Afrique de l'Ouest au même endroit : produits, plats, zem et taxi, logements, services, emplois et colis. Paiement dans l'app."
        canonical="/marche" />
      <Header />
      <main className="flex-1 pt-header pb-10">
        <div className="container mx-auto max-w-6xl px-4">
          <section className="mb-5">
            <h1 className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">Le marché</h1>
            <p className="mt-0.5 text-sm text-muted-foreground sm:text-base">Tout ce que vous cherchez, au même endroit. Vous payez dans l'app, protégé jusqu'à la réception.</p>
            <form onSubmit={go} role="search" className="relative mt-3">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} type="search" enterKeyHint="search" aria-label="Rechercher sur le marché"
                placeholder="Riz, pagne, zem, studio, coiffeuse, plat du jour…"
                className="h-12 w-full rounded-2xl border border-foreground/10 bg-card pl-12 pr-28 text-base shadow-card outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/20" />
              <button type="submit" className="absolute right-1.5 top-1/2 h-9 -translate-y-1/2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">Chercher</button>
            </form>
          </section>

          <h2 className="sr-only">Les secteurs du marché</h2>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {SECTORS.map((s, i) => (
              <li key={s.key} className={i === 0 ? "col-span-2 lg:col-span-1" : undefined}>
                <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-foreground/10 bg-card shadow-card">
                  <Link to={s.href} className="group relative block aspect-[16/9] overflow-hidden">
                    <img src={photoUrl(PHOTOS[s.photo], 640, 360)} alt="" loading={i < 4 ? "eager" : "lazy"} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                    <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 text-white">
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-display text-base font-bold leading-tight sm:text-lg"><s.icon className="h-4 w-4 shrink-0" />{s.label}</span>
                        <span className="mt-0.5 hidden text-xs text-white/85 sm:block">{s.hint}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                  <div className="flex flex-wrap gap-1.5 p-2.5">
                    {s.aisles.slice(0, i === 0 ? 8 : 4).map((a) => (
                      <Link key={a.href + a.label} to={a.href} className="rounded-full border bg-background px-2.5 py-1 text-xs font-medium hover:border-primary/50 hover:bg-primary/5">{a.label}</Link>
                    ))}
                    {s.aisles.length > (i === 0 ? 8 : 4) && <Link to={s.href} className="rounded-full px-2 py-1 text-xs font-semibold text-primary">Tout voir</Link>}
                  </div>
                </article>
              </li>
            ))}
          </ul>

          <p className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            Paiement uniquement dans l'app (Mobile Money, carte) : le vendeur, le chauffeur ou le propriétaire est payé quand le service est rendu. Jamais d'espèces.
          </p>

          <div className="mt-6"><SponsoredStrip kind="product" title="À la une sur le marché" /></div>
          <Recommendations title="Pour vous" />
          <RecentlyViewed />
          <div className="-mx-4 mt-6"><SiteBanners placement="marketplace_top" /></div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
