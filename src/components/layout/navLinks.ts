// The app's universes, shared by the public header (menu "Univers"), the mobile menu and the footer.
import { Briefcase, Building2, CarFront, Newspaper, Package, ShoppingBag, UtensilsCrossed, Wrench } from "lucide-react";

export const UNIVERSE_LINKS = [
  { label: "Marché", href: "/marketplace", icon: ShoppingBag, text: "Produits, boutiques vérifiées, livraison" },
  { label: "Restaurants", href: "/restaurants", icon: UtensilsCrossed, text: "Plats du jour, commande à table ou livrée" },
  { label: "Transport", href: "/transport", icon: CarFront, text: "Zem, taxi, location avec ou sans chauffeur" },
  { label: "Immobilier", href: "/immobilier", icon: Building2, text: "Louer, acheter, séjourner en confiance" },
  { label: "Services", href: "/services", icon: Wrench, text: "Artisans et pros, devis et rendez-vous" },
  { label: "Colis", href: "/expedier", icon: Package, text: "Envoyer et suivre un colis" },
  { label: "Emplois et freelance", href: "/freelance", icon: Briefcase, text: "Offres, missions, talents et recruteurs" },
  { label: "Actus", href: "/feed", icon: Newspaper, text: "Nouveautés et meilleurs du marché" },
] as const;
