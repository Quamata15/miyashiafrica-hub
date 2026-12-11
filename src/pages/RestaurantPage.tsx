// Restaurant page: today's dishes, the menu with prices and options, the cart and checkout (at the table from a QR code,
// take-away with a pick-up code, or delivered by a MIYASHI courier), bookings with deposit, catering quotes, meal passes, reviews.
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { BadgeCheck, Bell, BellOff, CalendarDays, ChefHat, Clock, Flag, Flame, Loader2, MapPin, Minus, Navigation, PartyPopper, Plus, Search, ShoppingBag, Star, Ticket, Trash2, Wifi } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { toLocalInput } from "@/lib/mobility";
import { cartCount, cartTotal, DAY_NAMES, EVENT_TYPES, frpc, hoursText, kindOf, lineKey, loadCart, MODES, priceLevel, saveCart, SPECIAL_KIND, tagLabel, toOrderItems,
  type CartLine, type Mode, type PlaceDetail } from "@/lib/food";
import type { LatLng } from "@/lib/route";
import PageShell from "@/components/layout/PageShell";
import SEOHead from "@/components/SEOHead";
import PlacePicker from "@/components/map/PlacePicker";
import ItemDialog, { type Pickable } from "@/components/food/ItemDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { T, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { fontClass, sectionOrder, themeVars } from "@/lib/pageThemes";
import { AnnouncementBand, PageHero } from "@/components/studio/PageHero";
import { useSync } from "@/lib/sync";

const SECTIONS = ["specials", "signature", "menu", "passes", "story", "reviews", "infos"] as const;

type Quote = { subtotal: number; delivery_fee: number; prep_minutes: number; min_order: number; out_of_range: boolean; radius_km: number;
  delivery: { distance_km: number; minutes: number } | null };

export default function RestaurantPage() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const { t: trUi } = useT();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [p, setP] = useState<PlaceDetail | null | undefined>(undefined);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pick, setPick] = useState<Pickable | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [dialog, setDialog] = useState<null | "reserve" | "catering" | "report">(null);
  const table = params.get("table");

  const load = useCallback(() => {
    frpc<PlaceDetail | null>("food_place_public", { p_slug: slug }).then((r) => { setP(r); if (r) setCart(loadCart(r.id)); }).catch((e) => { toast.error(errMsg(e)); setP(null); });
  }, [slug]);
  useSync(() => load(), { scope: "any" });
  useEffect(load, [load]);
  useEffect(() => { if (p) saveCart(p.id, cart); }, [p, cart]);
  // link from the "plats du jour" feed opens the dish directly
  useEffect(() => {
    const id = params.get("plat");
    const s = id ? p?.specials.find((x) => x.id === id) : null;
    if (s) setPick({ ...s, special: true });
  }, [p, params]);

  const items = useMemo(() => {
    if (!p) return [];
    const k = q.trim().toLowerCase();
    return p.items.filter((i) => (!cat || i.category_id === cat) && (!k || i.name.toLowerCase().includes(k) || (i.description ?? "").toLowerCase().includes(k)));
  }, [p, q, cat]);

  if (p === undefined) return <PageShell title={trUi("Restaurant")}><div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (p === null) return <PageShell title={trUi("Restaurant introuvable")}><p className="text-sm text-muted-foreground"><T>{"Ce restaurant n'existe pas ou n'est plus en ligne."}</T> <Link className="text-primary underline" to="/restaurants"><T>{"Voir les restaurants"}</T></Link></p></PageShell>;

  const k = kindOf(p.kind);
  const add = (src: Pickable, picked: { group: string; label: string }[], qty: number, note: string, unit: number) => {
    const key = lineKey(src.id, picked, note);
    setCart((cur) => {
      const hit = cur.find((l) => l.key === key);
      if (hit) return cur.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + qty) } : l));
      return [...cur, { key, ...(src.special ? { special_id: src.id } : { item_id: src.id }), name: src.name, unit, qty, options: picked, note: note || undefined }];
    });
    toast.success(`${src.name} ${trUi("ajouté au panier")}`);
  };
  const quickAdd = (src: Pickable) => (src.options.length ? setPick(src) : add(src, [], 1, "", src.price));
  const follow = async () => {
    if (!user) { navigate(`/auth?next=/restaurant/${p.slug}`); return; }
    try { const on = await frpc<boolean>("food_follow", { p_place: p.id }); toast.success(on ? trUi("Vous serez prévenu de ses plats du jour") : trUi("Vous ne suivez plus ce restaurant")); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const buyPass = async (id: string, price: number) => {
    if (!user) { navigate(`/auth?next=/restaurant/${p.slug}`); return; }
    if (!window.confirm(`${trUi("Payer")} ${fcfa(price)} ${trUi("depuis votre portefeuille ? L'argent est gardé par MIYASHI et versé au restaurant repas après repas ; les repas non pris à la fin sont remboursés.")}`)) return;
    try { await frpc("food_buy_pass", { p_pass: id }); toast.success(trUi("Carnet acheté : utilisez-le au moment de commander")); load(); } catch (e) { payError(e, navigate, trUi); }
  };
  const closedMsg = p.closed_until ? `${trUi("Fermé jusqu'au")} ${new Date(p.closed_until).toLocaleDateString()}${p.closed_note ? ` · ${p.closed_note}` : ""}` : p.paused ? trUi("Ne prend pas de commande pour le moment") : !p.is_open ? trUi("Fermé en ce moment") : null;
  const count = cartCount(cart);
  const cfg = p.page ?? null;
  const layout = cfg?.layout ?? "liste";
  const order = sectionOrder(cfg, SECTIONS);
  const signature = (cfg?.featured ?? []).map((id) => p.items.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => !!i);
  const blocks: Record<string, ReactNode> = {
    specials: (<>
          {p.specials.length > 0 && (
            <section aria-label={trUi("Aujourd'hui")}>
              <h2 className="mb-2 font-display text-lg font-bold">🍲 <T>{"Aujourd'hui"}</T></h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {p.specials.map((s) => {
                  const out = s.left === 0;
                  return (
                    <button key={s.id} disabled={out} onClick={() => quickAdd({ ...s, special: true })}
                      className="flex gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-2 text-left transition hover:shadow-md disabled:opacity-60 dark:bg-amber-950/20">
                      {s.photo_url ? <img src={s.photo_url} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" /> : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-3xl" aria-hidden>🍲</span>}
                      <span className="min-w-0 flex-1 text-sm">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${SPECIAL_KIND[s.kind].tone}`}><T>{SPECIAL_KIND[s.kind].label}</T></span>
                        <span className="mt-1 block font-semibold">{s.name}</span>
                        {s.description && <span className="line-clamp-1 block text-xs text-muted-foreground">{s.description}</span>}
                        <span className="mt-1 flex items-center gap-2"><b className="text-primary">{fcfa(s.price)}</b>{s.old_price && <span className="text-xs text-muted-foreground line-through">{fcfa(s.old_price)}</span>}
                          {s.left != null && <span className="text-xs text-muted-foreground">{out ? trUi("Épuisé") : `${s.left} ${trUi("restant(s)")}`}</span>}
                          {s.available_from && <span className="text-xs text-muted-foreground">{s.available_from.slice(0, 5)}–{s.available_to?.slice(0, 5)}</span>}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
    </>),
    signature: signature.length > 0 && (
      <section aria-label={trUi("Nos plats signature")}>
        <h2 className="mb-2 font-display text-lg font-bold">✨ <T>{"Nos plats signature"}</T></h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {signature.map((i) => (
            <button key={i.id} disabled={!i.on_now || i.left_today === 0} onClick={() => quickAdd(i)}
              className="group overflow-hidden rounded-2xl border-2 border-primary/40 bg-card text-left transition hover:border-primary hover:shadow-lg disabled:opacity-60">
              {i.photo_url ? <img src={i.photo_url} alt="" loading="lazy" className="h-32 w-full object-cover transition group-hover:scale-[1.03]" /> : <span className="flex h-32 items-center justify-center bg-primary/10 text-4xl" aria-hidden>🍽️</span>}
              <span className="block p-2 text-sm"><span className="block truncate font-semibold">{i.name}</span><b className="text-primary">{fcfa(i.price)}</b></span>
            </button>
          ))}
        </div>
      </section>
    ),
    menu: (
          <section aria-label={trUi("La carte")}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">📋 <T>{"La carte"}</T></h2>
              <div className="relative w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={trUi("Chercher un plat")} className="pl-9" aria-label={trUi("Chercher un plat")} /></div>
            </div>
            {p.categories.length > 0 && <div className="sticky top-16 z-10 -mx-1 mb-3 flex gap-1 overflow-x-auto bg-background/90 px-1 py-2 backdrop-blur">
              <button onClick={() => setCat(null)} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${!cat ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}><T>{"Tout"}</T></button>
              {p.categories.map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${cat === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>{c.name}</button>)}
            </div>}
            {[...p.categories, { id: null as string | null, name: p.categories.length ? trUi("Autres") : "" }].map((c) => {
              const list = items.filter((i) => i.category_id === c.id || (c.id === null && !p.categories.some((x) => x.id === i.category_id)));
              if (!list.length) return null;
              return (
                <div key={c.id ?? "other"} className="mb-4">
                  {c.name && <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{c.name}</h3>}
                  <div className={layout === "compact" ? "divide-y rounded-2xl border bg-card" : layout === "photos" ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-2 sm:grid-cols-2"}>
                    {list.map((i) => {
                      const out = !i.on_now || i.left_today === 0;
                      return (
                        <button key={i.id} disabled={out} onClick={() => quickAdd(i)} className={cn("text-left transition disabled:opacity-60",
                          layout === "compact" ? "flex w-full gap-3 px-3 py-2 hover:bg-muted/50" : layout === "photos" ? "flex flex-col overflow-hidden rounded-2xl border bg-card hover:shadow-md" : "flex gap-3 rounded-2xl border bg-card p-2 hover:shadow-md")}>
                          {layout === "photos" && (i.photo_url ? <img src={i.photo_url} alt="" loading="lazy" className="h-40 w-full object-cover" /> : <span className="flex h-24 items-center justify-center bg-muted text-3xl" aria-hidden>🍽️</span>)}
                          <span className={cn("min-w-0 flex-1 text-sm", layout === "photos" && "p-3")}>
                            <span className="block font-semibold">{i.name}{i.spicy > 0 && <Flame className="ml-1 inline h-3.5 w-3.5 text-rose-600" aria-label={trUi("Pimenté")} />}</span>
                            {i.description && <span className={cn("block text-xs text-muted-foreground", layout === "compact" ? "line-clamp-1" : "line-clamp-2")}>{i.description}</span>}
                            <span className="mt-1 flex flex-wrap items-center gap-1"><b>{fcfa(i.price)}</b>
                              {i.options.length > 0 && <span className="text-[11px] text-muted-foreground"><T>{"options"}</T></span>}
                              {i.tags.slice(0, 2).map((t) => <span key={t} className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]"><T>{tagLabel(t)}</T></span>)}
                              {out ? <span className="text-[11px] text-rose-600">{i.left_today === 0 ? trUi("Épuisé aujourd'hui") : i.available_from ? `${trUi("Servi")} ${i.available_from.slice(0, 5)}–${i.available_to?.slice(0, 5)}` : trUi("Pas aujourd'hui")}</span>
                                : i.left_today != null && i.left_today <= 5 && <span className="text-[11px] text-amber-700">{trUi("Plus que")} {i.left_today}</span>}</span>
                          </span>
                          {layout === "liste" && i.photo_url && <img src={i.photo_url} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {items.length === 0 && <p className="text-sm text-muted-foreground"><T>{"Aucun plat ne correspond."}</T></p>}
          </section>
    ),
    passes: (<>
          {p.passes.length > 0 && (
            <section aria-label={trUi("Carnets de repas")}>
              <h2 className="mb-2 font-display text-lg font-bold">🎫 <T>{"Carnets de repas"}</T></h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {p.passes.map((x) => (
                  <div key={x.id} className="rounded-2xl border bg-card p-3 text-sm">
                    <p className="font-semibold">{x.name}</p>
                    <p className="text-xs text-muted-foreground">{x.meals} {trUi("repas")} · {trUi("valable")} {x.valid_days} {trUi("jours")} · {fcfa(x.meal_value)} {trUi("le repas")}</p>
                    {x.description && <p className="mt-1 text-xs">{x.description}</p>}
                    <Button size="sm" className="mt-2" onClick={() => buyPass(x.id, x.price)}><Ticket className="mr-1 h-4 w-4" />{fcfa(x.price)}</Button>
                  </div>
                ))}
              </div>
            </section>
          )}
    </>),
    story: cfg?.story && (
      <section aria-label={trUi("Notre histoire")} className="rounded-2xl border bg-card p-4">
        <h2 className="mb-2 font-display text-lg font-bold">📖 <T>{"Notre histoire"}</T></h2>
        <p className="whitespace-pre-line text-sm leading-relaxed">{cfg.story}</p>
      </section>
    ),
    reviews: (
          <section aria-label={trUi("Avis")}>
            <h2 className="mb-2 font-display text-lg font-bold">⭐ <T>{"Avis des clients"}</T></h2>
            {p.reviews.length === 0 ? <p className="text-sm text-muted-foreground"><T>{"Pas encore d'avis. Seuls les clients qui ont commandé peuvent noter."}</T></p> :
              <div className="space-y-2">{p.reviews.map((r, i) => (
                <div key={i} className="rounded-2xl border bg-card p-3 text-sm">
                  <p className="flex items-center gap-2"><span className="flex">{Array.from({ length: 5 }).map((_, j) => <Star key={j} className={`h-3.5 w-3.5 ${j < r.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />)}</span>
                    <b>{r.name ?? trUi("Client")}</b><span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</span></p>
                  {(r.taste || r.speed) && <p className="text-xs text-muted-foreground">{r.taste ? `${trUi("Goût")} ${r.taste}/5` : ""}{r.taste && r.speed ? " · " : ""}{r.speed ? `${trUi("Rapidité")} ${r.speed}/5` : ""}</p>}
                  {r.comment && <p className="mt-1">{r.comment}</p>}
                  {r.reply && <p className="mt-1 rounded-lg bg-muted p-2 text-xs"><b>{p.name}</b> : {r.reply}</p>}
                </div>))}</div>}
          </section>
    ),
    infos: (
          <section className="grid gap-4 md:grid-cols-2" aria-label={trUi("Infos pratiques")}>
            <div className="rounded-2xl border bg-card p-3 text-sm">
              <h2 className="mb-2 font-semibold"><T>{"Adresse et horaires"}</T></h2>
              <p className="flex gap-1"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{p.address}, {[p.district, p.city].filter(Boolean).join(", ")}</p>
              {p.landmark && <p className="ml-5 text-xs text-muted-foreground">{trUi("Repère")} : {p.landmark}</p>}
              {p.lat != null && <a className="ml-5 inline-flex items-center gap-1 text-xs text-primary hover:underline" target="_blank" rel="noopener noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`}><Navigation className="h-3 w-3" /><T>{"Itinéraire"}</T></a>}
              <table className="mt-2 w-full text-xs"><tbody>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => <tr key={d} className={new Date(p.today).getDay() === d ? "font-semibold" : ""}><td className="py-0.5 pr-2">{trUi(DAY_NAMES[d])}</td><td>{trUi(hoursText(p.opening_hours, d))}</td></tr>)}
              </tbody></table>
              <p className="mt-1 text-[11px] text-muted-foreground">{trUi("Heure locale")} : {p.local_time}</p>
            </div>
            <div className="space-y-3">
              {p.description && <div className="rounded-2xl border bg-card p-3 text-sm whitespace-pre-line">{p.description}</div>}
              {p.week_plan.length > 0 && <div className="rounded-2xl border bg-card p-3 text-sm">
                <h2 className="mb-1 font-semibold"><T>{"Programme de la semaine"}</T></h2>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => { const l = p.week_plan.filter((w) => w.weekday === d); return l.length ? <p key={d} className="text-xs"><b>{trUi(DAY_NAMES[d])}</b> : {l.map((w) => `${w.name} (${fcfa(w.price)})`).join(", ")}</p> : null; })}
              </div>}
              <div className="flex flex-wrap gap-2">
                {p.takes_reservations && <Button variant="outline" onClick={() => (user ? setDialog("reserve") : navigate(`/auth?next=/restaurant/${p.slug}`))}><CalendarDays className="mr-1 h-4 w-4" /><T>{"Réserver une table"}</T></Button>}
                {p.does_catering && <Button variant="outline" onClick={() => (user ? setDialog("catering") : navigate(`/auth?next=/restaurant/${p.slug}`))}><PartyPopper className="mr-1 h-4 w-4" /><T>{"Devis traiteur"}</T></Button>}
                {user && !p.me?.can_manage && <Button variant="ghost" size="sm" onClick={() => setDialog("report")}><Flag className="mr-1 h-4 w-4" /><T>{"Signaler"}</T></Button>}
              </div>
            </div>
          </section>
    ),
  };

  return (
    <PageShell wide photo={null} hideTitle title={p.name} description={`${k.emoji} ${trUi(k.label)}${p.cuisines.length ? ` · ${p.cuisines.join(", ")}` : ""}`}
      actions={<div className="flex flex-wrap gap-2">
        {p.me?.can_manage && <Button variant="outline" asChild><Link to="/restaurants/gestion"><ChefHat className="mr-1 h-4 w-4" /><T>{"Gérer"}</T></Link></Button>}
        <Button variant="outline" onClick={follow}>{p.me?.following ? <BellOff className="mr-1 h-4 w-4" /> : <Bell className="mr-1 h-4 w-4" />}<T>{p.me?.following ? "Ne plus suivre" : "Suivre"}</T></Button>
      </div>}>
      <SEOHead title={`${p.name} · ${p.city} : carte, prix et plat du jour`} canonical={`/restaurant/${p.slug}`} image={p.cover_url ?? undefined}
        description={`${trUi(k.label)} à ${[p.district, p.city].filter(Boolean).join(", ")}. ${p.description ?? ""} Carte avec les prix, plat du jour, commande payée dans l'app MIYASHI.`.slice(0, 300)} />

      <div style={themeVars(cfg)} className={fontClass(cfg)}>
      <div className="mb-3 space-y-2">
        <PageHero cfg={cfg} title={p.name} logo={p.logo_url} cover={p.cover_url ?? p.photos[0] ?? null}
          subtitle={`${k.emoji} ${trUi(k.label)}${p.cuisines.length ? ` · ${p.cuisines.join(", ")}` : ""} · ${[p.district, p.city].filter(Boolean).join(", ")}`} />
        <AnnouncementBand text={cfg?.announcement} />
      </div>
      {p.photos.filter((x) => x !== p.cover_url).length > 0 && (
        <div className="mb-4 flex gap-2 overflow-x-auto rounded-2xl">
          {p.photos.filter((x, i, a) => x !== p.cover_url && a.indexOf(x) === i).slice(0, 8).map((src) =>
            <img key={src} src={src} alt="" loading="lazy" className="h-32 w-48 shrink-0 rounded-2xl object-cover" />)}
        </div>
      )}

      {table && <div className="mb-3 rounded-2xl border-2 border-primary bg-primary/10 p-3 text-sm font-medium">🍽️ {trUi("Vous êtes à la table")} <b>{table}</b>. {trUi("Commandez ici, la cuisine reçoit tout de suite. Payez maintenant ou à la fin, dans l'app.")}</div>}
      {closedMsg && <div className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{closedMsg}{p.accepts_preorder && !p.closed_until ? ` · ${trUi("vous pouvez précommander pour plus tard")}` : ""}</div>}
      {p.busy && <div className="mb-3 rounded-2xl border bg-muted p-3 text-sm"><T>{"Forte affluence : préparation un peu plus longue que d'habitude."}</T></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <div className="flex flex-wrap gap-2 text-xs">
            {p.reviews_count > 0 && <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{p.rating} ({p.reviews_count})</span>}
            <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-1"><Clock className="h-3.5 w-3.5" />{p.prep_minutes} min</span>
            <span className="rounded-full bg-muted px-2 py-1">{priceLevel(p.price_level)}</span>
            {MODES.filter((m) => p.modes.includes(m.value)).map((m) => <span key={m.value} className="rounded-full bg-muted px-2 py-1">{m.emoji} <T>{m.short}</T></span>)}
            {p.hygiene_verified && <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-emerald-800"><BadgeCheck className="h-3.5 w-3.5" /><T>{"Hygiène vérifiée par MIYASHI"}</T></span>}
            {p.halal && <span className="rounded-full bg-muted px-2 py-1"><T>{"Halal"}</T></span>}
            {p.wifi && <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-1"><Wifi className="h-3.5 w-3.5" />Wi-Fi</span>}
            {p.air_conditioned && <span className="rounded-full bg-muted px-2 py-1"><T>{"Climatisé"}</T></span>}
            {p.terrace && <span className="rounded-full bg-muted px-2 py-1"><T>{"Terrasse"}</T></span>}
            {p.parking && <span className="rounded-full bg-muted px-2 py-1"><T>{"Parking"}</T></span>}
            {p.min_order > 0 && <span className="rounded-full bg-muted px-2 py-1"><T>{"Minimum"}</T> {fcfa(p.min_order)}</span>}
          </div>

          {p.loyalty_every && p.loyalty_value > 0 && (
            <div className="rounded-2xl border bg-card p-3 text-sm">
              <p className="font-semibold">🎟️ <T>{"Carte de fidélité"}</T> : {p.loyalty_every} {trUi("repas")} = {fcfa(p.loyalty_value)} {trUi("offerts")}</p>
              {p.me?.loyalty && <div className="mt-2 flex flex-wrap gap-1" aria-label={trUi("Vos tampons")}>
                {Array.from({ length: p.loyalty_every }).map((_, i) => <span key={i} className={`h-6 w-6 rounded-full border-2 ${i < (p.me?.loyalty?.stamps ?? 0) ? "border-primary bg-primary" : "border-muted-foreground/30"}`} />)}
                {p.me.loyalty.rewards > 0 && <span className="ml-2 rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-semibold text-white">{p.me.loyalty.rewards} {trUi("récompense(s) à utiliser")}</span>}
              </div>}
            </div>
          )}

          {order.map((k) => <Fragment key={k}>{blocks[k]}</Fragment>)}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-3">
            <Checkout p={p} cart={cart} setCart={setCart} table={table} />
          </div>
        </aside>
      </div>
      </div>

      {count > 0 && (
        <div className="fixed inset-x-3 bottom-20 z-40 lg:hidden">
          <Button className="h-12 w-full rounded-2xl text-base shadow-lg" onClick={() => setCartOpen(true)}><ShoppingBag className="mr-2 h-5 w-5" />{count} · {fcfa(cartTotal(cart))} · <T>{"Commander"}</T></Button>
        </div>
      )}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto">
          <SheetHeader><SheetTitle><T>{"Votre commande"}</T></SheetTitle></SheetHeader>
          <div className="mt-3"><Checkout p={p} cart={cart} setCart={setCart} table={table} /></div>
        </SheetContent>
      </Sheet>

      <ItemDialog item={pick} onClose={() => setPick(null)} onAdd={(o, n, note, unit) => pick && add(pick, o, n, note, unit)} />
      {dialog === "reserve" && <ReserveDialog p={p} onClose={() => setDialog(null)} />}
      {dialog === "catering" && <CateringDialog p={p} onClose={() => setDialog(null)} />}
      {dialog === "report" && <ReportDialog placeId={p.id} onClose={() => setDialog(null)} />}
    </PageShell>
  );
}

/** Shows a top-up shortcut when the wallet is too low. */
function payError(e: unknown, navigate: (to: string) => void, trUi: (s: string) => string) {
  const m = errMsg(e);
  if (/solde insuffisant/i.test(m)) toast.error(m, { action: { label: trUi("Recharger"), onClick: () => navigate("/wallet") } });
  else toast.error(m);
}

function Checkout({ p, cart, setCart, table }: { p: PlaceDetail; cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void; table: string | null }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(table && p.modes.includes("sur_place") ? "sur_place" : p.modes[0]);
  const [tableLabel, setTable] = useState(table ?? "");
  const [later, setLater] = useState<string>("");
  const [address, setAddress] = useState("");
  const [point, setPoint] = useState<LatLng | null>(null);
  const [instructions, setInstructions] = useState("");
  const [note, setNote] = useState("");
  const [payLater, setPayLater] = useState(false);
  const [useReward, setUseReward] = useState(false);
  const [pass, setPass] = useState<string>("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const sub = cartTotal(cart);
  const items = useMemo(() => toOrderItems(cart), [cart]);
  const canOrderNow = p.is_open && !p.paused && !p.closed_until;

  // live quote: options and portions checked by the server, delivery priced at the courier tariff
  useEffect(() => {
    if (!cart.length || (mode === "livraison" && address.trim().length < 3)) { setQuote(null); return; }
    const t = setTimeout(async () => {
      setQuoting(true);
      try {
        setQuote(await frpc<Quote>("food_quote", { p: { place_id: p.id, mode, items, address, lat: point?.lat ?? null, lng: point?.lng ?? null,
          scheduled_for: later ? new Date(later).toISOString() : null } }));
      } catch (e) { setQuote(null); toast.error(errMsg(e)); } finally { setQuoting(false); }
    }, 500);
    return () => clearTimeout(t);
  }, [cart.length, items, mode, address, point, later, p.id]);

  const reward = useReward && p.me?.loyalty?.rewards ? Math.min(p.loyalty_value, sub) : 0;
  const deposit = mode === "sur_place" ? Math.min(p.me?.deposit_credit ?? 0, sub - reward) : 0;
  const passMeal = pass ? Math.min(p.me?.passes.find((x) => x.id === pass)?.meal_value ?? 0, sub - reward - deposit) : 0;
  const fee = mode === "livraison" ? quote?.delivery_fee ?? 0 : 0;
  const total = Math.max(0, sub - reward - deposit - passMeal) + fee;
  const blocked = !cart.length || (sub < p.min_order) || (mode === "livraison" && (!quote || quote.out_of_range)) || (!later && !canOrderNow);

  const order = async () => {
    if (!user) { navigate(`/auth?next=${encodeURIComponent(`/restaurant/${p.slug}${table ? `?table=${table}` : ""}`)}`); return; }
    setBusy(true);
    try {
      const r = await frpc<{ order_id: string; paid: number; due: number }>("food_place_order", { p: {
        place_id: p.id, mode, table: mode === "sur_place" ? tableLabel : null, scheduled_for: later ? new Date(later).toISOString() : null, items,
        address: mode === "livraison" ? address : null, lat: point?.lat ?? null, lng: point?.lng ?? null, instructions: instructions || null, note: note || null,
        pay_later: payLater, use_reward: useReward, pass_id: pass || null } });
      setCart(() => []);
      toast.success(r.due > 0 ? trUi("Commande envoyée. Réglez l'addition dans l'app à la fin du repas.") : trUi("Commande payée et envoyée au restaurant"));
      navigate(`/restaurants/commandes?commande=${r.order_id}`);
    } catch (e) { payError(e, navigate, trUi); } finally { setBusy(false); }
  };

  if (!cart.length) return (
    <div className="rounded-2xl border bg-card p-4 text-center text-sm text-muted-foreground"><ShoppingBag className="mx-auto mb-2 h-8 w-8" /><T>{"Votre panier est vide. Touchez un plat pour l'ajouter."}</T></div>
  );
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-3 text-sm">
      <ul className="space-y-2">
        {cart.map((l) => (
          <li key={l.key} className="flex items-start gap-2">
            <div className="min-w-0 flex-1"><p className="font-medium">{l.name}</p>
              {l.options.length > 0 && <p className="text-xs text-muted-foreground">{l.options.map((o) => o.label).join(", ")}</p>}
              {l.note && <p className="text-xs italic text-muted-foreground">« {l.note} »</p>}</div>
            <div className="flex items-center gap-1">
              <button className="rounded-full border p-1" aria-label={trUi("Moins")} onClick={() => setCart((c) => c.flatMap((x) => (x.key === l.key ? (x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []) : [x])))}>{l.qty > 1 ? <Minus className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}</button>
              <span className="w-5 text-center">{l.qty}</span>
              <button className="rounded-full border p-1" aria-label={trUi("Plus")} onClick={() => setCart((c) => c.map((x) => (x.key === l.key ? { ...x, qty: Math.min(50, x.qty + 1) } : x)))}><Plus className="h-3 w-3" /></button>
            </div>
            <span className="w-20 text-right">{fcfa(l.unit * l.qty)}</span>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label={trUi("Mode")}>
        {MODES.filter((m) => p.modes.includes(m.value)).map((m) => (
          <button key={m.value} role="radio" aria-checked={mode === m.value} onClick={() => { setMode(m.value); if (m.value !== "sur_place") setPayLater(false); }}
            className={`rounded-xl border px-2 py-2 text-xs ${mode === m.value ? "border-primary bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}>{m.emoji}<br /><T>{m.short}</T></button>
        ))}
      </div>

      {mode === "sur_place" && <div><Label htmlFor="food-table" className="text-xs"><T>{"Numéro de table"}</T></Label>
        <Input id="food-table" value={tableLabel} onChange={(e) => setTable(e.target.value)} maxLength={20} placeholder={trUi("ex. 7 ou Terrasse 2")} /></div>}
      {mode === "livraison" && <div className="space-y-2">
        <Label htmlFor="food-addr" className="text-xs"><T>{"Adresse de livraison"}</T></Label>
        <PlacePicker id="food-addr" value={address} onChange={setAddress} point={point} onPoint={setPoint} near={p.lat != null ? { lat: p.lat, lng: p.lng! } : null} placeholder={trUi("Quartier, rue, repère")} />
        <Input value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} placeholder={trUi("Indications pour le livreur (portail bleu…)")} aria-label={trUi("Indications pour le livreur")} />
        {quote?.out_of_range && <p className="text-xs text-rose-600">{trUi("Trop loin : ce restaurant livre jusqu'à")} {quote.radius_km} km.</p>}
      </div>}
      {p.accepts_preorder && <div><Label htmlFor="food-later" className="text-xs"><T>{canOrderNow ? "Pour plus tard (facultatif)" : "Précommande : pour quand ?"}</T></Label>
        <Input id="food-later" type="datetime-local" value={later} min={toLocalInput(new Date(Date.now() + 25 * 60000))} max={toLocalInput(new Date(Date.now() + 7 * 86400000))} onChange={(e) => setLater(e.target.value)} /></div>}
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={trUi("Note pour le restaurant")} aria-label={trUi("Note pour le restaurant")} />

      {(p.me?.loyalty?.rewards ?? 0) > 0 && p.loyalty_value > 0 && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={useReward} onChange={(e) => setUseReward(e.target.checked)} />🎟️ {trUi("Utiliser ma récompense fidélité")} (−{fcfa(p.loyalty_value)})</label>}
      {(p.me?.passes.length ?? 0) > 0 && <div><Label className="text-xs" htmlFor="food-pass"><T>{"Carnet de repas"}</T></Label>
        <select id="food-pass" className="h-9 w-full rounded-md border bg-background px-2 text-xs" value={pass} onChange={(e) => setPass(e.target.value)}>
          <option value="">{trUi("Ne pas utiliser")}</option>
          {p.me?.passes.map((x) => <option key={x.id} value={x.id}>{x.meals_left} {trUi("repas restants")} · −{fcfa(x.meal_value)}</option>)}
        </select></div>}
      {mode === "sur_place" && p.allow_pay_later && <label className="flex items-start gap-2 rounded-xl bg-muted p-2 text-xs"><input type="checkbox" className="mt-0.5" checked={payLater} onChange={(e) => setPayLater(e.target.checked)} />
        <span><b><T>{"Payer à la fin du repas"}</T></b><br /><T>{"Vous réglez l'addition dans l'app avant de partir. Jamais en espèces."}</T></span></label>}

      <dl className="space-y-1 border-t pt-2 text-xs">
        <Row k={trUi("Sous-total")} v={fcfa(sub)} />
        {reward > 0 && <Row k={trUi("Fidélité")} v={`−${fcfa(reward)}`} />}
        {deposit > 0 && <Row k={trUi("Acompte de réservation")} v={`−${fcfa(deposit)}`} />}
        {passMeal > 0 && <Row k={trUi("Carnet de repas")} v={`−${fcfa(passMeal)}`} />}
        {mode === "livraison" && <Row k={`${trUi("Livraison")}${quote?.delivery ? ` · ${quote.delivery.distance_km} km` : ""}`} v={quoting ? "…" : quote ? fcfa(fee) : "—"} />}
        <div className="flex justify-between pt-1 text-base font-bold"><dt><T>{"Total"}</T></dt><dd>{fcfa(total)}</dd></div>
        {quote && <p className="text-muted-foreground">{trUi("Prêt en")} ~{quote.prep_minutes + (quote.delivery?.minutes ?? 0)} min</p>}
      </dl>
      {sub < p.min_order && <p className="text-xs text-rose-600">{trUi("Minimum de commande")} : {fcfa(p.min_order)}</p>}
      {!later && !canOrderNow && <p className="text-xs text-rose-600"><T>{"Le restaurant ne prend pas de commande maintenant : choisissez une heure plus tard."}</T></p>}
      <Button className="h-11 w-full" disabled={blocked || busy} onClick={order}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
        {payLater ? `${trUi("Envoyer à la cuisine")} · ${trUi("payer à la fin")}` : `${trUi("Payer")} ${fcfa(total)} ${trUi("dans l'app")}`}</Button>
      <p className="text-[11px] text-muted-foreground"><T>{"L'argent est gardé par MIYASHI jusqu'à la remise du repas. Refus ou pas de réponse en 15 min : remboursé automatiquement."}</T></p>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>;

function ReserveDialog({ p, onClose }: { p: PlaceDetail; onClose: () => void }) {
  const { t: trUi } = useT();
  const navigate = useNavigate();
  const [at, setAt] = useState(toLocalInput(new Date(Date.now() + 3 * 3600000)));
  const [party, setParty] = useState(2);
  const [occasion, setOccasion] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await frpc<{ ref: string }>("food_reserve", { p_place: p.id, p_at: new Date(at).toISOString(), p_party: party, p_note: note || null, p_occasion: occasion || null });
      toast.success(`${trUi("Réservation envoyée")} (${r.ref})`); onClose(); navigate("/restaurants/commandes?onglet=reservations");
    } catch (e) { payError(e, navigate, trUi); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle><T>{"Réserver une table"}</T></DialogTitle>
          <DialogDescription>{p.reservation_deposit > 0 ? `${trUi("Acompte de")} ${fcfa(p.reservation_deposit)} ${trUi("payé dans l'app, déduit de votre addition. Annulation gratuite jusqu'à 3 h avant.")}` : trUi("Sans acompte. Le restaurant confirme dans l'app.")}</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="r-at"><T>{"Date et heure"}</T></Label><Input id="r-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></div>
          <div><Label htmlFor="r-party"><T>{"Personnes"}</T></Label><Input id="r-party" type="number" min={1} max={300} value={party} onChange={(e) => setParty(Number(e.target.value) || 1)} /></div>
          <div className="sm:col-span-2"><Label htmlFor="r-occ"><T>{"Occasion (facultatif)"}</T></Label><Input id="r-occ" value={occasion} maxLength={60} onChange={(e) => setOccasion(e.target.value)} placeholder={trUi("Anniversaire, rendez-vous d'affaires…")} /></div>
          <div className="sm:col-span-2"><Label htmlFor="r-note"><T>{"Demande particulière"}</T></Label><Textarea id="r-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <Button onClick={send} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{p.reservation_deposit > 0 ? "Payer l'acompte et réserver" : "Envoyer la réservation"}</T></Button>
      </DialogContent>
    </Dialog>
  );
}

function CateringDialog({ p, onClose }: { p: PlaceDetail; onClose: () => void }) {
  const { t: trUi } = useT();
  const navigate = useNavigate();
  const [f, setF] = useState({ event_type: EVENT_TYPES[0], event_date: "", guests: 50, budget: "", details: "", event_address: "" });
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const r = await frpc<{ ref: string }>("food_catering_request", { p_place: p.id, p: f }); toast.success(`${trUi("Demande envoyée")} (${r.ref})`); onClose(); navigate("/restaurants/commandes?onglet=traiteur"); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle><T>{"Demande de devis traiteur"}</T></DialogTitle>
          <DialogDescription><T>{"Le traiteur vous envoie un devis dans l'app. Vous payez dans l'app : l'argent est gardé par MIYASHI et versé après l'événement."}</T></DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="c-type"><T>{"Événement"}</T></Label>
            <select id="c-type" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.event_type} onChange={(e) => setF({ ...f, event_type: e.target.value })}>
              {EVENT_TYPES.map((x) => <option key={x} value={x}>{trUi(x)}</option>)}</select></div>
          <div><Label htmlFor="c-date"><T>{"Date"}</T></Label><Input id="c-date" type="date" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></div>
          <div><Label htmlFor="c-guests"><T>{"Invités"}</T></Label><Input id="c-guests" type="number" min={5} max={5000} value={f.guests} onChange={(e) => setF({ ...f, guests: Number(e.target.value) || 5 })} /></div>
          <div><Label htmlFor="c-budget"><T>{"Budget (facultatif)"}</T></Label><Input id="c-budget" type="number" min={0} value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="c-addr"><T>{"Lieu"}</T></Label><Input id="c-addr" value={f.event_address} maxLength={300} onChange={(e) => setF({ ...f, event_address: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="c-det"><T>{"Ce que vous souhaitez"}</T></Label>
            <Textarea id="c-det" value={f.details} maxLength={2000} rows={4} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder={trUi("Menu (riz, attiéké, poulet, boissons…), service à table, vaisselle, horaires")} /></div>
        </div>
        <Button onClick={send} disabled={busy || !f.event_date || f.details.trim().length < 5}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Envoyer la demande"}</T></Button>
      </DialogContent>
    </Dialog>
  );
}

function ReportDialog({ placeId, onClose }: { placeId: string; onClose: () => void }) {
  const { t: trUi } = useT();
  const [reason, setReason] = useState("Hygiène");
  const [details, setDetails] = useState("");
  const send = async () => {
    try { await frpc("food_report", { p_place: placeId, p_reason: reason, p_details: details || null }); toast.success(trUi("Merci, l'équipe MIYASHI va vérifier")); onClose(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle><T>{"Signaler ce restaurant"}</T></DialogTitle></DialogHeader>
        <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} aria-label={trUi("Motif")}>
          {["Hygiène", "Demande de paiement en espèces ou hors de l'app", "Prix différents de la carte", "Commande non reçue", "Faux établissement", "Autre"].map((x) => <option key={x} value={x}>{trUi(x)}</option>)}
        </select>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder={trUi("Que s'est-il passé ?")} aria-label={trUi("Détails")} />
        <Button onClick={send}><T>{"Envoyer"}</T></Button>
      </DialogContent>
    </Dialog>
  );
}
