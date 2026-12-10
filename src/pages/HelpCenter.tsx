import SEOHead from "@/components/SEOHead";
import { useNavigate } from "react-router-dom";
import Header from "@/components/layout/Header";
import PageHero from "@/components/layout/PageHero";
import { PHOTOS } from "@/lib/photos";
import Footer from "@/components/layout/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { motion } from "framer-motion";
import { SupportResponseTime } from "@/components/trust/TrustBits";
import { restartTour } from "@/components/onboarding/GuidedTour";
import {
  ShoppingBag, Truck, CreditCard, UserCheck, Shield, Briefcase, 
  Users, Star, BookOpen, ChevronRight
} from "lucide-react";

const HelpCenter = () => {
  const navigate = useNavigate();

  const guides = [
    { icon: ShoppingBag, title: "Acheter sur MIYASHI", desc: "Parcourir, commander et payer en toute sécurité", articles: 8, slug: "acheter-sur-miyashi" },
    { icon: Truck, title: "Livraisons", desc: "Suivi, tarifs et choix du livreur", articles: 6, slug: "livraisons" },
    { icon: CreditCard, title: "Paiements", desc: "Mobile Money, cartes, escrow et remboursements", articles: 5, slug: "paiements" },
    { icon: UserCheck, title: "Vendre des produits", desc: "Publier, gérer et promouvoir vos articles", articles: 7, slug: "vendre-des-produits" },
    { icon: Briefcase, title: "Services & Prestataires", desc: "Offrir vos services et gérer les abonnements", articles: 5, slug: "services-prestataires" },
    { icon: Users, title: "Freelance & Emplois", desc: "Postuler, recruter et gérer les missions", articles: 4, slug: "freelance-emplois" },
    { icon: Shield, title: "Sécurité & Vérification", desc: "KYC, protection du compte et confidentialité", articles: 6, slug: "securite-verification" },
    { icon: Star, title: "Boostage & Promotions", desc: "Mettre en avant vos produits et services", articles: 3, slug: "boostage-promotions" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Centre d'Aide" description="Guides et tutoriels pour utiliser MIYASHI : acheter, vendre, livrer et plus." canonical="/help" />
      <Header />
      <main className="flex-1 pt-header pb-10">
        <div className="container mx-auto px-4 max-w-4xl">
          <PageHero compact photo={PHOTOS.farmerMoMo} eyebrow="Pas à pas" title="Centre d'aide" description="Des guides simples, en images, pour acheter, vendre et livrer." />
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><SupportResponseTime />
            <button type="button" className="text-sm font-medium text-primary underline" onClick={() => { restartTour(); navigate("/dashboard"); }}>Revoir la visite guidée</button></div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {guides.map((g, i) => (
              <motion.div key={g.title} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card
                  className="border-0 shadow-card hover:shadow-elevated transition-all cursor-pointer group"
                  onClick={() => navigate(`/help/${g.slug}`)}
                >
                  <CardContent className="p-5 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <g.icon className="w-6 h-6 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold group-hover:text-primary transition-colors">{g.title}</h3>
                      <p className="text-sm text-muted-foreground">{g.desc}</p>
                      <p className="text-xs text-primary mt-1">{g.articles} articles</p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default HelpCenter;
