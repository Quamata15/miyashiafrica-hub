// Hero visual: the market at the centre, digital rings around it, and everyone who uses MIYASHI
// (buyers, sellers, couriers, drivers, cooks, agents, artisans, freelancers, recruiters) walking in.
// Pure CSS animation (see .market-* in index.css): no script per frame, and it stands still under reduced motion.
import type { CSSProperties } from "react";
import { Bike, Briefcase, Building2, CarFront, Laptop, ShoppingBag, Store, UtensilsCrossed, Wrench } from "lucide-react";
import { PHOTOS, photoSrcSet, photoUrl } from "@/lib/photos";
import { useT } from "@/lib/i18n";

const PEOPLE = [
  { label: "Acheteuse", icon: ShoppingBag, tone: "38 95% 55%" },
  { label: "Vendeur", icon: Store, tone: "152 60% 42%" },
  { label: "Livreur", icon: Bike, tone: "24 95% 55%" },
  { label: "Conductrice", icon: CarFront, tone: "48 95% 50%" },
  { label: "Restauratrice", icon: UtensilsCrossed, tone: "4 80% 56%" },
  { label: "Agent immobilier", icon: Building2, tone: "232 70% 62%" },
  { label: "Artisan", icon: Wrench, tone: "340 75% 58%" },
  { label: "Freelance", icon: Laptop, tone: "265 70% 64%" },
  { label: "Recruteuse", icon: Briefcase, tone: "190 80% 45%" },
];

const CYCLE = 13.5; // seconds for one walk from the edge to the market

export default function MarketRings() {
  const { t } = useT();
  return (
    <div className="market-stage relative mx-auto aspect-square w-full max-w-[520px]" role="img" aria-label={t("Acheteurs, vendeurs, livreurs, conducteurs, restaurateurs, agents, artisans, freelances et recruteurs se retrouvent au marché MIYASHI")}>
      {/* Digital rings */}
      <span className="market-ring market-ring--outer" aria-hidden />
      <span className="market-ring market-ring--mid" aria-hidden />
      <span className="market-ring market-ring--inner" aria-hidden />
      <span className="market-orbit market-orbit--a" aria-hidden><i /></span>
      <span className="market-orbit market-orbit--b" aria-hidden><i /></span>

      {/* The market */}
      <div className="absolute left-1/2 top-1/2 z-[3] h-[40%] w-[40%] -translate-x-1/2 -translate-y-1/2">
        <span className="market-pulse" aria-hidden />
        <img
          src={photoUrl(PHOTOS.tomatoSeller, 420, 420)}
          srcSet={photoSrcSet(PHOTOS.tomatoSeller, [300, 420, 600], 1)}
          sizes="210px"
          alt=""
          fetchPriority="high"
          className="relative h-full w-full rounded-full border-4 border-background object-cover shadow-elevated"
        />
        <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-foreground px-3 py-1 font-display text-xs font-bold text-background shadow-card">
          {t("Le marché")}
        </span>
      </div>

      {/* Everyone walking in */}
      {PEOPLE.map((p, i) => (
        <span
          key={p.label}
          className="market-walker"
          aria-hidden
          style={{ "--a": `${i * 40 - 90}deg`, "--d": `${(-i * CYCLE) / PEOPLE.length}s`, "--tone": p.tone } as CSSProperties}
        >
          <span className="market-walker__body">
            <span className="market-walker__icon"><p.icon className="h-5 w-5" /></span>
            <span className="market-walker__label">{t(p.label)}</span>
          </span>
        </span>
      ))}
    </div>
  );
}
