// The market at a glance: every sector of MIYASHI with its aisles (categories), for the /marche hub and the
// sector bar on top of each universe page. Everything is open to every account: buying, ordering, booking,
// renting and sending need no space. Spaces are only for those who offer something.
import { ShoppingBag, UtensilsCrossed, CarFront, Building2, Wrench, Briefcase, Package } from "lucide-react";
import type { PHOTOS } from "@/lib/photos";

export type Aisle = { label: string; href: string };
export type Sector = {
  key: string; label: string; short: string; hint: string; href: string; icon: React.ElementType<{ className?: string }>;
  photo: keyof typeof PHOTOS; match: RegExp; aisles: Aisle[];
};

const cat = (base: string, slug: string, label: string): Aisle => ({ label, href: `${base}?categorie=${slug}` });

export const SECTORS: Sector[] = [
  { key: "produits", label: "Produits", short: "Produits", hint: "Mode, alimentation, électronique, maison…", href: "/marketplace", icon: ShoppingBag, photo: "treichville",
    match: /^\/(marketplace|product\/|b\/|boutique\/)/,
    aisles: [cat("/marketplace", "alimentation", "Alimentation"), cat("/marketplace", "mode-textile", "Mode et textile"), cat("/marketplace", "electronique", "Électronique"),
      cat("/marketplace", "beaute-sante", "Beauté et santé"), cat("/marketplace", "maison-deco", "Maison et déco"), cat("/marketplace", "agriculture", "Agriculture"),
      cat("/marketplace", "artisanat", "Artisanat"), cat("/marketplace", "vehicules", "Véhicules")] },
  { key: "restaurants", label: "Restaurants et plats", short: "Manger", hint: "Plats du jour, maquis, livraison de repas", href: "/restaurants", icon: UtensilsCrossed, photo: "jollofFish",
    match: /^\/restaurant/,
    aisles: [{ label: "Livraison de repas", href: "/restaurants?mode=livraison" }, { label: "À emporter", href: "/restaurants?mode=emporter" },
      { label: "Maquis", href: "/restaurants?kind=maquis" }, { label: "Fast-food", href: "/restaurants?kind=fast_food" }, { label: "Cuisine de rue", href: "/restaurants?kind=street_food" },
      { label: "Pâtisserie", href: "/restaurants?kind=patisserie" }, { label: "Traiteur", href: "/restaurants?kind=traiteur" }, { label: "Ouverts maintenant", href: "/restaurants?open_now=1" }] },
  { key: "transport", label: "Zem, taxi et location", short: "Transport", hint: "Une course en zem ou en taxi, une voiture à louer", href: "/transport", icon: CarFront, photo: "zemStreet",
    match: /^\/transport(?!\/(conduire|chauffeur|entreprise))/,
    aisles: [{ label: "Zem (moto-taxi)", href: "/transport" }, { label: "Taxi et voiture avec chauffeur", href: "/transport?onglet=car" },
      { label: "Location de véhicule", href: "/transport?onglet=rental" }, { label: "Mes trajets", href: "/transport/mes-trajets" }] },
  { key: "immobilier", label: "Logements et terrains", short: "Logement", hint: "Chambres, studios, maisons à louer ou à acheter", href: "/immobilier", icon: Building2, photo: "ibadanHomes",
    match: /^\/immobilier(?!\/(publier|gestion))/,
    aisles: [{ label: "À louer", href: "/immobilier?transaction=rent" }, { label: "À vendre", href: "/immobilier?transaction=sale" },
      { label: "Chambres", href: "/immobilier?types=room" }, { label: "Studios", href: "/immobilier?types=studio" }, { label: "Appartements", href: "/immobilier?types=apartment" },
      { label: "Maisons et villas", href: "/immobilier?types=house,villa" }, { label: "Terrains", href: "/immobilier?types=land" }, { label: "Bureaux et boutiques", href: "/immobilier?types=office,shop" }] },
  { key: "services", label: "Services", short: "Services", hint: "Coiffure, réparation, ménage, photo, formation…", href: "/services", icon: Wrench, photo: "tailors",
    match: /^\/(services|service\/)/,
    aisles: [cat("/services", "reparation", "Réparation"), cat("/services", "coiffure", "Coiffure et beauté"), cat("/services", "menage", "Ménage"),
      cat("/services", "evenementiel", "Événementiel"), cat("/services", "photo-video", "Photo et vidéo"), cat("/services", "formation", "Formation"),
      cat("/services", "graphisme", "Graphisme"), cat("/services", "marketing-digital", "Marketing digital"), cat("/services", "transport", "Déménagement, transport")] },
  { key: "emplois", label: "Emplois et missions", short: "Emplois", hint: "Offres d'emploi, missions, freelances", href: "/freelance", icon: Briefcase, photo: "laptopWoman",
    match: /^\/freelance/,
    aisles: [{ label: "Offres d'emploi et missions", href: "/freelance?onglet=offres" }, { label: "Trouver un freelance", href: "/freelance" }] },
  { key: "colis", label: "Colis et livraison", short: "Colis", hint: "Envoyer un colis, suivre une livraison", href: "/expedier", icon: Package, photo: "parcels",
    match: /^\/(expedier|expeditions|suivi\/)/,
    aisles: [{ label: "Envoyer un colis", href: "/expedier" }, { label: "Mes envois", href: "/expeditions" }] },
];

export const sectorOf = (pathname: string) => SECTORS.find((s) => s.match.test(pathname));
