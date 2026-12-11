import { Link } from "react-router-dom";
import { BadgeCheck, Clock, MapPin, Star, UtensilsCrossed } from "lucide-react";
import { fcfa } from "@/lib/prefs";
import { kindOf, MODES, priceLevel, type PlaceCard } from "@/lib/food";
import { T, useT } from "@/lib/i18n";

/** Restaurant tile used in the directory, followed places and the admin list. */
export default function PlaceCardView({ p }: { p: PlaceCard }) {
  const { t: trUi } = useT();
  const k = kindOf(p.kind);
  return (
    <Link to={`/restaurant/${p.slug}`} className="group block overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md">
      <div className="relative h-36 bg-muted">
        {p.cover_url ? <img src={p.cover_url} alt={p.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" /> :
          <div className="flex h-full items-center justify-center text-4xl" aria-hidden>{k.emoji}</div>}
        <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-semibold ${p.is_open ? "bg-emerald-700 text-white" : "bg-black/65 text-white"}`}>
          {p.is_open ? trUi("Ouvert") : trUi("Fermé")}
        </span>
        {p.specials_today > 0 && <span className="absolute right-2 top-2 rounded-full bg-amber-700 px-2 py-0.5 text-xs font-semibold text-white"><T>{"Plat du jour"}</T></span>}
        {p.logo_url && <img src={p.logo_url} alt="" loading="lazy" className="absolute -bottom-5 left-3 h-12 w-12 rounded-xl border-2 border-card bg-card object-cover" />}
      </div>
      <div className="space-y-1 p-3 pt-6 text-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-1 font-display text-base font-bold">{p.name}</p>
          {p.reviews_count > 0 && <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{p.rating} <span className="font-normal text-muted-foreground">({p.reviews_count})</span></span>}
        </div>
        <p className="line-clamp-1 text-xs text-muted-foreground">{k.emoji} {trUi(k.label)}{p.cuisines.length ? ` · ${p.cuisines.slice(0, 3).join(", ")}` : ""} · {priceLevel(p.price_level)}</p>
        <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{[p.district, p.city].filter(Boolean).join(", ")}{p.distance_km != null ? ` · ${p.distance_km} km` : ""}</p>
        <div className="flex flex-wrap items-center gap-1 pt-1">
          <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px]"><Clock className="h-3 w-3" />{p.prep_minutes} min</span>
          {p.min_price != null && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]"><T>{"dès"}</T> {fcfa(p.min_price)}</span>}
          {MODES.filter((m) => p.modes.includes(m.value)).map((m) => <span key={m.value} className="rounded-full bg-muted px-2 py-0.5 text-[11px]" title={trUi(m.label)}>{m.emoji}</span>)}
          {p.hygiene_verified && <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"><BadgeCheck className="h-3 w-3" /><T>{"Hygiène vérifiée"}</T></span>}
          {p.halal && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]"><T>{"Halal"}</T></span>}
          {p.loyalty_every && <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary"><UtensilsCrossed className="h-3 w-3" /><T>{"Carte fidélité"}</T></span>}
        </div>
      </div>
    </Link>
  );
}
