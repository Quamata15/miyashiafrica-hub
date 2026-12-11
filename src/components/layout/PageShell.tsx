import type { ReactNode } from "react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import SEOHead from "@/components/SEOHead";
import PageHero from "@/components/layout/PageHero";
import { PHOTOS, type Photo } from "@/lib/photos";
import { useT } from "@/lib/i18n";

/** A themed photo for each page, so every screen shows real African life. */
const ROUTE_PHOTO: [string, keyof typeof PHOTOS][] = [
  ["/assistants", "helpline"], ["/tickets", "helpline"], ["/ticket/", "helpline"],
  ["/courses", "tomatoSeller"], ["/savings", "cashPhone"], ["/caisse", "cashPhone"], ["/paiements", "smilePhone"],
  ["/compare", "phoneShopper"], ["/shop/manage", "lagosFruit"], ["/offers", "lagosFruit"], ["/ma-marque", "kenteHeadwrap"],
  ["/rejoindre/", "tailors"], ["/bookings", "tailors"], ["/quotes", "laptopPro"], ["/formules", "laptopPro"],
  ["/confidentialite", "phoneOutdoor"], ["/privacy", "phoneOutdoor"], ["/settings", "phoneOutdoor"], ["/newsletter", "smilePhone"],
  ["/pickup-partner", "parcels"], ["/expeditions", "parcels"], ["/expedier", "motoGoods"], ["/transport", "zemStreet"], ["/immobilier", "treichville"], ["/restaurants", "jollofFish"], ["/addresses", "motoGoods"],
  ["/agent", "farmerMoMo"], ["/status", "laptopWoman"],
];
const photoFor = (path: string) => { const hit = ROUTE_PHOTO.find(([p]) => path.startsWith(p)); return hit ? PHOTOS[hit[1]] : undefined; };

/** Standard page frame for the account pages. */
export default function PageShell({ title: fr, description: frDesc, children, actions, wide, photo, hideTitle }: { title: string; description?: string; children: ReactNode; actions?: ReactNode; wide?: boolean; photo?: Photo | null;
  /** The page draws its own header (custom restaurant or agency pages): only the actions stay here. */ hideTitle?: boolean }) {
  const { t } = useT();
  const title = t(fr), description = frDesc ? t(frDesc) : frDesc;
  const banner = photo === null ? undefined : photo ?? photoFor(typeof window !== "undefined" ? window.location.pathname : "");
  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title={title} description={description ?? title} />
      <Header />
      <main className="flex-1 pt-header pb-10">
        <div className={`container mx-auto px-4 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>
          {hideTitle ? (actions ? <div className="mb-3 flex flex-wrap justify-end gap-2">{actions}</div> : null) : banner ? (
            <PageHero compact photo={banner} title={title} description={description}>
              {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
            </PageHero>
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 mb-4 md:mb-5">
              <div className="min-w-0">
                <h1 className="text-2xl md:text-3xl font-display font-bold">{title}</h1>
                {description && <p className="text-sm md:text-base text-muted-foreground mt-0.5">{description}</p>}
              </div>
              {actions}
            </div>
          )}
          {children}
        </div>
      </main>
      <Footer />
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="text-center py-8 px-4 rounded-2xl border border-dashed border-foreground/15">
      <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">{icon}</div>
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-muted-foreground mt-1">{children}</div>}
    </div>
  );
}
