import { useState, useEffect, useMemo } from "react";
import { trackSearch } from "@/lib/tracking";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useNearMe, NEAR_KM } from "@/hooks/useNearMe";
import { useSynonyms, expandTerms } from "@/lib/synonyms";
import NearToggle from "@/components/search/NearToggle";
import SEOHead from "@/components/SEOHead";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Package, Grid3X3, List, ArrowUpDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useCart } from "@/hooks/useCart";
import { useFavorites } from "@/hooks/useFavorites";
import AdvancedSearchFilters, { ActiveFilterPills, type SearchFilters } from "@/components/search/AdvancedSearchFilters";
import MarketplaceProductCard from "@/components/marketplace/MarketplaceProductCard";
import MarketplacePagination from "@/components/marketplace/MarketplacePagination";
import { ImageSearchButton, SemanticResults, VoiceSearchButton } from "@/components/search/SmartSearch";
import { Recommendations } from "@/components/commerce/ProductTiles";
import { SiteBanners, SponsoredStrip } from "@/components/home/SiteBanners";
import type { Tables } from "@/integrations/supabase/types";
import PageHero from "@/components/layout/PageHero";
import MarketSectorBar from "@/components/market/MarketSectorBar";
import { PHOTOS } from "@/lib/photos";

type Product = Tables<"products">;
type Category = Tables<"categories">;

const ITEMS_PER_PAGE = 24;

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const Marketplace = () => {
  const { addToCart } = useCart();
  const { isFavorite, toggleFavorite } = useFavorites();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [sellerNames, setSellerNames] = useState<Map<string, string>>(new Map());
  const [categories, setCategories] = useState<Category[]>([]);
  const [verifiedSellers, setVerifiedSellers] = useState<Set<string>>(new Set());
  const [promotions, setPromotions] = useState<Map<string, { discount_type: string; discount_value: number }>>(new Map());
  const [filters, setFilters] = useState<SearchFilters>({
    searchTerm: searchParams.get("q") || "",
    selectedCategory: null,
    priceRange: [0, 10000000],
    location: "",
    minRating: 0,
    sortBy: "newest",
  });
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [productRatings, setProductRatings] = useState<Map<string, number>>(new Map());
  const [currentPage, setCurrentPage] = useState(1);

  const updateFilters = (partial: Partial<SearchFilters>) =>
    setFilters((prev) => ({ ...prev, ...partial }));

  const resetFilters = () =>
    setFilters({ searchTerm: "", selectedCategory: null, priceRange: [0, 10000000], location: "", minRating: 0, sortBy: "newest" });

  useEffect(() => { fetchProducts(); fetchCategories(); }, []);
  // A link to another aisle while this page is open (sector bar, menu) switches the filter.
  const wantedCat = searchParams.get("categorie"), wantedQ = searchParams.get("q");
  useEffect(() => {
    if (!categories.length) return;
    const hit = wantedCat ? categories.find((c) => c.slug === wantedCat) : undefined;
    setFilters((f) => ({ ...f, selectedCategory: hit?.id ?? null, searchTerm: wantedQ ?? f.searchTerm }));
  }, [wantedCat, wantedQ, categories]);
  useEffect(() => { setCurrentPage(1); }, [filters]);

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("products").select("*").eq("is_active", true).order("created_at", { ascending: false });

    if (!error && data) {
      const { data: activeBoosts } = await supabase.from("boosts")
        .select("user_id, boost_type").eq("is_active", true).eq("boost_type", "product")
        .gt("expires_at", new Date().toISOString());

      const boostedSellerIds = new Set((activeBoosts || []).map((b: any) => b.user_id));
      const sorted = [...data].sort((a, b) => {
        const diff = (boostedSellerIds.has(b.seller_id) ? 1 : 0) - (boostedSellerIds.has(a.seller_id) ? 1 : 0);
        return diff !== 0 ? diff : new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      setProducts(sorted);

      const sellerIds = [...new Set(data.map(p => p.seller_id))];
      if (sellerIds.length > 0) {
        const [profilesRes, promosRes, namesRes] = await Promise.all([
          supabase.from("profiles_public").select("user_id, is_verified").in("user_id", sellerIds).eq("is_verified", true),
          supabase.from("promotions").select("user_id, discount_type, discount_value, target_id")
            .in("user_id", sellerIds).eq("is_active", true).in("type", ["discount", "seasonal"])
            .lte("start_date", new Date().toISOString()).gt("end_date", new Date().toISOString()),
          supabase.from("profiles_public").select("user_id, full_name, username").in("user_id", sellerIds),
        ]);
        if (namesRes.data) {
          const nm = new Map<string, string>();
          for (const p of namesRes.data) if (p.user_id) nm.set(p.user_id, p.username || p.full_name || "");
          setSellerNames(nm);
        }
        if (profilesRes.data) setVerifiedSellers(new Set(profilesRes.data.map(p => p.user_id!)));
        if (promosRes.data && promosRes.data.length > 0) {
          const promoMap = new Map<string, { discount_type: string; discount_value: number }>();
          for (const p of promosRes.data) {
            if (!p.user_id) continue;
            // shop-wide promotions by seller, product promotions by "p:<id>"
            const key = p.target_id ? `p:${p.target_id}` : p.user_id;
            const existing = promoMap.get(key);
            if (!existing || (p.discount_value || 0) > existing.discount_value)
              promoMap.set(key, { discount_type: p.discount_type || "percentage", discount_value: p.discount_value || 0 });
          }
          setPromotions(promoMap);
        }
      }

      const productIds = data.map(p => p.id);
      if (productIds.length > 0) {
        const { data: reviewsData } = await supabase.from("reviews").select("product_id, rating").in("product_id", productIds);
        if (reviewsData) {
          const ratingMap = new Map<string, number>();
          const countMap = new Map<string, number>();
          for (const r of reviewsData) {
            if (!r.product_id) continue;
            ratingMap.set(r.product_id, (ratingMap.get(r.product_id) || 0) + r.rating);
            countMap.set(r.product_id, (countMap.get(r.product_id) || 0) + 1);
          }
          const avgMap = new Map<string, number>();
          for (const [id, total] of ratingMap) avgMap.set(id, total / (countMap.get(id) || 1));
          setProductRatings(avgMap);
        }
      }
    }
    setLoading(false);
  };

  const fetchCategories = async () => {
    const { data, error } = await supabase.from("categories").select("*").eq("type", "product");
    if (!error && data) {
      setCategories(data);
      // Links from the home page aisles open the matching category (?categorie=slug).
      const slug = searchParams.get("categorie");
      const hit = slug ? data.find((c) => c.slug === slug) : undefined;
      if (hit) setFilters((f) => ({ ...f, selectedCategory: hit.id }));
    }
  };

  // Proximity: what is within 25 km comes first (and only that, if the person keeps the filter on).
  const near = useNearMe();
  const [dist, setDist] = useState<Map<string, number>>(new Map());
  const [onlyNear, setOnlyNear] = useState(true);
  useEffect(() => {
    if (!near.pos) return;
    supabase.rpc("products_near", { p_lat: near.pos.lat, p_lng: near.pos.lng, p_radius_km: 20000, p_limit: 500 })
      .then(({ data }) => setDist(new Map((data ?? []).map((r) => [r.product_id, r.distance_km]))));
  }, [near.pos]);
  const nearCount = useMemo(() => products.filter((p) => (dist.get(p.id) ?? Infinity) <= NEAR_KM).length, [products, dist]);
  const nearActive = !!near.pos && onlyNear && nearCount > 0;

  // "ceeb" (wolof) also finds "riz", "avɔ" (éwé) finds "pagne"…
  const synonyms = useSynonyms();
  useEffect(() => {
    const t = window.setTimeout(() => trackSearch(filters.searchTerm), 1500);
    return () => window.clearTimeout(t);
  }, [filters.searchTerm]);
  const terms = useMemo(() => expandTerms(filters.searchTerm, synonyms).map((t) => t.toLowerCase()), [filters.searchTerm, synonyms]);

  const filteredProducts = useMemo(() => products
    .filter((product) => {
      const sellerName = sellerNames.get(product.seller_id) || "";
      const hay = `${product.title} ${product.description ?? ""} ${sellerName}`.toLowerCase();
      return (
        (!terms.length || terms.some((t) => hay.includes(t))) &&
        (!filters.selectedCategory || product.category_id === filters.selectedCategory) &&
        product.price >= filters.priceRange[0] && product.price <= filters.priceRange[1] &&
        (!filters.location || product.location?.toLowerCase().includes(filters.location.toLowerCase())) &&
        (filters.minRating === 0 || (productRatings.get(product.id) || 0) >= filters.minRating) &&
        (!nearActive || (dist.get(product.id) ?? Infinity) <= NEAR_KM)
      );
    })
    .sort((a, b) => {
      switch (filters.sortBy) {
        case "nearest": return (dist.get(a.id) ?? Infinity) - (dist.get(b.id) ?? Infinity);
        case "price-asc": return a.price - b.price;
        case "price-desc": return b.price - a.price;
        case "rating-desc": return (productRatings.get(b.id) || 0) - (productRatings.get(a.id) || 0);
        case "oldest": return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        default: {
          // Newest: nearby first, then featured, then most recent. Nothing nearby: closest first.
          if (near.pos && nearCount === 0 && dist.size) return (dist.get(a.id) ?? Infinity) - (dist.get(b.id) ?? Infinity);
          const na = (dist.get(a.id) ?? Infinity) <= NEAR_KM ? 1 : 0, nb = (dist.get(b.id) ?? Infinity) <= NEAR_KM ? 1 : 0;
          if (na !== nb) return nb - na;
          const fa = (a as { is_featured?: boolean }).is_featured ? 1 : 0, fb = (b as { is_featured?: boolean }).is_featured ? 1 : 0;
          if (fa !== fb) return fb - fa;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
      }
    }), [products, filters, productRatings, sellerNames, dist, nearActive, near.pos, nearCount, terms]);

  const totalPages = Math.ceil(filteredProducts.length / ITEMS_PER_PAGE);
  const paginatedProducts = filteredProducts.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Marketplace" description="Découvrez des milliers de produits authentiques africains sur MIYASHI." canonical="/marketplace"
        breadcrumbs={[{ name: "Accueil", url: "/" }, { name: "Marketplace", url: "/marketplace" }]} />
      <Header />
      <main className="flex-1 pt-header pb-10">
        <div className="container mx-auto px-4">
          <MarketSectorBar className="mb-3" />
          {/* Hero: on phones the products come first */}
          <div className="hidden sm:block">
            <PageHero
              eyebrow="Marketplace"
              title="Tout le marché, en un seul endroit"
              description="Mode, vivres, électronique, maison : des vendeurs vérifiés d'Afrique de l'Ouest, payés seulement quand vous avez reçu."
              photo={PHOTOS.treichville}
            />
          </div>
          <SponsoredStrip kind="product" title="Produits à la une" />

          {/* Filters Bar */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="bg-card rounded-2xl p-4 shadow-card mb-8">
            <div className="flex flex-col lg:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5" />
                <Input placeholder="Rechercher un produit ou vendeur..." value={filters.searchTerm}
                  onChange={(e) => updateFilters({ searchTerm: e.target.value })} className="pl-12 pr-24 h-12 rounded-xl border-muted" />
                <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center">
                  <VoiceSearchButton onResult={(t) => updateFilters({ searchTerm: t })} />
                  <ImageSearchButton onResult={(t) => updateFilters({ searchTerm: t })} />
                </div>
              </div>
              <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 scrollbar-none lg:max-w-[45%]" role="group" aria-label="Rayons">
                <Button variant={filters.selectedCategory === null ? "default" : "outline"} size="sm"
                  onClick={() => updateFilters({ selectedCategory: null })} className="shrink-0 rounded-full">Tous</Button>
                {categories.map((cat) => (
                  <Button key={cat.id} variant={filters.selectedCategory === cat.id ? "default" : "outline"} size="sm"
                    onClick={() => updateFilters({ selectedCategory: cat.id })} className="shrink-0 rounded-full">{cat.name}</Button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Select value={filters.sortBy} onValueChange={(v) => updateFilters({ sortBy: v })}>
                  <SelectTrigger className="w-40 h-10 rounded-xl" aria-label="Trier par">
                    <ArrowUpDown className="w-4 h-4 mr-2" /><SelectValue placeholder="Trier par" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Pertinence</SelectItem>
                    <SelectItem value="nearest">Plus proches</SelectItem>
                    <SelectItem value="oldest">Plus anciens</SelectItem>
                    <SelectItem value="price-asc">Prix croissant</SelectItem>
                    <SelectItem value="price-desc">Prix décroissant</SelectItem>
                    <SelectItem value="rating-desc">Meilleures notes</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center border rounded-xl p-1">
                  <Button variant={viewMode === "grid" ? "default" : "ghost"} size="icon" className="h-8 w-8 rounded-lg" aria-label="Affichage en grille" aria-pressed={viewMode === "grid"}
                    onClick={() => setViewMode("grid")}><Grid3X3 className="h-4 w-4" /></Button>
                  <Button variant={viewMode === "list" ? "default" : "ghost"} size="icon" className="h-8 w-8 rounded-lg" aria-label="Affichage en liste" aria-pressed={viewMode === "list"}
                    onClick={() => setViewMode("list")}><List className="h-4 w-4" /></Button>
                </div>
                <AdvancedSearchFilters filters={filters} onFiltersChange={updateFilters} onReset={resetFilters} categories={categories} type="product" />
              </div>
            </div>
          </motion.div>

          <ActiveFilterPills filters={filters} categories={categories} onFiltersChange={updateFilters} />

          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <p className="text-muted-foreground">
              <span className="font-semibold text-foreground">{filteredProducts.length}</span> produits trouvés
            </p>
            <NearToggle near={near} active={nearActive} onlyNear={onlyNear} setOnlyNear={setOnlyNear} nearCount={nearCount} what="produit" />
          </div>

          {/* Products */}
          {loading ? (
            <div className={cn("grid gap-3 sm:gap-5", viewMode === "grid" ? "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1")}>
              {[...Array(8)].map((_, i) => (
                <Card key={i} className="overflow-hidden">
                  <Skeleton className="aspect-square" />
                  <CardContent className="p-4 space-y-2"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-1/2" /></CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-10">
              <div className="w-24 h-24 mx-auto mb-6 rounded-full bg-muted flex items-center justify-center">
                <Package className="h-12 w-12 text-muted-foreground" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Aucun produit trouvé</h3>
              <p className="text-muted-foreground mb-6">Essayez de modifier vos critères de recherche</p>
              <Button onClick={resetFilters}>Réinitialiser les filtres</Button>
            </motion.div>
          ) : (
            <motion.div variants={container} initial="hidden" animate="show"
              className={cn("grid gap-3 sm:gap-5", viewMode === "grid" ? "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1")}>
              <AnimatePresence mode="popLayout">
                {paginatedProducts.map((product) => (
                  <MarketplaceProductCard
                    key={product.id}
                    product={product}
                    viewMode={viewMode}
                    isFavorite={isFavorite(product.id)}
                    toggleFavorite={toggleFavorite}
                    addToCart={addToCart}
                    rating={productRatings.get(product.id) || 0}
                    isVerified={verifiedSellers.has(product.seller_id)}
                    promotion={promotions.get(`p:${product.id}`) ?? promotions.get(product.seller_id)}
                    distanceKm={dist.get(product.id)}
                  />
                ))}
              </AnimatePresence>
            </motion.div>
          )}

          <MarketplacePagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
          {filters.searchTerm ? <SemanticResults query={filters.searchTerm} excludeIds={filteredProducts.slice(0, 60).map((p) => p.id)} /> : <Recommendations />}
          {/* Promotional banners after the products, never in the way */}
          <div className="-mx-4 mt-6"><SiteBanners placement="marketplace_top" /></div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Marketplace;
