// Landing: every universe of the app (market, services, restaurants, transport, real estate, parcels, jobs, news)
// in a photo bento, then the nine spaces and the composer, then a live demo of the page studio.
import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Briefcase, Building2, CarFront, Newspaper, Package, ShoppingBag, Sparkles, Table2, UtensilsCrossed, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { PHOTOS, photoSrcSet, photoUrl, type Photo } from "@/lib/photos";
import { SPACES } from "@/components/spaces/registry";
import { CompatMatrix, SpaceComposer } from "@/components/spaces/CompatViews";
import { AnnouncementBand, PageHero } from "@/components/studio/PageHero";
import { THEMES, THEME_KEYS, fontClass, themeVars, type PageCfg, type ThemeKey } from "@/lib/pageThemes";

type Universe = { key: string; title: string; text: string; href: string; icon: React.ElementType; photo: Photo; big?: boolean };
const UNIVERSES: Universe[] = [
  { key: "market", title: "Le marché", text: "Produits neufs et d'occasion, boutiques vérifiées, livraison au km près.", href: "/marketplace", icon: ShoppingBag, photo: PHOTOS.lomeWax, big: true },
  { key: "food", title: "Restaurants", text: "Plats du jour, commande à table par QR, à emporter ou livrée.", href: "/restaurants", icon: UtensilsCrossed, photo: PHOTOS.jollofFish, big: true },
  { key: "transport", title: "Transport", text: "Zem, taxi, voiture avec chauffeur, location avec ou sans chauffeur.", href: "/transport", icon: CarFront, photo: PHOTOS.zemStreet },
  { key: "realestate", title: "Immobilier", text: "Louer, acheter, séjourner : visites, caution et loyers payés dans l'app.", href: "/immobilier", icon: Building2, photo: PHOTOS.ibadanHomes },
  { key: "services", title: "Services", text: "Artisans et pros : devis, rendez-vous, paiement à la fin.", href: "/services", icon: Wrench, photo: PHOTOS.tailors },
  { key: "parcels", title: "Colis", text: "Envoyez un colis en ville ou entre pays, suivi en direct.", href: "/expedier", icon: Package, photo: PHOTOS.parcels },
  { key: "jobs", title: "Emplois et missions", text: "Freelances et recruteurs : tri des CV, entretiens vidéo.", href: "/freelance", icon: Briefcase, photo: PHOTOS.laptopPro },
  { key: "news", title: "Actus", text: "Les nouveautés et les meilleurs du marché, chaque semaine.", href: "/feed", icon: Newspaper, photo: PHOTOS.smilePhone },
];

const Kicker = ({ children }: { children: React.ReactNode }) => <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-accent">{children}</p>;

export function UniversesSection() {
  const { t } = useT();
  return (
    <section className="py-10 md:py-16" aria-labelledby="univers-title">
      <div className="container">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <Kicker>{t("Une seule app")}</Kicker>
          <h2 id="univers-title" className="font-display text-3xl font-extrabold leading-tight md:text-5xl">{t("Tout votre quotidien,")} <span className="text-primary">{t("au même endroit")}</span></h2>
          <p className="mt-3 text-muted-foreground">{t("Acheter, manger, se déplacer, se loger, travailler : un compte, un portefeuille, et chaque paiement protégé dans l'application.")}</p>
        </div>
        <div className="grid auto-rows-[170px] grid-cols-2 gap-3 md:auto-rows-[190px] md:grid-cols-4">
          {UNIVERSES.map((u, i) => (
            <motion.div key={u.key} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ delay: i * 0.04 }}
              className={cn(u.big && "col-span-2 md:row-span-2")}>
              <Link to={u.href} className="group relative flex h-full flex-col justify-end overflow-hidden rounded-3xl border border-foreground/10 p-4 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <img src={photoUrl(u.photo, u.big ? 900 : 500, u.big ? 700 : 400)} srcSet={photoSrcSet(u.photo, u.big ? [600, 900, 1200] : [400, 600], u.big ? 0.78 : 0.8)}
                  sizes={u.big ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"} alt={u.photo.alt} loading="lazy" decoding="async"
                  className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" aria-hidden />
                <span className="relative mb-auto flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur"><u.icon className="h-5 w-5" /></span>
                <span className="relative">
                  <span className={cn("block font-display font-bold", u.big ? "text-2xl md:text-3xl" : "text-lg")}>{t(u.title)}</span>
                  <span className={cn("block text-white/80", u.big ? "text-sm md:text-base" : "line-clamp-2 text-xs")}>{t(u.text)}</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary">{t("Découvrir")}<ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" /></span>
                </span>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SpacesSection() {
  const { t } = useT();
  const [matrix, setMatrix] = useState(false);
  return (
    <section id="espaces" className="relative scroll-mt-20 overflow-hidden py-10 md:py-16" aria-labelledby="espaces-title">
      <span className="absolute inset-x-0 top-0 h-1 pattern-kente opacity-60" aria-hidden />
      <div className="container">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <Kicker>{t("9 espaces, 1 compte")}</Kicker>
          <h2 id="espaces-title" className="font-display text-3xl font-extrabold leading-tight md:text-5xl">{t("Composez votre activité")}</h2>
          <p className="mt-3 text-muted-foreground">{t("L'espace Acheteur est offert. Ajoutez jusqu'à 4 espaces professionnels sur le même compte : un tableau de bord, un guide et des outils pour chacun.")}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {SPACES.map((s, i) => (
            <motion.div key={s.key} initial={{ opacity: 0, scale: 0.96 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ delay: i * 0.03 }}
              className={cn("rounded-2xl border border-foreground/10 bg-card/80 p-3", s.activation === "always" && "border-primary/50 bg-primary/[0.06]")}>
              <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><s.icon className="h-5 w-5" /></span>
              <p className="font-semibold">{t(s.label)} {s.activation === "always" && <span className="ml-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{t("offert")}</span>}</p>
              <p className="text-xs text-muted-foreground">{t(s.tagline)}</p>
            </motion.div>
          ))}
          <Link to="/auth?mode=signup" className="flex flex-col justify-center rounded-2xl bg-gradient-hero p-3 text-primary-foreground">
            <Sparkles className="mb-2 h-6 w-6" /><p className="font-semibold">{t("Créer mon compte")}</p><p className="text-xs opacity-80">{t("Gratuit, en 1 minute")}</p>
          </Link>
        </div>
        <div className="mt-8 grid gap-4">
          <div className="rounded-3xl border border-foreground/10 bg-card/80 p-4 md:p-6">
            <h3 className="mb-1 font-display text-xl font-bold">{t("Essayez votre combinaison")}</h3>
            <p className="mb-4 text-sm text-muted-foreground">{t("Choisissez jusqu'à 4 espaces : nous vous montrons les duos gagnants et les associations refusées, avec la raison.")}</p>
            <SpaceComposer />
          </div>
          <div className="rounded-3xl border border-foreground/10 bg-card/80 p-4 md:p-6">
            <h3 className="mb-1 font-display text-xl font-bold">{t("Qui peut cumuler quoi ?")}</h3>
            <p className="mb-3 text-sm text-muted-foreground">{t("Seuls les vrais conflits d'intérêts sont refusés, par exemple livrer les commandes d'un restaurant concurrent. Tout le reste se combine.")}</p>
            {matrix ? <CompatMatrix /> : <Button variant="outline" onClick={() => setMatrix(true)}><Table2 className="mr-1 h-4 w-4" />{t("Afficher le tableau des compatibilités")}</Button>}
          </div>
        </div>
      </div>
    </section>
  );
}

const DEMO: Record<"food" | "re", { title: string; subtitle: string; cover: Photo; tagline: string; announcement: string; items: { name: string; meta: string; photo: Photo }[] }> = {
  food: { title: "Chez Tantie Ama", subtitle: "Maquis · Bè, Lomé", cover: PHOTOS.jollofFish, tagline: "Le vrai goût de la maison, depuis 1998",
    announcement: "Vendredi : poisson braisé à 2 500 F · Livraison offerte dès 10 000 F",
    items: [{ name: "Poisson braisé", meta: "2 500 F", photo: PHOTOS.jollofFish }, { name: "Riz au gras", meta: "1 500 F", photo: PHOTOS.riceHands }, { name: "Jus de bissap", meta: "500 F", photo: PHOTOS.spiceSeller }] },
  re: { title: "Lagune Immobilier", subtitle: "Agence · Cocody, Abidjan", cover: PHOTOS.ibadanHomes, tagline: "Votre toit, en toute confiance",
    announcement: "Nouveaux appartements meublés · Visites vidéo tous les jours",
    items: [{ name: "F3 meublé", meta: "250 000 F / mois", photo: PHOTOS.ibadanHomes }, { name: "Villa 4 ch.", meta: "450 000 F / mois", photo: PHOTOS.treichville }, { name: "Terrain 500 m²", meta: "18 M F", photo: PHOTOS.baobabSunset }] },
};

export function StudioShowcase() {
  const { t } = useT();
  const [kind, setKind] = useState<"food" | "re">("food");
  const [theme, setTheme] = useState<ThemeKey>("kente");
  const d = DEMO[kind];
  const cfg: PageCfg = { theme, hero: kind === "food" ? "cover" : "split", font: theme === "nuit" || theme === "bogolan" ? "classique" : "moderne", tagline: t(d.tagline), announcement: t(d.announcement) };
  return (
    <section className="py-10 md:py-16" aria-labelledby="studio-title">
      <div className="container grid items-center gap-8 lg:grid-cols-2">
        <div>
          <Kicker>{t("Studio de page")}</Kicker>
          <h2 id="studio-title" className="font-display text-3xl font-extrabold leading-tight md:text-5xl">{t("Votre vitrine,")} <span className="text-primary">{t("à votre image")}</span></h2>
          <p className="mt-3 text-muted-foreground">{t("Restaurants et agences immobilières créent leur page en quelques minutes : thème inspiré des tissus africains, slogan, annonce défilante, histoire, plats ou biens mis en avant, ordre des sections. La carte et les prix se changent en un geste, même toute la carte d'un coup.")}</p>
          <div className="mt-4 flex gap-2" role="group" aria-label={t("Exemple")}>
            <Button size="sm" variant={kind === "food" ? "default" : "outline"} onClick={() => setKind("food")}><UtensilsCrossed className="mr-1 h-4 w-4" />{t("Restaurant")}</Button>
            <Button size="sm" variant={kind === "re" ? "default" : "outline"} onClick={() => setKind("re")}><Building2 className="mr-1 h-4 w-4" />{t("Agence")}</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label={t("Thème")}>
            {THEME_KEYS.map((k) => (
              <button key={k} role="radio" aria-checked={theme === k} onClick={() => setTheme(k)} title={t(THEMES[k].story)}
                className={cn("flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition", theme === k ? "border-primary bg-primary/10" : "hover:border-foreground/30")}>
                <span className="h-6 w-6 rounded-full" style={{ backgroundImage: THEMES[k].pattern, backgroundSize: THEMES[k].size }} />{t(THEMES[k].label)}
              </button>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild><Link to="/auth?mode=signup&espace=restaurateur">{t("Ouvrir mon restaurant")}</Link></Button>
            <Button asChild variant="outline"><Link to="/auth?mode=signup&espace=immobilier">{t("Créer ma vitrine immobilière")}</Link></Button>
          </div>
        </div>
        <div className="mx-auto w-full max-w-md rounded-[2rem] border-[10px] border-foreground/80 bg-background p-2 shadow-2xl" aria-label={t("Aperçu de la page")}>
          <div className={cn("space-y-2", fontClass(cfg))} style={themeVars(cfg)}>
            <PageHero compact cfg={cfg} title={d.title} subtitle={t(d.subtitle)} cover={photoUrl(d.cover, 800, 500)} />
            <AnnouncementBand compact text={cfg.announcement} />
            <p className="px-1 pt-1 font-display text-xs font-bold text-primary">{kind === "food" ? t("Nos plats signature") : t("Biens vedettes")}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {d.items.map((it) => (
                <div key={it.name} className="overflow-hidden rounded-xl border">
                  <img src={photoUrl(it.photo, 300, 200)} alt="" loading="lazy" className="h-16 w-full object-cover" />
                  <p className="truncate px-1 pt-0.5 text-[10px] font-semibold">{t(it.name)}</p><p className="px-1 pb-1 text-[10px] font-bold text-primary">{t(it.meta)}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg bg-primary py-1.5 text-center text-xs font-semibold text-primary-foreground" aria-hidden>{kind === "food" ? t("Commander") : t("Réserver une visite")}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
