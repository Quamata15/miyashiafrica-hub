// Which professional spaces go together. The database is the authority (role_conflicts, checked by
// check_role_rules); KNOWN_CONFLICTS mirrors it for visitors, who cannot read the rules before signing in.
// Synergies are advice only: pairs that earn more together, shown when choosing a space.
import type { ProRole, SpaceConflict } from "@/hooks/useSpaces";

export const PRO_ROLES: ProRole[] = ["seller", "provider", "restaurateur", "immobilier", "chauffeur", "driver", "employer", "freelance"];
export const SPACE_LIMIT = 4;

export const KNOWN_CONFLICTS: SpaceConflict[] = [
  { a: "freelance", b: "employer", reason: "on ne peut pas recruter et candidater avec le même compte : un recruteur verrait les candidatures de ses concurrents et pourrait répondre à ses propres offres" },
  { a: "seller", b: "freelance", reason: "un compte vendeur est une activité commerciale ; l'espace Freelance est réservé aux personnes qui cherchent des missions et des emplois" },
  { a: "restaurateur", b: "freelance", reason: "un restaurant est une activité commerciale ; l'espace Freelance est réservé aux personnes qui cherchent des missions et des emplois" },
  { a: "seller", b: "driver", reason: "qui vend ne livre pas : la preuve de remise du livreur libère le paiement du vendeur. Une boutique confie ses livraisons à ses propres livreurs inscrits sur MIYASHI" },
  { a: "restaurateur", b: "driver", reason: "qui vend ne livre pas : un restaurant confie ses livraisons à ses propres livreurs inscrits sur MIYASHI, ou aux livreurs disponibles" },
];

export type Synergy = { a: ProRole; b: ProRole; pitch: string };
export const SYNERGIES: Synergy[] = [
  { a: "driver", b: "chauffeur", pitch: "Même véhicule, deux revenus : des colis en journée, des passagers aux heures de pointe." },
  { a: "seller", b: "provider", pitch: "Vendez le produit et le service qui va avec : installation, retouche, réparation." },
  { a: "restaurateur", b: "seller", pitch: "Vendez vos sauces, épices et jus en bouteille dans toute la sous-région." },
  { a: "restaurateur", b: "provider", pitch: "Cuisinier à domicile, cours de cuisine, service traiteur sur devis." },
  { a: "restaurateur", b: "employer", pitch: "Recrutez serveurs, cuisiniers et caissiers avec le tri des CV." },
  { a: "immobilier", b: "provider", pitch: "Ménage, peinture, plomberie, déménagement : pour vos biens et vos locataires." },
  { a: "immobilier", b: "seller", pitch: "Meubles et électroménager pour équiper vos biens meublés." },
  { a: "immobilier", b: "employer", pitch: "Recrutez agents immobiliers et gardiens pour votre agence." },
  { a: "chauffeur", b: "employer", pitch: "Recrutez des chauffeurs pour votre agence de location." },
  { a: "freelance", b: "chauffeur", pitch: "Missions en ligne le jour, courses aux heures de pointe." },
  { a: "freelance", b: "driver", pitch: "Missions en ligne et livraisons quand vous êtes disponible." },
  { a: "seller", b: "employer", pitch: "Recrutez vendeurs et magasiniers pour votre boutique." },
];

const pair = (x: ProRole, y: ProRole) => (p: { a: ProRole; b: ProRole }) => (p.a === x && p.b === y) || (p.a === y && p.b === x);

export type Relation = "same" | "conflict" | "synergy" | "ok";
export function relation(x: ProRole, y: ProRole, conflicts: SpaceConflict[] = KNOWN_CONFLICTS): Relation {
  if (x === y) return "same";
  if (conflicts.some(pair(x, y))) return "conflict";
  if (SYNERGIES.some(pair(x, y))) return "synergy";
  return "ok";
}
export const conflictOf = (x: ProRole, y: ProRole, conflicts: SpaceConflict[] = KNOWN_CONFLICTS) => conflicts.find(pair(x, y));
export const synergyOf = (x: ProRole, y: ProRole) => SYNERGIES.find(pair(x, y));

/** Checks a chosen set of spaces: conflicts inside it, the limit, and the synergies it unlocks. */
export function checkCombo(roles: ProRole[], conflicts: SpaceConflict[] = KNOWN_CONFLICTS) {
  const clashes: SpaceConflict[] = [];
  const bonus: Synergy[] = [];
  roles.forEach((x, i) => roles.slice(i + 1).forEach((y) => {
    const c = conflictOf(x, y, conflicts); if (c) clashes.push(c);
    const s = synergyOf(x, y); if (s) bonus.push(s);
  }));
  return { clashes, bonus, overLimit: roles.length > SPACE_LIMIT, ok: !clashes.length && roles.length <= SPACE_LIMIT };
}

/** Spaces that can still be added to a set (compatible with all, under the limit). */
export const addable = (roles: ProRole[], conflicts: SpaceConflict[] = KNOWN_CONFLICTS) =>
  roles.length >= SPACE_LIMIT ? [] : PRO_ROLES.filter((r) => !roles.includes(r) && roles.every((x) => relation(x, r, conflicts) !== "conflict"));
