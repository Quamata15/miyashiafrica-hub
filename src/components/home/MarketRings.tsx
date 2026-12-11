// Hero visual: the market (two portrait photos) at the centre, digital rings around it, and everyone who uses MIYASHI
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

      {/* The market: the two portraits, with everyone swirling in around them */}
      <div className="absolute left-[22%] top-[22%] z-[3] h-[50%] w-[38%] overflow-hidden rounded-[1.6rem] border border-foreground/10 shadow-elevated">
        <img
          src={photoUrl(PHOTOS.tomatoSeller, 480, 600)}
          srcSet={photoSrcSet(PHOTOS.tomatoSeller, [300, 480, 720], 1.25)}
          sizes="(min-width: 1024px) 200px, 40vw"
          alt={PHOTOS.tomatoSeller.alt}
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-background/60 via-transparent to-transparent" aria-hidden />
      </div>
      <div className="absolute left-[52%] top-[34%] z-[4] h-[34%] w-[26%] overflow-hidden rounded-2xl border-4 border-background shadow-elevated">
        <img
          src={photoUrl(PHOTOS.phoneShopper, 300, 375)}
          srcSet={photoSrcSet(PHOTOS.phoneShopper, [200, 300, 420], 1.25)}
          sizes="(min-width: 1024px) 140px, 26vw"
          alt={PHOTOS.phoneShopper.alt}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>
      <span className="absolute left-[41%] top-[69%] z-[5] -translate-x-1/2 whitespace-nowrap rounded-full bg-foreground px-3 py-1 font-display text-xs font-bold text-background shadow-card">
        {t("Le marché")}
      </span>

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
