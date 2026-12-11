// The nine spaces of the dashboard, their role and their tabs. A tab with `href` opens the space's
// own module page (restaurant, properties, vehicles) instead of a dashboard panel.
import { ShoppingBag, Store, Bike, Wrench, Laptop, Building2, BarChart3, Package, Truck, FileText, BookOpen, Megaphone, Zap, FolderDown, History, Map, Briefcase, Layers, Receipt, Users,
  ListChecks, UserCog, Search, CalendarClock, Bookmark, MessageSquareText, Building, CarFront, UtensilsCrossed, KeyRound, Palette, ChefHat, CalendarCheck, Car, Navigation, Home, PlusCircle, ClipboardList, UsersRound } from "lucide-react";
import type { SpaceKey } from "./guides";

export type AppRole = "buyer" | "seller" | "provider" | "freelance" | "employer" | "driver" | "chauffeur" | "restaurateur" | "immobilier";
export type TabDef = { key: string; label: string; icon: React.ElementType; href?: string };
export type SpaceDef = { key: SpaceKey; label: string; role: AppRole; icon: React.ElementType; tagline: string; description: string; activation: "always" | "role" | "driver"; tabs: TabDef[] };

const guide: TabDef = { key: "guide", label: "Guide", icon: BookOpen };

export const SPACES: SpaceDef[] = [
  { key: "acheteur", label: "Mes achats", role: "buyer", icon: ShoppingBag, activation: "always", tagline: "Acheter en toute confiance",
    description: "Commandes, suivi de livraison, paiement protégé, devis et factures reçus.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "commandes", label: "Commandes", icon: Package }, { key: "suivi", label: "Suivi livraison", icon: Truck }, { key: "factures", label: "Devis & factures", icon: FileText }, guide] },
  { key: "vendeur", label: "Vendeur", role: "seller", icon: Store, activation: "role", tagline: "Vendre dans toute l'Afrique de l'Ouest",
    description: "Boutique, produits et stock, commandes à expédier, promotions, boosts, documents comptables.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "commandes", label: "Commandes", icon: Package }, { key: "produits", label: "Produits", icon: Layers }, { key: "promotions", label: "Promotions", icon: Megaphone }, { key: "boosts", label: "Boosts", icon: Zap }, { key: "livreurs", label: "Mes livreurs", icon: UsersRound, href: "/mes-livreurs" }, { key: "documents", label: "Documents", icon: FolderDown }, guide] },
  { key: "livreur", label: "Livreur", role: "driver", icon: Bike, activation: "driver", tagline: "Livrer et gagner à chaque course",
    description: "Disponibilité, courses de votre zone, preuves de remise, gains et historique.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "livraisons", label: "Courses", icon: Truck }, { key: "historique", label: "Historique", icon: History }, { key: "carte", label: "Carte", icon: Map }, { key: "equipes", label: "Mes équipes", icon: UsersRound, href: "/mes-livreurs" }, guide] },
  { key: "prestataire", label: "Prestataire", role: "provider", icon: Wrench, activation: "role", tagline: "Vendre vos services",
    description: "Services, formules Basique/Standard/Premium, devis, factures, rendez-vous, clients, profil pro.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "services", label: "Services", icon: Briefcase }, { key: "formules", label: "Formules", icon: Layers }, { key: "factures", label: "Factures", icon: Receipt },
      { key: "clients", label: "Clients", icon: Users }, { key: "etapes", label: "Suivi des prestations", icon: ListChecks }, { key: "promotions", label: "Promotions", icon: Megaphone }, { key: "profil", label: "Profil pro", icon: UserCog }, guide] },
  { key: "freelance", label: "Freelance", role: "freelance", icon: Laptop, activation: "role", tagline: "Trouver missions et emplois",
    description: "Offres qui vous correspondent, candidatures suivies, entretiens vidéo et enregistrés, profil et CV.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "offres", label: "Offres pour vous", icon: Search }, { key: "candidatures", label: "Candidatures", icon: FileText }, { key: "entretiens", label: "Entretiens", icon: CalendarClock }, { key: "profil", label: "Profil & CV", icon: UserCog }, guide] },
  { key: "recruteur", label: "Recruteur", role: "employer", icon: Building2, activation: "role", tagline: "Recruter les bons talents",
    description: "Offres détaillées, tri des CV par correspondance, pipeline, entretiens vidéo et enregistrés avec rapport, vivier.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "offres", label: "Offres", icon: Briefcase }, { key: "pipeline", label: "Candidats", icon: Users }, { key: "entretiens", label: "Entretiens", icon: CalendarClock },
      { key: "vivier", label: "Vivier", icon: Bookmark }, { key: "modeles", label: "Messages types", icon: MessageSquareText }, { key: "entreprise", label: "Entreprise", icon: Building }, guide] },
  { key: "conducteur", label: "Conducteur", role: "chauffeur", icon: CarFront, activation: "role", tagline: "Courses, location de véhicules et agence",
    description: "Zem, taxi et voiture avec chauffeur, location avec ou sans chauffeur, documents, gains, et votre agence de location avec sa flotte.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "courses", label: "Courses et gains", icon: Navigation, href: "/transport/chauffeur" },
      { key: "vehicules", label: "Mes véhicules", icon: Car, href: "/transport/conduire" }, { key: "agence", label: "Agence de location", icon: Building, href: "/transport/entreprise" }, guide] },
  { key: "restaurateur", label: "Restaurateur", role: "restaurateur", icon: UtensilsCrossed, activation: "role", tagline: "Votre restaurant en ligne, de la carte à la cuisine",
    description: "Page à votre image, carte et prix, plats du jour, commandes à table, à emporter et livrées, réservations, traiteur et écran cuisine.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "page", label: "Ma page", icon: Palette, href: "/restaurants/gestion?onglet=page" },
      { key: "carte", label: "Carte et prix", icon: ClipboardList, href: "/restaurants/gestion?onglet=carte" }, { key: "commandes", label: "Commandes", icon: Package, href: "/restaurants/gestion?onglet=commandes" },
      { key: "cuisine", label: "Écran cuisine", icon: ChefHat, href: "/restaurants/cuisine" }, { key: "reservations", label: "Réservations", icon: CalendarCheck, href: "/restaurants/gestion?onglet=reservations" },
      { key: "livreurs", label: "Mes livreurs", icon: UsersRound, href: "/mes-livreurs" }, guide] },
  { key: "immobilier", label: "Immobilier", role: "immobilier", icon: KeyRound, activation: "role", tagline: "Louer, vendre et gérer vos biens",
    description: "Annonces détaillées, vitrine d'agence personnalisée, visites, dossiers des locataires, contrats, loyers et cautions payés dans l'app.",
    tabs: [{ key: "vue", label: "Vue d'ensemble", icon: BarChart3 }, { key: "publier", label: "Publier un bien", icon: PlusCircle, href: "/immobilier/publier" },
      { key: "biens", label: "Mes biens", icon: Home, href: "/immobilier/gestion?onglet=annonces" }, { key: "visites", label: "Visites", icon: CalendarClock, href: "/immobilier/gestion?onglet=visites" },
      { key: "contrats", label: "Contrats et loyers", icon: FileText, href: "/immobilier/gestion?onglet=contrats" }, { key: "page", label: "Ma vitrine", icon: Palette, href: "/immobilier/gestion?onglet=page" }, guide] },
];

export const spaceOf = (k: string | null | undefined) => SPACES.find((s) => s.key === k);

/** Spaces the user can open, from their roles. The buyer space is always there. */
export const availableSpaces = (roles: string[], isAdmin = false) => SPACES.filter((s) => isAdmin || s.activation === "always" || roles.includes(s.role));

/** Default space: the most "professional" role the user has. */
export const defaultSpace = (roles: string[]): SpaceKey => {
  for (const [role, space] of [["restaurateur", "restaurateur"], ["immobilier", "immobilier"], ["chauffeur", "conducteur"], ["employer", "recruteur"], ["driver", "livreur"],
    ["provider", "prestataire"], ["freelance", "freelance"], ["seller", "vendeur"]] as const) if (roles.includes(role)) return space;
  return "acheteur";
};
