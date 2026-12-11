// "Que voulez-vous faire ?" — ten pictures on two rows (5 columns on a computer, a 2-row swipe on a phone).
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ShoppingBag, Store, Package, Wrench, Bike, Briefcase, ArrowUpRight, CarFront, KeyRound, Building2, UtensilsCrossed } from "lucide-react";
import { PHOTOS, photoUrl, photoSrcSet, type Photo } from "@/lib/photos";
import { useT } from "@/lib/i18n";

const ACTIONS: { to: string; label: string; icon: typeof Store; photo: Photo; tone: string }[] = [
  { to: "/marketplace", label: "J'achète", icon: ShoppingBag, photo: PHOTOS.tomatoSeller, tone: "from-amber-500" },
  { to: "/create", label: "Je vends", icon: Store, photo: PHOTOS.cashPhone, tone: "from-emerald-500" },
  { to: "/expedier", label: "J'envoie un colis", icon: Package, photo: PHOTOS.parcels, tone: "from-sky-500" },
  { to: "/transport", label: "Je me déplace", icon: CarFront, photo: PHOTOS.zemStreet, tone: "from-yellow-500" },
  { to: "/transport?onglet=location", label: "Je loue une voiture", icon: KeyRound, photo: PHOTOS.taxiSquare, tone: "from-teal-500" },
  { to: "/immobilier", label: "Je cherche un logement", icon: Building2, photo: PHOTOS.treichville, tone: "from-indigo-500" },
  { to: "/restaurants", label: "J'ai faim", icon: UtensilsCrossed, photo: PHOTOS.jollofFish, tone: "from-red-500" },
  { to: "/services", label: "Je cherche un artisan", icon: Wrench, photo: PHOTOS.tailors, tone: "from-rose-500" },
  { to: "/driver-registration", label: "Je livre", icon: Bike, photo: PHOTOS.motoGoods, tone: "from-orange-500" },
  { to: "/freelance", label: "Je cherche du travail", icon: Briefcase, photo: PHOTOS.laptopWoman, tone: "from-violet-500" },
];

export default function QuickActions() {
  const { t } = useT();
  return (
    <section aria-labelledby="qa-title" className="mt-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 id="qa-title" className="font-display text-xl font-bold md:text-2xl">{t("Que voulez-vous faire ?")}</h2>
      </div>
      <div className="-mx-4 grid snap-x grid-flow-col grid-rows-2 auto-cols-[40%] gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:auto-cols-[28%] md:mx-0 md:grid-flow-row md:auto-cols-auto md:grid-cols-5 md:grid-rows-none md:gap-3 md:overflow-visible md:px-0">
        {ACTIONS.map((a, i) => (
          <motion.div key={a.to} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.03 }} className="relative snap-start">
            <Link to={a.to} data-tilt className="group relative block h-28 overflow-hidden rounded-2xl border border-foreground/10 shadow-card md:h-32 lg:h-36">
              <img src={photoUrl(a.photo, 400, 300)} srcSet={photoSrcSet(a.photo, [300, 400, 600], 0.75)} sizes="(min-width:768px) 20vw, 40vw"
                alt={a.photo.alt} loading={i < 4 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
              <span className={`absolute inset-0 bg-gradient-to-t ${a.tone}/0 via-black/20 to-transparent`} aria-hidden />
              <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" aria-hidden />
              <span className={`absolute left-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br ${a.tone} to-black/30 text-white shadow-elevated`}>
                <a.icon className="h-4 w-4" />
              </span>
              <span className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-white/15 text-white opacity-0 backdrop-blur transition group-hover:opacity-100" aria-hidden><ArrowUpRight className="h-4 w-4" /></span>
              <span className="absolute inset-x-2.5 bottom-2 font-display text-sm font-extrabold leading-tight text-white drop-shadow md:text-base">{t(a.label)}</span>
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
