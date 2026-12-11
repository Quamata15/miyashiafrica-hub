import { forwardRef, useState } from "react";
import { useInShell } from "@/components/layout/shell-context";
import { COUNTRIES, CITIES } from "../../../api/_places.js";
import { useT } from "@/lib/i18n";
import { BrandMark } from "@/components/brand/BrandMark";
import NewsletterForm from "./NewsletterForm";
import { Link } from "react-router-dom";
import { 
  ShoppingBag, Briefcase, Users, Mail, Phone, MapPin, 
  Facebook, Twitter, Instagram, Linkedin, Youtube, ArrowUpRight,
  Truck, Wallet, Heart, LayoutDashboard, Shield, HelpCircle,
  FileText, MessageSquare, Star, Download,
  Sparkles,
  Building2,
  UtensilsCrossed,
} from "lucide-react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { PHOTOS } from "@/lib/photos";
import { AISLE_PHOTOS } from "@/lib/aislePhotos";

const SiteFooter = forwardRef<HTMLElement>(function SiteFooter(_props, ref) {
  const { t } = useT();
  const { user } = useAuth();
  const sp = useSpaces();
  // Visitors see every door; signed-in users only the tools of their spaces.
  const show = (f: Parameters<typeof sp.can>[0]) => !user || sp.can(f);

  const exploreLinks = [
    { label: "Tous les produits", href: "/marketplace", icon: ShoppingBag },
    { label: "Services", href: "/services", icon: Briefcase },
    { label: "Freelance & Emploi", href: "/freelance", icon: Users },
    { label: "Actus et classements", href: "/feed", icon: Users },
    { label: "Expédier un colis", href: "/expedier", icon: Truck },
    { label: "Transport : zem, taxi, location", href: "/transport", icon: Truck },
    { label: "Immobilier : louer, acheter", href: "/immobilier", icon: Building2 },
    { label: "Restaurants et plats du jour", href: "/restaurants", icon: UtensilsCrossed },
    { label: "Conduire ou louer mes véhicules", href: "/transport/conduire", icon: Truck },
    { label: "Assistants IA", href: "/assistants", icon: Sparkles },
    { label: "Devenir livreur", href: "/driver-registration", icon: Truck },
    { label: "Devenir point relais", href: "/devenir-point-relais", icon: Truck },
    { label: "Créer ma page pro (formules)", href: "/formules", icon: Briefcase },
    { label: "Devenir agent terrain", href: "/agent", icon: Users },
    { label: "Liste de courses", href: "/courses", icon: ShoppingBag },
  ];

  const accountLinks = [
    { label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard },
    { label: "Mon Profil", href: "/profile" },
    { label: "Portefeuille", href: "/wallet", icon: Wallet },
    { label: "Mes Favoris", href: "/favorites", icon: Heart },
    { label: "Messages", href: "/messages", icon: MessageSquare },
    ...(show("boost") ? [{ label: "Booster", href: "/boost", icon: Star }] : []),
  ];

  const proLinks = [
    ...(show("publish") ? [{ label: "Créer une annonce", href: "/create" }] : []),
    ...(show("provide") ? [{ label: "Espace Prestataire", href: user ? "/dashboard?espace=prestataire" : "/auth", icon: Briefcase }] : []),
    ...(show("deliver") ? [{ label: "Espace Livreur", href: user ? "/dashboard?espace=livreur" : "/driver-registration", icon: Truck }] : []),
    ...(user ? [{ label: "Gérer mes espaces", href: "/dashboard?gerer=1" }] : []),
    { label: "Litiges", href: "/disputes", icon: Shield },
  ];

  const helpLinks = [
    { label: "Centre d'aide", href: "/help", icon: HelpCircle },
    { label: "FAQ", href: "/faq", icon: FileText },
    { label: "Nous contacter", href: "/contact", icon: Phone },
    { label: "Support", href: "/support", icon: MessageSquare },
    { label: "Conditions d'utilisation", href: "/terms", icon: FileText },
    { label: "Installer l'app", href: "/install", icon: Download },
  ];

  const socialLinks = [
    { icon: Facebook, href: "#", label: "Facebook" },
    { icon: Twitter, href: "#", label: "Twitter" },
    { icon: Instagram, href: "#", label: "Instagram" },
    { icon: Linkedin, href: "#", label: "LinkedIn" },
    { icon: Youtube, href: "#", label: "YouTube" },
  ];

  return (
    <footer className="bg-gradient-dark text-white relative overflow-hidden border-t border-white/10">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-5">
        <div className="absolute top-0 left-0 w-96 h-96 bg-primary rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
        <div className="absolute bottom-0 right-0 w-96 h-96 bg-secondary rounded-full blur-3xl translate-x-1/2 translate-y-1/2" />
      </div>

      {/* Newsletter Section */}
      <div className="relative border-b border-white/10">
        <div className="container py-6 md:py-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-6">
            <div>
              <h3 className="text-lg md:text-xl font-display font-bold mb-1">
                Restez informé des dernières offres
              </h3>
              <p className="text-sm text-white/70">
                Inscrivez-vous à notre newsletter pour recevoir les meilleures opportunités.
              </p>
            </div>
            <NewsletterForm />
          </div>
        </div>
      </div>

      <div className="container py-8 md:py-10 relative">
        <div className={`grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-6 lg:gap-10 ${user ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
          {/* Brand */}
          <div className="col-span-2 md:col-span-3 lg:col-span-2">
            <Link to="/" className="flex items-center gap-2 mb-3">
              <BrandMark className="w-10 h-10" />
              <span className="font-display font-bold text-2xl">MIYASHI</span>
            </Link>
            <p className="text-white/70 text-sm mb-3 max-w-xs leading-relaxed">
              La marketplace africaine qui connecte acheteurs, vendeurs, prestataires et freelances dans un écosystème dynamique et innovant.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm lg:flex-col lg:gap-2">
              <motion.a 
                href="mailto:contact@miyashi.africa"
                className="flex items-center gap-2 text-white/70 hover:text-primary transition-colors group"
                whileHover={{ x: 5 }}
              >
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                  <Mail className="w-4 h-4" />
                </div>
                <span>contact@miyashi.africa</span>
              </motion.a>
              <motion.a 
                href="tel:+22897095685"
                className="flex items-center gap-2 text-white/70 hover:text-primary transition-colors group"
                whileHover={{ x: 5 }}
              >
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                  <Phone className="w-4 h-4" />
                </div>
                <span>+228 97 09 56 85</span>
              </motion.a>
              <motion.div 
                className="flex items-center gap-2 text-white/70 group"
                whileHover={{ x: 5 }}
              >
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <span>Lomé, Togo</span>
              </motion.div>
            </div>

            {/* Social Links */}
            <div className="flex items-center gap-2 mt-4">
              {socialLinks.map((social) => (
                <motion.a
                  key={social.label}
                  href={social.href}
                  whileHover={{ scale: 1.1, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-all"
                  aria-label={social.label}
                >
                  <social.icon className="w-4 h-4" />
                </motion.a>
              ))}
            </div>
          </div>

          {/* Explorer */}
          <FooterColumn title="Explorer" icon={ShoppingBag} links={exploreLinks} />

          {/* Mon Compte — only when logged in */}
          {user ? (
            <FooterColumn title="Mon Compte" icon={LayoutDashboard} links={accountLinks} />
          ) : (
            <div>
              <h4 className="font-display font-semibold mb-3 flex items-center gap-2">
                <LayoutDashboard className="w-4 h-4 text-primary" />
                Commencer
              </h4>
              <ul className="space-y-2">
                <li>
                  <Link to="/auth" className="text-sm text-white/70 hover:text-primary transition-colors inline-flex items-center gap-1 group">
                    Se connecter
                    <ArrowUpRight className="w-3 h-3 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                  </Link>
                </li>
                <li>
                  <Link to="/auth" className="text-sm text-white/70 hover:text-primary transition-colors inline-flex items-center gap-1 group">
                    Créer un compte
                    <ArrowUpRight className="w-3 h-3 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                  </Link>
                </li>
                <li>
                  <Link to="/driver-registration" className="text-sm text-white/70 hover:text-primary transition-colors inline-flex items-center gap-1 group">
                    Devenir livreur
                    <ArrowUpRight className="w-3 h-3 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                  </Link>
                </li>
              </ul>
            </div>
          )}

          {/* Espaces Pro — only when logged in */}
          {user ? (
            <FooterColumn title="Espaces Pro" icon={Briefcase} links={proLinks} />
          ) : (
            <FooterColumn title="Aide & Support" icon={HelpCircle} links={helpLinks} />
          )}

          {/* Aide — always visible, but only if user is logged in (otherwise shown above) */}
          {user && (
            <FooterColumn title="Aide & Support" icon={HelpCircle} links={helpLinks} />
          )}
        </div>

        {/* Local markets: internal links for visitors and search engines */}
        <nav aria-label="Le marché près de chez vous" className="mt-8 pt-5 border-t border-white/10">
          <p className="mb-2 text-sm font-display font-semibold">Le marché près de chez vous</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/55">
            {COUNTRIES.map((c) => <Link key={c.slug} to={`/marche/${c.slug}`} className="hover:text-primary">Acheter {c.in}</Link>)}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/45">
            {["lome", "kara", "kpalime", "cotonou", "abidjan", "dakar", "accra", "ouagadougou", "bamako", "niamey", "conakry", "lagos"].map((k) => (
              <Link key={k} to={`/marche/${k}`} className="hover:text-primary">{CITIES[k].name}</Link>
            ))}
            {[["mode-textile", "Pagnes et mode"], ["electronique", "Téléphones et électronique"], ["alimentation", "Vivres"], ["artisanat", "Artisanat"], ["beaute-sante", "Beauté"], ["vehicules", "Pièces moto et auto"]].map(([slug, label]) => (
              <Link key={slug} to={`/marche/lome/${slug}`} className="hover:text-primary">{label} à Lomé</Link>
            ))}
          </div>
        </nav>

        {/* Bottom */}
        <div className="mt-6 pt-5 border-t border-white/10 flex flex-col md:flex-row justify-between items-center gap-3">
          <div className="text-center md:text-left">
            <p className="text-sm text-white/50">
              © 2026 MIYASHI by ASHIZAN Group. Tous droits réservés.
            </p>
            <PhotoCredits />
          </div>
          <div className="flex items-center gap-x-5 gap-y-2 flex-wrap justify-center">
            <Link to="/terms" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Conditions d'utilisation")}
            </Link>
            <Link to="/confidentialite" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Politique de confidentialité")}
            </Link>
            <Link to="/donnees/registre" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Registre des traitements")}
            </Link>
            <Link to="/confidentialite#editeur" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Mentions légales")}
            </Link>
            <Link to="/confiance" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Confiance et sécurité")}
            </Link>
            <Link to="/status" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("État du service")}
            </Link>
            <Link to="/confidentialite#cookies" className="text-sm text-white/50 hover:text-primary transition-colors">
              {t("Préférences et cookies")}
            </Link>
            <Link to="/install" className="text-sm text-white/50 hover:text-primary transition-colors flex items-center gap-1">
              <Download className="w-3 h-3" /> Installer l'app
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
});

const FooterColumn = ({ title, icon: Icon, links }: {
  title: string;
  icon: React.ElementType;
  links: { label: string; href: string; icon?: React.ElementType }[];
}) => {
  const { t } = useT();
  return (
  <div>
    <h4 className="font-display font-semibold mb-3 flex items-center gap-2">
      <Icon className="w-4 h-4 text-primary" />
      {t(title)}
    </h4>
    <ul className="space-y-2">
      {links.map((link) => (
        <li key={link.href}>
          <Link
            to={link.href}
            className="text-sm text-white/70 hover:text-primary transition-colors inline-flex items-center gap-1 group"
          >
            {t(link.label)}
            <ArrowUpRight className="w-3 h-3 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
          </Link>
        </li>
      ))}
    </ul>
  </div>
  );
};


// Every Unsplash photographer whose work appears on the site, once each.
const PHOTOGRAPHERS = (() => {
  const seen = new Map<string, { author: string; profile: string }>();
  [...Object.values(PHOTOS), ...Object.values(AISLE_PHOTOS).flat()].forEach((p) => { if (!seen.has(p.profile)) seen.set(p.profile, { author: p.author, profile: p.profile }); });
  return [...seen.values()];
})();

function PhotoCredits() {
  const [all, setAll] = useState(false);
  const shown = all ? PHOTOGRAPHERS : PHOTOGRAPHERS.slice(0, 12);
  return (
    <p className="text-xs text-white/35 mt-1 max-w-3xl">
      Photos :{" "}
      {shown.map((p, i) => (
        <span key={p.profile}>
          <a href={`${p.profile}?utm_source=miyashi&utm_medium=referral`} target="_blank" rel="noreferrer" className="hover:text-white/70 underline-offset-2 hover:underline">{p.author}</a>
          {i < shown.length - 1 ? ", " : ""}
        </span>
      ))}
      {!all && PHOTOGRAPHERS.length > shown.length && (
        <> … <button type="button" onClick={() => setAll(true)} className="underline hover:text-white/70">et {PHOTOGRAPHERS.length - shown.length} autres</button></>
      )}{" "}
      sur{" "}
      <a href="https://unsplash.com/?utm_source=miyashi&utm_medium=referral" target="_blank" rel="noreferrer" className="hover:text-white/70 hover:underline">Unsplash</a>
    </p>
  );
}

/** Inside the signed-in app console, its own menu replaces the site footer. */
const Footer = forwardRef<HTMLElement>(function Footer(props, ref) {
  return useInShell() ? null : <SiteFooter {...props} ref={ref} />;
});

export default Footer;
