import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ArrowRight, Search, ShieldCheck, Zap } from "lucide-react";
import { motion } from "framer-motion";
import QuickActions from "@/components/home/QuickActions";
import { Link, useNavigate } from "react-router-dom";
import { PHOTOS, photoUrl } from "@/lib/photos";
import MarketRings from "@/components/home/MarketRings";
import { ImageSearchButton, VoiceSearchButton } from "@/components/search/SmartSearch";
import { supabase } from "@/integrations/supabase/client";

const QUICK = ["Téléphone", "Pagne wax", "Igname", "Plombier", "Graphiste"];

const HeroSection = () => {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  // Editable from Admin → Contenu (#47); these defaults show until it loads.
  const [hero, setHero] = useState({ eyebrow: "Le grand marché d'Afrique de l'Ouest, dans votre poche", title_1: "Tout s'achète.", title_2: "Tout se vend.",
    subtitle: "Produits, repas, courses en zem ou en taxi, logements, services et talents au même endroit. Vous payez en mobile money dans l'app, et l'argent reste protégé jusqu'à ce que tout soit conforme.", quick_searches: QUICK });
  useEffect(() => {
    supabase.from("site_content").select("value").eq("key", "home_hero").maybeSingle().then(({ data }) => data?.value && setHero((h) => ({ ...h, ...(data.value as object) })));
  }, []);

  const go = (q: string) => navigate(q.trim() ? `/marketplace?q=${encodeURIComponent(q.trim())}` : "/marketplace");

  return (
    <section data-hero className="relative overflow-hidden pt-16 md:pt-28 pb-12">
      <div className="absolute inset-0 bg-gradient-warm" />
      {/* Baobabs at dusk: the market gathers under them */}
      <img src={photoUrl(PHOTOS.baobabSunset, 1800, 900)} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover object-bottom opacity-[0.22] mix-blend-luminosity dark:mix-blend-normal [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]" />

      <div className="container relative">
        <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-8 lg:gap-12 items-center">
          {/* Copy + search */}
          <div className="text-center lg:text-left">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 text-xs font-semibold uppercase tracking-[0.25em] text-primary md:mb-6 md:text-sm"
            >
              {lang === "en" ? t("Le grand marché d'Afrique de l'Ouest, dans votre poche") : hero.eyebrow}
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
              className="font-display font-black leading-[0.95] tracking-tight text-[2.3rem] sm:text-6xl xl:text-7xl mb-4 md:mb-6"
            >
              {lang === "en" ? t("Tout s'achète.") : hero.title_1}
              <br />
              <span className="text-primary">{lang === "en" ? t("Tout se vend.") : hero.title_2}</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16 }}
              className="text-sm md:text-lg text-muted-foreground max-w-xl mx-auto lg:mx-0 mb-5 md:mb-8"
            >
              {lang === "en" ? t("Produits, repas, courses en zem ou en taxi, logements, services et talents au même endroit. Vous payez en mobile money dans l'app, et l'argent reste protégé jusqu'à ce que tout soit conforme.") : hero.subtitle}
            </motion.p>

            <motion.form
              onSubmit={(e) => { e.preventDefault(); go(query); }}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.24 }}
              className="neon-border glass rounded-2xl p-2 flex items-center gap-2 max-w-xl mx-auto lg:mx-0 shadow-elevated"
              role="search"
            >
              <Search className="w-5 h-5 ml-3 text-muted-foreground shrink-0" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(window.innerWidth < 480 ? "Je cherche…" : "Que cherchez-vous aujourd'hui ?")}
                aria-label="Rechercher sur MIYASHI"
                className="flex-1 min-w-0 bg-transparent outline-none text-base placeholder:text-muted-foreground/80 py-3"
              />
              <VoiceSearchButton onResult={(t) => { setQuery(t); go(t); }} />
              <ImageSearchButton onResult={(t) => go(t)} />
              <Button type="submit" className="rounded-xl h-12 px-5 font-semibold" data-magnetic>
                <span className="hidden sm:inline">{t("Chercher")}</span>
                <ArrowRight className="w-5 h-5 sm:ml-1" />
              </Button>
            </motion.form>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.32 }}
              className="hidden sm:flex flex-wrap items-center justify-center lg:justify-start gap-2 mt-4"
            >
              {(hero.quick_searches ?? QUICK).map((q: string) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => go(q)}
                  className="px-3 py-1.5 rounded-full text-xs md:text-sm border border-foreground/10 bg-foreground/[0.03] text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors"
                >
                  {q}
                </button>
              ))}
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="hidden sm:flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 mt-7 text-sm text-muted-foreground"
            >
              <Link to="/create?type=product" className="inline-flex items-center gap-2 font-semibold text-foreground hover:text-primary transition-colors">
                <Zap className="w-4 h-4 text-primary" /> {t("Ouvrir ma boutique gratuitement")}
              </Link>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-accent" /> TMoney · Flooz · MTN · Wave · Carte
              </span>
            </motion.div>
          </div>

          {/* The market and everyone who comes to it */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2, duration: 0.7 }}
            className="mx-auto w-full max-w-[320px] sm:max-w-[420px] lg:max-w-none"
          >
            <MarketRings />
          </motion.div>
        </div>

        <QuickActions />
      </div>
    </section>
  );
};

export default HeroSection;
