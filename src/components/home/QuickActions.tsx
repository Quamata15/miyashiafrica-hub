// "Que voulez-vous faire ?" — six big pictures, one word each, and a speaker that explains aloud.
// The fastest way in for someone who does not read easily: look, tap, listen.
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ShoppingBag, Store, Package, Wrench, Bike, Briefcase, Volume2 } from "lucide-react";
import { PHOTOS, photoUrl, photoSrcSet, type Photo } from "@/lib/photos";
import { useT } from "@/lib/i18n";
import { speak } from "@/components/voice/Dictate";

const ACTIONS: { to: string; label: string; say: string; icon: typeof Store; photo: Photo; tone: string }[] = [
  { to: "/marketplace", label: "J'achète", icon: ShoppingBag, photo: PHOTOS.tomatoSeller, tone: "from-amber-500",
    say: "Pour acheter, touchez cette image. Choisissez un produit, puis payez par mobile money ou à la livraison." },
  { to: "/create", label: "Je vends", icon: Store, photo: PHOTOS.cashPhone, tone: "from-emerald-500",
    say: "Pour vendre, touchez cette image. Prenez une photo de votre produit, dites son nom et son prix. C'est gratuit." },
  { to: "/expedier", label: "J'envoie un colis", icon: Package, photo: PHOTOS.parcels, tone: "from-sky-500",
    say: "Pour envoyer un colis, touchez cette image. Un livreur vient le chercher chez vous et le livre." },
  { to: "/services", label: "Je cherche un artisan", icon: Wrench, photo: PHOTOS.tailors, tone: "from-rose-500",
    say: "Pour trouver un couturier, un plombier, une coiffeuse ou un autre artisan près de chez vous, touchez cette image." },
  { to: "/driver-registration", label: "Je livre", icon: Bike, photo: PHOTOS.motoGoods, tone: "from-orange-500",
    say: "Vous avez une moto ? Touchez cette image pour devenir livreur et gagner de l'argent à chaque course." },
  { to: "/freelance", label: "Je cherche du travail", icon: Briefcase, photo: PHOTOS.laptopWoman, tone: "from-violet-500",
    say: "Pour trouver du travail ou des missions payées, touchez cette image." },
];

export default function QuickActions() {
  const { t, lang } = useT();
  return (
    <section aria-labelledby="qa-title" className="mt-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 id="qa-title" className="font-display text-xl font-bold md:text-2xl">{t("Que voulez-vous faire ?")}</h2>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Volume2 className="h-3.5 w-3.5 text-primary" />{t("Touchez une image. Touchez le haut-parleur pour écouter.")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {ACTIONS.map((a, i) => (
          <motion.div key={a.to} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }} className="relative">
            <Link to={a.to} className="group relative block aspect-[4/5] overflow-hidden rounded-2xl border border-foreground/10 shadow-card md:aspect-[3/4]">
              <img src={photoUrl(a.photo, 400, 500)} srcSet={photoSrcSet(a.photo, [300, 400, 600], 1.25)} sizes="(min-width:1024px) 16vw, 50vw"
                alt={a.photo.alt} loading={i < 2 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
              <span className={`absolute inset-0 bg-gradient-to-t ${a.tone}/0 via-black/20 to-transparent`} aria-hidden />
              <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" aria-hidden />
              <span className={`absolute left-3 top-3 grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br ${a.tone} to-black/30 text-white shadow-elevated`}>
                <a.icon className="h-6 w-6" />
              </span>
              <span className="absolute inset-x-3 bottom-3 font-display text-lg font-extrabold leading-tight text-white drop-shadow md:text-xl">{t(a.label)}</span>
            </Link>
            {lang === "fr" && (
              <button type="button" onClick={() => speak(`${a.label}. ${a.say}`)} aria-label={`Écouter : ${a.label}`}
                className="absolute right-2.5 top-2.5 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-black shadow-elevated transition hover:scale-110 active:scale-95">
                <Volume2 className="h-5 w-5" />
              </button>
            )}
          </motion.div>
        ))}
      </div>
    </section>
  );
}
