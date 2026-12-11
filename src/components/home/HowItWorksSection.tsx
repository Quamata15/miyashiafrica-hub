import { motion } from "framer-motion";
import { useT } from "@/lib/i18n";
import { Search, Smartphone, Lock, PackageCheck, BadgeCheck, Scale, ShieldCheck, Globe2, Store } from "lucide-react";
import { paymentsByCountry } from "@/utils/paymentMethods";

const steps = [
  { icon: Search, title: "Trouvez", description: "Cherchez un produit, un service ou un talent près de chez vous." },
  { icon: Smartphone, title: "Payez", description: "Mobile money ou carte via FedaPay, en quelques secondes." },
  { icon: Lock, title: "Séquestre", description: "Votre argent est bloqué chez MIYASHI, pas chez le vendeur." },
  { icon: PackageCheck, title: "Recevez", description: "Vous confirmez la réception : le vendeur est payé." },
];

// The guarantees, said once (they used to be repeated in three bands of the landing).
const GUARANTEES = [
  { icon: BadgeCheck, text: "Vendeurs vérifiés (KYC)" },
  { icon: Scale, text: "Litiges arbitrés par notre équipe" },
  { icon: ShieldCheck, text: "Données chiffrées" },
  { icon: Store, text: "0 F pour ouvrir sa boutique" },
];

const HowItWorksSection = () => {
  const { t } = useT();
  const countries = Object.keys(paymentsByCountry).length;
  return (
    <section id="comment-ca-marche" className="relative scroll-mt-20 py-10 md:py-16 overflow-hidden">
      <div className="container relative">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <p className="text-xs font-semibold tracking-[0.3em] uppercase text-accent mb-3">{t("Zéro arnaque")}</p>
          <h2 className="font-display text-3xl md:text-5xl font-extrabold leading-tight mb-4">
            {t("Acheter devient")} <span className="text-accent whitespace-nowrap">{t("sans risque")}</span>
          </h2>
          <p className="text-muted-foreground">
            {t("Chaque paiement transite par le séquestre MIYASHI. L'argent ne bouge qu'une fois la commande reçue.")}
          </p>
        </div>

        <div className="relative grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
          <div
            className="hidden md:block absolute top-[52px] left-[12%] right-[12%] h-px bg-gradient-to-r from-primary/60 to-accent/60"
            aria-hidden
          />
          {steps.map((step, index) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.1 }}
              data-spotlight
              className="relative glass rounded-2xl p-4 md:p-6 text-center"
            >
              <div className="relative mx-auto mb-3 md:mb-5 w-14 h-14 md:w-[72px] md:h-[72px]">
                <div className="absolute inset-0 rounded-2xl bg-primary/40 blur-xl opacity-30" aria-hidden />
                <div className="relative w-full h-full rounded-2xl neon-border bg-background flex items-center justify-center">
                  <step.icon className="w-6 h-6 md:w-7 md:h-7 text-primary" />
                </div>
                <span className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-primary text-primary-foreground font-display text-xs font-bold flex items-center justify-center">
                  {index + 1}
                </span>
              </div>
              <h3 className="font-display text-base md:text-lg font-bold mb-1 md:mb-2">{t(step.title)}</h3>
              <p className="text-xs md:text-sm text-muted-foreground">{t(step.description)}</p>
            </motion.div>
          ))}
        </div>

        <ul data-reveal className="mt-6 flex flex-wrap justify-center gap-2" aria-label={t("Nos garanties")}>
          {[...GUARANTEES, { icon: Globe2, text: `${countries} ${t("pays d'Afrique de l'Ouest")}` }].map((g) => (
            <li key={g.text} className="inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-card/70 px-3 py-1.5 text-xs font-medium md:text-sm">
              <g.icon className="h-4 w-4 text-accent" aria-hidden /> {t(g.text)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

export default HowItWorksSection;
