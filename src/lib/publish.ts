// What a person may offer on the market, from the spaces they hold. Buying, ordering, booking and sending are open
// to every account; publishing is only for the matching space (a freelance applies but does not recruit, a simple
// account publishes nothing until it adds a space in « Gérer mes espaces »).

export const PRO_ROLES = ["seller", "provider", "freelance", "employer", "driver", "chauffeur", "restaurateur", "immobilier"] as const;
export const hasProSpace = (roles: readonly string[]) => roles.some((r) => (PRO_ROLES as readonly string[]).includes(r));

export type PublishAction = { role: string; label: string; hint: string; href: string; emoji: string };
const ACTIONS: PublishAction[] = [
  { role: "seller", label: "Un produit", hint: "Vendre un article", href: "/create?type=product", emoji: "📦" },
  { role: "provider", label: "Un service", hint: "Proposer une prestation", href: "/create?type=service", emoji: "🛠️" },
  { role: "employer", label: "Une offre d'emploi", hint: "Recruter, publier une mission", href: "/dashboard?espace=recruteur&onglet=offres&nouvelle=1", emoji: "💼" },
  { role: "chauffeur", label: "Un véhicule", hint: "Courses ou location", href: "/transport/conduire", emoji: "🚗" },
  { role: "restaurateur", label: "Un plat", hint: "Carte et plats du jour", href: "/restaurants/gestion?onglet=carte", emoji: "🍲" },
  { role: "immobilier", label: "Un bien", hint: "Louer ou vendre", href: "/immobilier/publier", emoji: "🏠" },
];

/** Publishing actions allowed by the person's spaces (none for a simple account, a driver or a freelance). */
export const publishActions = (roles: readonly string[]) => ACTIONS.filter((a) => roles.includes(a.role));
