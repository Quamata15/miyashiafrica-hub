import SEOHead from "@/components/SEOHead";
import { useAuth } from "@/hooks/useAuth";
import { Navigate, useLocation } from "react-router-dom";
import { Suspense, lazy, useEffect } from "react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import HeroSection from "@/components/home/HeroSection";
import CategoriesSection from "@/components/home/CategoriesSection";
import FeaturedSection from "@/components/home/FeaturedSection";
import StatsSection from "@/components/home/StatsSection";
import HowItWorksSection from "@/components/home/HowItWorksSection";
import CTASection from "@/components/home/CTASection";
import TrustSection from "@/components/home/TrustSection";
import { SiteBanners } from "@/components/home/SiteBanners";
import { Recommendations, RecentlyViewed } from "@/components/commerce/ProductTiles";
// Below the fold: loaded after the first paint so the first load stays light.
const UniversesSection = lazy(() => import("@/components/home/Universes").then((m) => ({ default: m.UniversesSection })));
const SpacesSection = lazy(() => import("@/components/home/Universes").then((m) => ({ default: m.SpacesSection })));
const StudioShowcase = lazy(() => import("@/components/home/Universes").then((m) => ({ default: m.StudioShowcase })));

const Index = () => {
  const { user, loading } = useAuth();
  const { hash } = useLocation();
  // Links such as "/#espaces" (header, footer) land on the section once the page has drawn.
  useEffect(() => {
    if (!hash) return;
    let tries = 0;
    const t = window.setInterval(() => {
      const el = document.getElementById(hash.slice(1));
      if (el || ++tries > 30) { window.clearInterval(t); el?.scrollIntoView({ behavior: "smooth" }); }
    }, 150);
    return () => window.clearInterval(t);
  }, [hash]);

  // Redirect logged-in users to dashboard
  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-gradient-warm">
      <SEOHead canonical="/" />
      <Header />
      <main>
        <HeroSection />
        <SiteBanners placement="home_top" />
        <StatsSection />
        <Suspense fallback={<div className="min-h-[600px]" />}><UniversesSection /></Suspense>
        <CategoriesSection />
        <FeaturedSection />
        <div className="container mx-auto px-4"><RecentlyViewed /><Recommendations title="Populaires en ce moment" /></div>
        <SiteBanners placement="home_middle" />
        <Suspense fallback={<div className="min-h-[900px]" />}><SpacesSection /><StudioShowcase /></Suspense>
        <HowItWorksSection />
        <CTASection />
        <TrustSection />
      </main>
      <Footer />
    </div>
  );
};

export default Index;
