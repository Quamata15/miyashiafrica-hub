// Closing band of the landing: one sentence, two doors. The spaces section above already details every activity.
import { Button } from "@/components/ui/button";
import { ArrowRight, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { PHOTOS, photoUrl } from "@/lib/photos";
import { useT } from "@/lib/i18n";

const CTASection = () => {
  const { t } = useT();
  return (
    <section className="py-10 md:py-14">
      <div className="container">
        <div data-reveal className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-dark px-5 py-10 text-center md:px-10 md:py-14">
          <img src={photoUrl(PHOTOS.senegalMarket, 1600, 700)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-30" aria-hidden />
          <div className="absolute inset-0 bg-gradient-to-b from-[hsl(240_25%_6%/0.7)] to-[hsl(240_25%_6%/0.92)]" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 h-1.5 pattern-kente opacity-80" aria-hidden />
          <div className="relative mx-auto max-w-2xl">
            <h2 className="font-display text-3xl font-extrabold leading-tight text-[hsl(40_30%_96%)] md:text-5xl">
              {t("Votre place au")} <span className="text-primary">{t("marché")}</span> {t("vous attend")}
            </h2>
            <p className="mt-3 text-[hsl(250_12%_78%)]">{t("Un compte gratuit, et vous achetez, vendez ou proposez vos services dès aujourd'hui.")}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg" className="h-12 rounded-xl px-6 font-semibold" data-magnetic>
                <Link to="/auth?mode=signup">{t("Créer mon compte")} <ArrowRight className="ml-1 h-4 w-4" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 rounded-xl border-white/25 bg-white/5 px-6 font-semibold text-white hover:bg-white/15 hover:text-white">
                <Link to="/create?type=product"><Store className="mr-1 h-4 w-4" /> {t("Ouvrir ma boutique")}</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default CTASection;
