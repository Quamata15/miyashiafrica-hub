import { Link } from "react-router-dom";
import { BadgeCheck, Building2, Camera, MapPin, Sparkles } from "lucide-react";
import { fcfa } from "@/lib/prefs";
import { facts, LISTING_STATUS, periodLabel, typeLabel, TRANSACTIONS, type ListingCard } from "@/lib/realestate";
import { T, useT } from "@/lib/i18n";

/** Listing tile used in search results, favourites, similar listings and agency pages. */
export default function ListingCardView({ l, showStatus, extra }: { l: ListingCard; showStatus?: boolean; extra?: React.ReactNode }) {
  const { t: trUi } = useT();
  const st = LISTING_STATUS[l.status];
  return (
    <div className="group overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md">
      <Link to={`/immobilier/annonce/${l.ref}`} className="block">
        <div className="relative h-44 bg-muted">
          {l.photo ? <img src={l.photo} alt={l.title} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" /> :
            <div className="flex h-full items-center justify-center text-muted-foreground"><Building2 className="h-10 w-10" /></div>}
          <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-xs font-medium text-white">
            {TRANSACTIONS.find((t) => t.value === l.transaction)?.short} · {typeLabel(l.property_type)}
          </span>
          {l.boosted && <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white"><Sparkles className="h-3 w-3" /><T>{"À la une"}</T></span>}
          {l.photos_count > 1 && <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white"><Camera className="h-3 w-3" />{l.photos_count}</span>}
        </div>
        <div className="space-y-1 p-3 text-sm">
          <p className="font-display text-lg font-bold">{fcfa(l.price)} <span className="text-xs font-normal text-muted-foreground">{periodLabel(l.price_period)}{l.negotiable ? trUi(" · à débattre") : ""}</span></p>
          <p className="line-clamp-1 font-medium">{l.title}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{l.district}, {l.city}</p>
          {facts(l) && <p className="text-xs text-muted-foreground">{facts(l)}</p>}
          <div className="flex flex-wrap gap-1 pt-1">
            {l.docs_verified && <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"><BadgeCheck className="h-3 w-3" /><T>{"Documents vérifiés"}</T></span>}
            {l.agency ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{l.agency.name}</span> : l.owner_verified ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]"><T>{"Propriétaire vérifié"}</T></span> : null}
            {showStatus && st && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.tone}`}><T>{st.label}</T></span>}
          </div>
        </div>
      </Link>
      {extra && <div className="border-t p-3 pt-2">{extra}</div>}
    </div>
  );
}
