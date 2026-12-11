// MIYASHI Restauration: directory of restaurants, maquis, fast-foods and cantines, with today's dishes nearby,
// filters that match how people eat in the sub-region (open now, budget, halal, delivery, booking, catering) and the way in for restaurant owners.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMayOffer } from "@/hooks/useMayOffer";
import { supabase } from "@/integrations/supabase/client";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ChefHat, ClipboardList, KeyRound, Loader2, LocateFixed, PartyPopper, Search, SlidersHorizontal, Soup, Store, UtensilsCrossed } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { CUISINES, frpc, KINDS, MODES, SPECIAL_KIND, type PlaceCard, type SpecialFeed } from "@/lib/food";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import PlaceCardView from "@/components/food/PlaceCardView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { T, useT } from "@/lib/i18n";

const KEYS = ["q", "city", "kind", "cuisine", "mode", "max_price", "open_now", "halal", "reservations", "catering", "sort"] as const;
const BOOL = new Set(["open_now", "halal", "reservations", "catering"]);

export default function Restaurants() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const sp = useSpaces();
  const canCook = sp.loading || sp.can("cook");
  const mayOffer = useMayOffer();
  // Restaurant team members (waiter, cashier, cook) keep their way to the restaurant they work for.
  const [onTeam, setOnTeam] = useState(false);
  useEffect(() => {
    if (!user || canCook) return;
    supabase.from("food_staff").select("id", { count: "exact", head: true }).eq("user_id", user.id).then(({ count }) => setOnTeam((count ?? 0) > 0));
  }, [user, canCook]);
  const showManage = canCook || onTeam || mayOffer("restaurateur");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<PlaceCard[] | null>(null);
  const [feed, setFeed] = useState<SpecialFeed[]>([]);
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [filters, setFilters] = useState(false);
  const [code, setCode] = useState("");

  const f = useMemo(() => {
    const o: Record<string, unknown> = {};
    for (const k of KEYS) { const v = params.get(k); if (v) o[k] = BOOL.has(k) ? v === "1" : v; }
    return o;
  }, [params]);
  const set = (k: string, v: string | boolean | null) => {
    const p = new URLSearchParams(params);
    const s = typeof v === "boolean" ? (v ? "1" : "") : v ?? "";
    if (s) p.set(k, s); else p.delete(k);
    setParams(p, { replace: true });
  };

  const run = useCallback(async () => {
    setItems(null);
    const geo = near ? { lat: near.lat, lng: near.lng, radius_km: 10 } : {};
    try {
      const [r, s] = await Promise.all([
        frpc<PlaceCard[]>("food_search", { p: { ...f, ...geo, limit: 60 } }),
        frpc<SpecialFeed[]>("food_specials_today", { p: { city: f.city ?? null, ...geo } }),
      ]);
      setItems(r ?? []); setFeed(s ?? []);
    } catch (e) { toast.error(errMsg(e)); setItems([]); }
  }, [f, near]);
  useEffect(() => { run(); }, [run]);

  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setNear({ lat: p.coords.latitude, lng: p.coords.longitude }),
    () => toast.error(trUi("Position indisponible")), { timeout: 8000 });
  const join = async () => {
    if (!user) { navigate("/auth?next=/restaurants"); return; }
    try { const r = await frpc<{ name: string }>("food_join", { p_code: code }); toast.success(`${trUi("Vous avez rejoint l'équipe de")} ${r.name}`); navigate("/restaurants/gestion"); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <PageShell wide title={trUi("Restaurants et maquis")} description="Plats du jour, cartes avec les prix, commande à table, à emporter ou livrée : tout se paie dans l'app, jamais en espèces"
      actions={<div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild><Link to="/restaurants/commandes"><ClipboardList className="mr-1 h-4 w-4" /><T>{"Mes commandes"}</T></Link></Button>
        {showManage && <Button asChild variant={canCook ? "default" : "outline"}><Link to="/restaurants/gestion"><ChefHat className="mr-1 h-4 w-4" /><T>{canCook ? "Mon restaurant" : onTeam ? "Mon équipe" : "Restaurateur ou équipe"}</T></Link></Button>}
      </div>}>
      <SEOHead title={trUi("Restaurants, maquis et plats du jour près de vous")} canonical="/restaurants"
        description="Trouvez un restaurant, un maquis, un fast-food ou une cantine au Togo, au Bénin et en Afrique de l'Ouest : plats du jour, prix, commande à table, à emporter ou en livraison, payée dans l'app MIYASHI." />

      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={trUi("Type d'établissement")}>
        <button role="tab" aria-selected={!f.kind} onClick={() => set("kind", null)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${!f.kind ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}><T>{"Tout"}</T></button>
        {KINDS.map((k) => (
          <button key={k.value} role="tab" aria-selected={f.kind === k.value} onClick={() => set("kind", f.kind === k.value ? null : k.value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${f.kind === k.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>{k.emoji} <T>{k.label}</T></button>
        ))}
      </div>

      <div className="rounded-2xl border bg-card p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input defaultValue={(f.q as string) ?? ""} placeholder={trUi("Un plat, un restaurant, un quartier…")} className="pl-9" aria-label={trUi("Recherche")}
              onKeyDown={(e) => { if (e.key === "Enter") set("q", (e.target as HTMLInputElement).value.trim() || null); }} onBlur={(e) => set("q", e.target.value.trim() || null)} />
          </div>
          <Input defaultValue={(f.city as string) ?? ""} placeholder={trUi("Ville")} className="w-32" aria-label={trUi("Ville")} onBlur={(e) => set("city", e.target.value.trim() || null)} />
          <Input type="number" inputMode="numeric" defaultValue={(f.max_price as string) ?? ""} placeholder={trUi("Budget par plat")} className="w-36" aria-label={trUi("Budget par plat")}
            onBlur={(e) => set("max_price", e.target.value || null)} />
          <Button variant={near ? "default" : "outline"} onClick={() => (near ? setNear(null) : locate())}><LocateFixed className="mr-1 h-4 w-4" /><T>{"Près de moi"}</T></Button>
          <Button variant="outline" onClick={() => setFilters((s) => !s)} aria-expanded={filters}><SlidersHorizontal className="mr-1 h-4 w-4" /><T>{"Filtres"}</T></Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Chip on={!!f.open_now} onClick={() => set("open_now", !f.open_now)}><T>{"Ouvert maintenant"}</T></Chip>
          {MODES.map((m) => <Chip key={m.value} on={f.mode === m.value} onClick={() => set("mode", f.mode === m.value ? null : m.value)}>{m.emoji} <T>{m.short}</T></Chip>)}
          <Chip on={!!f.halal} onClick={() => set("halal", !f.halal)}><T>{"Halal"}</T></Chip>
          <Chip on={!!f.reservations} onClick={() => set("reservations", !f.reservations)}><T>{"Réservation"}</T></Chip>
          <Chip on={!!f.catering} onClick={() => set("catering", !f.catering)}><T>{"Traiteur"}</T></Chip>
        </div>
        {filters && (
          <div className="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-3">
            <div className="sm:col-span-2"><Label className="text-xs"><T>{"Cuisine"}</T></Label>
              <div className="mt-1 flex flex-wrap gap-1">{CUISINES.map((c) => <Chip key={c} on={f.cuisine === c} onClick={() => set("cuisine", f.cuisine === c ? null : c)}>{c}</Chip>)}</div></div>
            <div><Label className="text-xs" htmlFor="food-sort"><T>{"Trier"}</T></Label>
              <select id="food-sort" className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm" value={(f.sort as string) ?? ""} onChange={(e) => set("sort", e.target.value || null)}>
                <option value="">{trUi("Les plus proches")}</option><option value="rating">{trUi("Les mieux notés")}</option><option value="price">{trUi("Les moins chers")}</option>
              </select>
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setParams(new URLSearchParams(), { replace: true })}><T>{"Effacer les filtres"}</T></Button></div>
          </div>
        )}
      </div>

      {feed.length > 0 && (
        <section className="mt-5" aria-label={trUi("Plats du jour")}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-bold"><Soup className="h-5 w-5 text-primary" /><T>{near ? "Plats du jour près de vous" : "Plats du jour"}</T></h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {feed.map((s) => (
              <Link key={s.id} to={`/restaurant/${s.place.slug}?plat=${s.id}`} className="w-56 shrink-0 overflow-hidden rounded-2xl border bg-card hover:shadow-md">
                <div className="relative h-28 bg-muted">
                  {s.photo_url ? <img src={s.photo_url} alt={s.name} loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-3xl" aria-hidden>🍲</div>}
                  <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${SPECIAL_KIND[s.kind].tone}`}><T>{SPECIAL_KIND[s.kind].label}</T></span>
                  {s.left != null && <span className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] text-white">{s.left} <T>{s.left > 1 ? "portions" : "portion"}</T></span>}
                </div>
                <div className="p-2 text-sm">
                  <p className="line-clamp-1 font-semibold">{s.name}</p>
                  <p className="text-sm font-bold text-primary">{fcfa(s.price)} {s.old_price && <span className="text-xs font-normal text-muted-foreground line-through">{fcfa(s.old_price)}</span>}</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">{s.place.name}{s.distance_km != null ? ` · ${s.distance_km} km` : ` · ${s.place.city}`}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="my-3 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{items ? `${items.length} ${trUi(items.length > 1 ? "établissements" : "établissement")}${near ? trUi(" à moins de 10 km") : ""}` : trUi("Recherche…")}</p>
      </div>
      {!items ? <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> :
        items.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            <UtensilsCrossed className="mx-auto mb-2 h-8 w-8" /><T>{"Aucun établissement pour ces critères. Élargissez la recherche ou invitez votre maquis préféré à rejoindre MIYASHI."}</T></div>
        ) : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map((p) => <PlaceCardView key={p.id} p={p} />)}</div>}

      <section className="mt-8 grid gap-3 md:grid-cols-3" aria-label={trUi("Restaurateurs")}>
        {(canCook || mayOffer("restaurateur")) && <div className="rounded-2xl border bg-card p-4 md:col-span-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Store className="h-5 w-5 text-primary" /><T>{"Vous tenez un restaurant, un maquis ou une cantine ?"}</T></h2>
          <ul className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
            {["Carte en ligne avec photos et prix, plats du jour publiés en un geste", "Commandes à table par QR code, à emporter avec code de retrait, livraison par les livreurs MIYASHI",
              "Payé dans l'app : plus de monnaie à rendre, plus d'impayés", "Écran cuisine, équipe (caisse, cuisine, serveurs), statistiques des ventes",
              "Réservations avec acompte, traiteur pour mariages et baptêmes, carnets de repas pour cantines", "Carte de fidélité, abonnés prévenus de votre plat du jour"].map((x) =>
              <li key={x} className="flex gap-2"><span className="text-primary">✓</span><T>{x}</T></li>)}
          </ul>
          {(canCook || mayOffer("restaurateur")) && <Button className="mt-3" asChild><Link to="/restaurants/gestion"><ChefHat className="mr-1 h-4 w-4" /><T>{canCook ? "Ouvrir mon restaurant sur MIYASHI" : "Activer l'espace Restaurateur"}</T></Link></Button>}
        </div>}
        <div className="rounded-2xl border bg-card p-4">
          <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 text-primary" /><T>{"Rejoindre une équipe"}</T></h2>
          <p className="mt-1 text-xs text-muted-foreground"><T>{"Serveur, caissier ou cuisinier : entrez le code donné par le propriétaire."}</T></p>
          <div className="mt-2 flex gap-2">
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="AB12CD34" aria-label={trUi("Code d'invitation")} />
            <Button onClick={join} disabled={code.length < 6}><T>{"Valider"}</T></Button>
          </div>
          <Link to="/restaurants?catering=1" className="mt-4 flex items-center gap-2 text-sm text-primary hover:underline"><PartyPopper className="h-4 w-4" /><T>{"Trouver un traiteur pour un événement"}</T></Link>
        </div>
      </section>
      <p className="mt-4 text-xs text-muted-foreground"><T>{"Sur MIYASHI, un repas se paie toujours dans l'app : à la commande, ou à la fin pour une commande à table. L'argent est gardé par MIYASHI et versé au restaurant quand vous recevez votre repas. Commande refusée ou sans réponse sous 15 minutes : remboursement automatique."}</T></p>
    </PageShell>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick}
    className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}>{children}</button>;
}
