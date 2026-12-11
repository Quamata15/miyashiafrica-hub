// MIYASHI Immo: search for rentals, sales and short stays with filters, near me, alerts, and links to the rest of the platform.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMayOffer } from "@/hooks/useMayOffer";
import { toast } from "sonner";
import { Bell, Building2, Home, KeyRound, Loader2, LocateFixed, PlusCircle, Search, ShieldCheck, SlidersHorizontal, Sofa, Truck, Wrench } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { IfSpace } from "@/components/spaces/SpaceAccess";
import { errMsg } from "@/lib/ai";
import { AMENITIES, rrpc, TRANSACTIONS, TYPES, type ListingCard, type Transaction } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import ListingCardView from "@/components/realestate/ListingCardView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { T, useT } from "@/lib/i18n";

type Result = { total: number; items: ListingCard[]; cities: string[] };
const SORTS: [string, string][] = [["recent", "Les plus récentes"], ["price_asc", "Prix croissant"], ["price_desc", "Prix décroissant"], ["surface", "Plus grande surface"]];
const KEYS = ["transaction", "types", "city", "q", "min_price", "max_price", "min_bedrooms", "min_surface", "furnished", "amenities", "verified_only", "sort"] as const;

export default function RealEstate() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const mayOffer = useMayOffer();
  const [params, setParams] = useSearchParams();
  const [res, setRes] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);

  // filters live in the URL so a search can be shared or bookmarked
  const f = useMemo(() => {
    const o: Record<string, unknown> = {};
    for (const k of KEYS) { const v = params.get(k); if (v) o[k] = k === "types" || k === "amenities" ? v.split(",") : k === "verified_only" ? v === "1" : v; }
    if (!o.transaction) o.transaction = "rent";
    return o;
  }, [params]);
  const set = (k: string, v: string | string[] | boolean | null) => {
    const p = new URLSearchParams(params);
    const s = Array.isArray(v) ? v.join(",") : typeof v === "boolean" ? (v ? "1" : "") : v ?? "";
    if (s) p.set(k, s); else p.delete(k);
    setParams(p, { replace: true });
  };

  const run = useCallback(async (offset = 0) => {
    if (offset) setMore(true); else setLoading(true);
    try {
      const r = await rrpc<Result>("re_search", { p: { ...f, ...(near ? { lat: near.lat, lng: near.lng, radius_km: 8 } : {}), offset, limit: 24 } });
      setRes((prev) => (offset && prev ? { ...r, items: [...prev.items, ...r.items] } : r));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); setMore(false); }
  }, [f, near]);
  useEffect(() => { run(0); }, [run]);

  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setNear({ lat: p.coords.latitude, lng: p.coords.longitude }), () => toast.error("Position indisponible"), { timeout: 8000 });
  const saveAlert = async () => {
    if (!user) { toast.message("Connectez-vous pour créer une alerte"); return; }
    try {
      const name = [TRANSACTIONS.find((t) => t.value === f.transaction)?.short, (f.city as string) || null].filter(Boolean).join(" · ") || "Ma recherche";
      await rrpc("re_save_alert", { p_name: name, p_criteria: f });
      toast.success("Alerte créée : vous serez prévenu des nouvelles annonces");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const tx = f.transaction as Transaction, types = (f.types as string[]) ?? [], amen = (f.amenities as string[]) ?? [];

  return (
    <PageShell wide title={trUi("Immobilier")} description="Louer, acheter, séjourner : annonces vérifiées, visites et paiements dans l'app, jamais en espèces"
      actions={<div className="flex flex-wrap gap-2">
        <IfSpace feature="realestate" fallback={mayOffer("immobilier") ? <Button variant="outline" asChild><Link to="/immobilier/gestion"><Building2 className="mr-1 h-4 w-4" /><T>{"Proposer un bien"}</T></Link></Button> : null}>
          <Button asChild><Link to="/immobilier/publier"><PlusCircle className="mr-1 h-4 w-4" /><T>{"Publier une annonce"}</T></Link></Button>
        </IfSpace>
        <Button variant="outline" asChild><Link to="/immobilier/mon-espace"><KeyRound className="mr-1 h-4 w-4" /><T>{"Mon espace"}</T></Link></Button>
        <IfSpace feature="realestate"><Button variant="outline" asChild><Link to="/immobilier/gestion"><Building2 className="mr-1 h-4 w-4" /><T>{"Propriétaire / agence"}</T></Link></Button></IfSpace>
      </div>}>
      <SEOHead title={trUi("Immobilier : location, vente, terrains et séjours")} canonical="/immobilier"
        description="Appartements, maisons, villas, terrains, bureaux et chambres à louer ou à vendre au Togo, au Bénin et en Afrique de l'Ouest. Annonces vérifiées, caution et loyers payés dans l'app MIYASHI." />

      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label={trUi("Type de transaction")}>
        {TRANSACTIONS.map((t) => (
          <button key={t.value} role="tab" aria-selected={tx === t.value} onClick={() => set("transaction", t.value)}
            className={`rounded-full border px-4 py-2 text-sm font-medium ${tx === t.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}><T>{t.label}</T></button>
        ))}
      </div>

      <div className="rounded-2xl border bg-card p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input defaultValue={(f.q as string) ?? ""} placeholder={trUi("Quartier, repère, mot-clé…")} className="pl-9" aria-label={trUi("Recherche")}
              onKeyDown={(e) => { if (e.key === "Enter") set("q", (e.target as HTMLInputElement).value.trim() || null); }} onBlur={(e) => set("q", e.target.value.trim() || null)} />
          </div>
          <Input defaultValue={(f.city as string) ?? ""} placeholder={trUi("Ville")} className="w-36" list="re-cities" aria-label={trUi("Ville")} onBlur={(e) => set("city", e.target.value.trim() || null)} />
          <datalist id="re-cities">{res?.cities.map((c) => <option key={c} value={c} />)}</datalist>
          <Input type="number" inputMode="numeric" defaultValue={(f.max_price as string) ?? ""} placeholder={trUi("Budget max")} className="w-32" aria-label={trUi("Budget maximum")} onBlur={(e) => set("max_price", e.target.value || null)} />
          <Button variant={near ? "default" : "outline"} onClick={() => (near ? setNear(null) : locate())}><LocateFixed className="mr-1 h-4 w-4" /><T>{"Près de moi"}</T></Button>
          <Button variant="outline" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><SlidersHorizontal className="mr-1 h-4 w-4" /><T>{"Filtres"}</T></Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {TYPES.filter((t) => tx !== "short_stay" || !["land", "warehouse", "building"].includes(t.value)).map((t) => (
            <button key={t.value} onClick={() => set("types", types.includes(t.value) ? types.filter((x) => x !== t.value) : [...types, t.value])}
              className={`rounded-full border px-3 py-1 text-xs ${types.includes(t.value) ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}><T>{t.label}</T></button>
          ))}
        </div>
        {showFilters && (
          <div className="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><Label className="text-xs"><T>{"Prix minimum"}</T></Label><Input type="number" defaultValue={(f.min_price as string) ?? ""} onBlur={(e) => set("min_price", e.target.value || null)} /></div>
            <div><Label className="text-xs"><T>{"Chambres minimum"}</T></Label><Input type="number" min={0} defaultValue={(f.min_bedrooms as string) ?? ""} onBlur={(e) => set("min_bedrooms", e.target.value || null)} /></div>
            <div><Label className="text-xs"><T>{"Surface minimum (m²)"}</T></Label><Input type="number" min={0} defaultValue={(f.min_surface as string) ?? ""} onBlur={(e) => set("min_surface", e.target.value || null)} /></div>
            <div><Label className="text-xs"><T>{"Ameublement"}</T></Label>
              <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={(f.furnished as string) ?? ""} onChange={(e) => set("furnished", e.target.value || null)}>
                <option value="">{trUi("Indifférent")}</option><option value="unfurnished">{trUi("Non meublé")}</option><option value="semi">{trUi("Semi-meublé")}</option><option value="furnished">{trUi("Meublé")}</option>
              </select></div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Label className="text-xs"><T>{"Équipements"}</T></Label>
              <div className="mt-1 flex flex-wrap gap-1">
                {AMENITIES.map((a) => <button key={a.value} onClick={() => set("amenities", amen.includes(a.value) ? amen.filter((x) => x !== a.value) : [...amen, a.value])}
                  className={`rounded-full border px-2 py-0.5 text-xs ${amen.includes(a.value) ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}><T>{a.label}</T></button>)}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.verified_only} onChange={(e) => set("verified_only", e.target.checked)} /><T>{"Documents vérifiés par MIYASHI"}</T></label>
            <Button variant="ghost" size="sm" onClick={() => setParams(new URLSearchParams({ transaction: tx }), { replace: true })}><T>{"Effacer les filtres"}</T></Button>
          </div>
        )}
      </div>

      <div className="my-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{loading ? trUi("Recherche…") : `${res?.total ?? 0} ${trUi((res?.total ?? 0) > 1 ? "annonces" : "annonce")}${near ? trUi(" à moins de 8 km") : ""}`}</p>
        <div className="flex gap-2">
          <select aria-label={trUi("Trier")} className="h-9 rounded-md border bg-background px-2 text-sm" value={(f.sort as string) ?? "recent"} onChange={(e) => set("sort", e.target.value === "recent" ? null : e.target.value)}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{trUi(l)}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={saveAlert}><Bell className="mr-1 h-4 w-4" /><T>{"Créer une alerte"}</T></Button>
        </div>
      </div>

      {loading ? <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> :
        res && res.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            <Home className="mx-auto mb-2 h-8 w-8" /><T>{"Aucune annonce pour ces critères. Créez une alerte : vous serez prévenu dès qu'un bien correspond."}</T></div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{res?.items.map((l) => <ListingCardView key={l.id} l={l} />)}</div>
        )}
      {res && res.items.length < res.total && <div className="mt-4 flex justify-center"><Button variant="outline" disabled={more} onClick={() => run(res.items.length)}>{more && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Voir plus"}</T></Button></div>}

      <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={trUi("Tout pour votre logement")}>
        {[
          { to: "/expedier", icon: Truck, title: "Déménager", text: "Camionnette ou tricycle au km, payé dans l'app" },
          { to: "/services?q=ménage", icon: Wrench, title: "Artisans et ménage", text: "Peintre, plombier, électricien, nettoyage" },
          { to: "/marketplace?q=meuble", icon: Sofa, title: "Meubler", text: "Lits, salons, électroménager livrés chez vous" },
          { to: "/savings", icon: ShieldCheck, title: "Épargner la caution", text: "Mettez de côté pour l'avance et la caution" },
        ].map((c) => (
          <Link key={c.to} to={c.to} className="flex gap-3 rounded-2xl border bg-card p-3 hover:bg-muted">
            <c.icon className="h-6 w-6 shrink-0 text-primary" /><span><span className="block font-semibold"><T>{c.title}</T></span><span className="text-xs text-muted-foreground"><T>{c.text}</T></span></span>
          </Link>
        ))}
      </section>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Sécurité : ne versez jamais d'argent en espèces ou par téléphone avant une visite. Sur MIYASHI, l'avance, la caution et le loyer sont payés dans l'app et bloqués jusqu'à la remise des clés. Signalez toute demande de paiement hors de l'app."}</T></p>
    </PageShell>
  );
}
