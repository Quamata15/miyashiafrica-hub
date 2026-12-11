import { useSearchParams } from "react-router-dom";
import SEOHead from "@/components/SEOHead";
import { SiteBanners, SponsoredStrip } from "@/components/home/SiteBanners";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FreelanceProfiles from "@/components/freelance/FreelanceProfiles";
import JobOffers from "@/components/freelance/JobOffers";
import PageHero from "@/components/layout/PageHero";
import MarketSectorBar from "@/components/market/MarketSectorBar";
import { PHOTOS } from "@/lib/photos";

const Freelance = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get("onglet") === "offres" ? "jobs" : "freelancers";
  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Freelance & Emplois" description="Trouvez des freelances qualifiés ou des opportunités d'emploi en Afrique sur MIYASHI." canonical="/freelance" />
      <Header />
      <main className="flex-1 container mx-auto px-4 pb-8 pt-header">
        <MarketSectorBar className="mb-3" />
        <div className="hidden sm:block">
        <PageHero
          eyebrow="Freelance & Emplois"
          title="Le talent africain, au travail"
          description="Recrutez des freelances qualifiés ou trouvez votre prochaine mission. Paiement sous séquestre, livrables suivis."
          photo={PHOTOS.phoneShopper}
          focus="object-top"
        />
        </div>
        <SponsoredStrip kind="job" title="Offres à la une" />

        <Tabs value={tab} onValueChange={(v) => setParams(v === "jobs" ? { onglet: "offres" } : {}, { replace: true })} className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="freelancers">Freelances</TabsTrigger>
            <TabsTrigger value="jobs"><span className="sm:hidden">Emplois & missions</span><span className="hidden sm:inline">Offres d'emploi et missions</span></TabsTrigger>
          </TabsList>
          
          <TabsContent value="freelancers" className="mt-6">
            <FreelanceProfiles />
          </TabsContent>
          
          <TabsContent value="jobs" className="mt-6">
            <JobOffers />
          </TabsContent>
        </Tabs>
        {/* Promotional banners after the offers, never in the way */}
        <div className="-mx-4 mt-6"><SiteBanners placement="freelance_top" /></div>
      </main>
      <Footer />
    </div>
  );
};

export default Freelance;
