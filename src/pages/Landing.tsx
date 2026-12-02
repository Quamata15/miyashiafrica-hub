// Landing pages for search engines and ads: /marche/<country|city>[/<category>].
// Same text as the crawler version (api/seo.js), built from api/_places.js.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { MapPin, ShieldCheck, Truck, Wallet, ChevronRight, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SEOHead from "@/components/SEOHead";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import PageHero from "@/components/layout/PageHero";
import MarketplaceProductCard from "@/components/marketplace/MarketplaceProductCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useCart } from "@/hooks/useCart";
import { useFavorites } from "@/hooks/useFavorites";
import { PHOTOS } from "@/lib/photos";
import { COUNTRIES, CITIES, WEST_AFRICA, placeOf, landingCopy } from "../../api/_places.js";
import type { Tables } from "@/integrations/supabase/types";
import NotFound from "./NotFound";

type Product = Tables<"products">;
type Category = { id: string; name: string; slug: string };

const CAT_PHOTO: Record<string, keyof typeof PHOTOS> = {
  "mode-textile": "waxFabrics", alimentation: "spiceSeller", agriculture: "grainsSeller", electronique: "phoneShopper",
  artisanat: "woodMask", "beaute-sante": "sheaWomen", vehicules: "motoGoods", "maison-deco": "treichville",
};

export default function Landing() {
  const { place: placeSlug = WEST_AFRICA, cat: catSlug } = useParams();
  const place = placeOf(placeSlug);
  const [cats, setCats] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[] | null>(null);
  const { addToCart } = useCart();
  const { isFavorite, toggleFavorite } = useFavorites();
  const cat = catSlug ? cats.find((c) => c.slug === catSlug) ?? null : null;

  useEffect(() => {
    supabase.from("categories").select("id, name, slug").order("name").then(({ data }) => setCats((data ?? []) as Category[]));
  }, []);

  useEffect(() => {
    if (!place || (catSlug && !cats.length)) return;
    setProducts(null);
    let q = supabase.from("products").select("*").eq("is_active", true).is("deleted_at", null).order("updated_at", { ascending: false }).limit(60);
    if (place.kind !== "region") q = q.or(place.match.map((m) => `location.ilike.*${m.replace(/[,()*]/g, "")}*`).join(","));
    if (catSlug) {
      const c = cats.find((x) => x.slug === catSlug);
      if (!c) { setProducts([]); return; }
      q = q.eq("category_id", c.id);
    }
    q.then(({ data }) => setProducts((data ?? []) as Product[]));
  }, [placeSlug, catSlug, cats.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const near = useMemo(() => {
    if (!place) return [];
    if (place.kind === "region") return COUNTRIES.map((c) => ({ slug: c.slug, name: c.name }));
    const country = COUNTRIES.find((c) => c.slug === (place.kind === "country" ? place.slug : place.country));
    return (country?.cities ?? []).map((k) => ({ slug: k, name: CITIES[k].name }));
  }, [place]);

  if (!place || (catSlug && cats.length && !cat)) return <NotFound />;
  const copy = landingCopy(place, cat, products?.length ?? 0);
  const photo = PHOTOS[CAT_PHOTO[catSlug ?? ""] ?? (place.kind === "city" || place.slug === "togo" ? "tomatoSeller" : "senegalMarket")];
  const parent = place.kind === "city" ? COUNTRIES.find((c) => c.slug === place.country) : null;
  const crumbs = [
    { name: "Accueil", url: "/" },
    ...(parent ? [{ name: parent.name, url: `/marche/${parent.slug}` }] : []),
    { name: place.name, url: `/marche/${place.slug}` },
    ...(cat ? [{ name: cat.name, url: `/marche/${place.slug}/${cat.slug}` }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <SEOHead
        title={copy.title}
        description={copy.description}
        canonical={`/marche/${place.slug}${cat ? `/${cat.slug}` : ""}`}
        image={products?.[0]?.images?.[0] ?? undefined}
        noindex={products !== null && products.length === 0}
        breadcrumbs={crumbs}
        jsonLd={{
          "@context": "https://schema.org", "@type": "CollectionPage", name: copy.h1, description: copy.description,
          mainEntity: { "@type": "ItemList", numberOfItems: products?.length ?? 0,
            itemListElement: (products ?? []).slice(0, 30).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${location.origin}/product/${p.id}`, name: p.title })) },
        }}
      />
      <Header />
      <main className="flex-1 pt-header pb-12">
        <div className="container mx-auto px-4">
          <nav aria-label="Fil d'Ariane" className="mb-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {crumbs.map((c, i) => (
              <span key={c.url} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="h-3 w-3" />}
                {i < crumbs.length - 1 ? <Link to={c.url} className="hover:text-primary">{c.name}</Link> : <span className="text-foreground">{c.name}</span>}
              </span>
            ))}
          </nav>

          <PageHero eyebrow={place.kind === "region" ? "Afrique de l'Ouest" : place.name} title={copy.h1} description={copy.intro[0]} photo={photo}>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {[{ i: ShieldCheck, t: "Vendeurs vérifiés" }, { i: Wallet, t: "Mobile money ou à la livraison" }, { i: Truck, t: "Livraison au km" }].map(({ i: I, t }) => (
                <span key={t} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-white backdrop-blur"><I className="h-3.5 w-3.5" />{t}</span>
              ))}
            </div>
          </PageHero>

          {/* Categories in this place */}
          <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
            <Link to={`/marche/${place.slug}`} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors ${!cat ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/60"}`}>Tout</Link>
            {cats.map((c) => (
              <Link key={c.slug} to={`/marche/${place.slug}/${c.slug}`}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors ${cat?.slug === c.slug ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/60"}`}>{c.name}</Link>
            ))}
          </div>

          {products === null ? (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
          ) : products.length ? (
            <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.04 } } }} className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {products.map((p) => (
                <MarketplaceProductCard key={p.id} product={p} viewMode="grid" isFavorite={isFavorite(p.id)} toggleFavorite={toggleFavorite}
                  addToCart={addToCart} rating={0} isVerified={false} />
              ))}
            </motion.div>
          ) : (
            <div className="rounded-3xl border border-dashed p-8 text-center">
              <Store className="mx-auto mb-3 h-10 w-10 text-primary" />
              <p className="font-display text-lg font-bold">Pas encore d'article ici</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Soyez le premier vendeur {place.in}{cat ? ` en ${cat.name.toLowerCase()}` : ""}, ou parcourez tout le marché.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button asChild><Link to="/create">Vendre ici</Link></Button>
                <Button asChild variant="outline"><Link to={`/marche/${WEST_AFRICA}${cat ? `/${cat.slug}` : ""}`}>Voir toute l'Afrique de l'Ouest</Link></Button>
              </div>
            </div>
          )}

          <section className="mt-10 grid gap-6 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <h2 className="font-display text-xl font-bold">Acheter {cat ? cat.name.toLowerCase() : "en ligne"} {place.in}</h2>
              {copy.intro.slice(1).map((t) => <p key={t} className="text-sm text-muted-foreground">{t}</p>)}
              <h2 className="pt-2 font-display text-xl font-bold">Questions fréquentes</h2>
              <div className="divide-y rounded-2xl border">
                {copy.faq.map(([q, a]) => (
                  <details key={q} className="group p-4">
                    <summary className="cursor-pointer list-none font-medium marker:hidden">{q}</summary>
                    <p className="mt-2 text-sm text-muted-foreground">{a}</p>
                  </details>
                ))}
              </div>
            </div>
            <aside className="rounded-2xl border p-4">
              <h2 className="mb-3 flex items-center gap-2 font-display font-bold"><MapPin className="h-4 w-4 text-primary" />{place.kind === "region" ? "Par pays" : "Autres villes"}</h2>
              <div className="flex flex-wrap gap-2">
                {near.filter((n) => n.slug !== place.slug).map((n) => (
                  <Link key={n.slug} to={`/marche/${n.slug}${cat ? `/${cat.slug}` : ""}`} className="rounded-full bg-muted px-3 py-1 text-sm hover:bg-primary/10 hover:text-primary">{n.name}</Link>
                ))}
                {place.kind !== "region" && <Link to={`/marche/${WEST_AFRICA}${cat ? `/${cat.slug}` : ""}`} className="rounded-full bg-muted px-3 py-1 text-sm hover:bg-primary/10 hover:text-primary">Toute l'Afrique de l'Ouest</Link>}
              </div>
            </aside>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
