// "Que voulez-vous faire ?" — ten big pictures, one short label each: look, tap, done.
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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {ACTIONS.map((a, i) => (
          <motion.div key={a.to} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }} className="relative">
            <Link to={a.to} className="group relative block aspect-[4/5] overflow-hidden rounded-2xl border border-foreground/10 shadow-card md:aspect-[3/4]">
              <img src={photoUrl(a.photo, 400, 500)} srcSet={photoSrcSet(a.photo, [300, 400, 600], 1.25)} sizes="(min-width:768px) 25vw, 50vw"
                alt={a.photo.alt} loading={i < 2 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
              <span className={`absolute inset-0 bg-gradient-to-t ${a.tone}/0 via-black/20 to-transparent`} aria-hidden />
              <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" aria-hidden />
              <span className={`absolute left-3 top-3 grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br ${a.tone} to-black/30 text-white shadow-elevated`}>
                <a.icon className="h-6 w-6" />
              </span>
              <span className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white opacity-0 backdrop-blur transition group-hover:opacity-100" aria-hidden><ArrowUpRight className="h-4 w-4" /></span>
              <span className="absolute inset-x-3 bottom-3 font-display text-lg font-extrabold leading-tight text-white drop-shadow md:text-xl">{t(a.label)}</span>
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
