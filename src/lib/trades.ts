// Kinds of business a page can present, and what each one shows by default.
export const TRADES = {
  boutique: { label: "Boutique / commerce", hint: "Produits avec stock, livraison et retrait", noun: "produits" },
  restaurant: { label: "Restaurant / maquis", hint: "Menu par rubrique, temps de préparation, livraison", noun: "plats" },
  traiteur: { label: "Traiteur / événementiel", hint: "Devis pour vos événements, formules", noun: "formules" },
  pressing: { label: "Pressing / blanchisserie", hint: "Tickets de dépôt suivis par code", noun: "articles" },
  lavage: { label: "Lavage auto / moto", hint: "Créneaux et tickets", noun: "prestations" },
  hotel: { label: "Hôtel / maison d'hôtes", hint: "Chambres, disponibilités et réservations", noun: "chambres" },
  immobilier: { label: "Agence immobilière / propriétaire", hint: "Annonces location et vente, demandes de visite", noun: "annonces" },
  salon: { label: "Salon de coiffure / beauté", hint: "Rendez-vous et prestations", noun: "prestations" },
  artisan: { label: "Artisan (cordonnier, couture, réparation…)", hint: "Tickets de dépôt et devis", noun: "prestations" },
  freelance: { label: "Indépendant / télétravail", hint: "Services, devis et factures", noun: "services" },
  particulier: { label: "Particulier", hint: "Objets d'occasion vendus en sécurité", noun: "objets" },
  entreprise: { label: "Entreprise / grande boutique", hint: "Catalogue complet, équipe, statistiques", noun: "produits" },
} as const;
export type Trade = keyof typeof TRADES;
export const TRADE_KEYS = Object.keys(TRADES) as Trade[];
export const tradeLabel = (t?: string | null) => TRADES[(t ?? "boutique") as Trade]?.label ?? "Boutique";
/** Trades whose customers leave items at the counter (drop-off tickets). */
export const TICKET_TRADES: Trade[] = ["pressing", "lavage", "artisan"];

export type Section = {
  type: "about" | "gallery" | "faq" | "services" | "team" | "hours" | "map" | "reviews" | "cta";
  title?: string; text?: string; images?: string[]; items?: { label?: string; q?: string; a?: string }[];
};
export const SECTION_LABEL: Record<Section["type"], string> = {
  about: "À propos", gallery: "Galerie photos", faq: "Questions fréquentes", services: "Ce que nous proposons", team: "L'équipe",
  hours: "Horaires", map: "Plan d'accès", reviews: "Avis clients", cta: "Appel à l'action",
};

/** Starting sections for a new page, by trade. */
export function defaultSections(t: Trade): Section[] {
  const about: Section = { type: "about", title: "À propos", text: "" };
  switch (t) {
    case "restaurant": return [about, { type: "gallery", title: "Nos plats", images: [] }, { type: "hours" }, { type: "reviews" }];
    case "hotel": return [about, { type: "gallery", title: "L'établissement", images: [] }, { type: "faq", title: "Infos pratiques", items: [{ q: "Heure d'arrivée ?", a: "À partir de 14 h." }] }, { type: "map" }, { type: "reviews" }];
    case "pressing": case "lavage": case "artisan": return [about, { type: "services", title: "Tarifs", items: [{ label: "Exemple : chemise — 500 FCFA" }] }, { type: "hours" }, { type: "map" }];
    case "immobilier": return [about, { type: "faq", title: "Comment ça marche", items: [{ q: "Les visites sont-elles payantes ?", a: "Non, demandez une visite depuis l'annonce." }] }, { type: "reviews" }];
    default: return [about, { type: "hours" }, { type: "reviews" }];
  }
}
