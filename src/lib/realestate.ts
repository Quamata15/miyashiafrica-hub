// MIYASHI Immo: types and labels shared by the search, listing, publishing, tenant, owner/agency and admin pages.
// Every money step (entry, rent, deposit, stay, sale deposit) is paid in the app through escrow, never in cash.
import { mrpc } from "@/lib/mobility";

export const rrpc = mrpc;

export type Transaction = "rent" | "sale" | "short_stay";
export type PropertyType = "apartment" | "house" | "villa" | "studio" | "room" | "land" | "office" | "shop" | "warehouse" | "building";

export type ListingCard = {
  id: string; ref: string; transaction: Transaction; property_type: PropertyType; title: string; city: string; district: string; country: string;
  price: number; price_period: "month" | "night" | "week" | "total"; negotiable: boolean; surface_m2: number | null; land_m2: number | null;
  rooms: number | null; bedrooms: number | null; bathrooms: number | null; furnished: "unfurnished" | "semi" | "furnished";
  photo: string | null; photos_count: number; docs_verified: boolean; boosted: boolean; published_at: string | null; status: string;
  lat: number | null; lng: number | null; agency: { name: string; slug: string; logo_url: string | null } | null; owner_verified: boolean;
};

export type ListingDetail = ListingCard & {
  found: boolean; description: string; landmark: string | null; photos: string[]; video_url: string | null; floor_plan_url: string | null;
  charges_monthly: number; deposit_months: number; advance_months: number; agency_fee: number; floor: number | null; total_floors: number | null;
  year_built: number | null; condition: string; amenities: string[]; title_document: string | null; available_from: string | null;
  min_stay_nights: number | null; max_guests: number | null; views: number; expires_at: string | null; entry_total: number | null;
  price_m2: number | null; market_median: number | null;
  host: { first_name: string | null; kind: "agency" | "owner"; since: string | null; listings: number; deals: number };
  documents: string[]; can_manage: boolean; is_favorite: boolean; favorites: number;
  my_visit: { id: string; at: string; status: string; proposed_at: string | null } | null;
  my_application: { id: string; status: string; kind: string } | null;
  my_deal: { id: string; ref: string; status: string } | null;
  booked: { start: string; end: string }[] | null; similar: ListingCard[];
};

export type Inspection = { id: string; phase: "move_in" | "move_out"; rooms: { name: string; state: string }[]; meters: Record<string, string>; keys_count: number | null;
  photos: string[]; remarks: string | null; tenant_ok: boolean | null; tenant_note: string | null; tenant_at: string | null; created_at: string };

export type Deal = {
  id: string; ref: string; listing_id: string; kind: "lease" | "stay" | "sale"; tenant_id: string; host_id: string; start_date: string; end_date: string | null;
  monthly_rent: number; deposit_amount: number; advance_months: number; advance_amount: number; fee_amount: number; stay_amount: number;
  sale_price: number; sale_deposit: number; commission_pct: number; status: DealStatus; escrow_held: number; deposit_held: number;
  paid_at: string | null; keys_at: string | null; next_rent_due: string | null; notice_end_date: string | null; deposit_withheld: number | null; deposit_invoice_path?: string | null; deposit_invoice_amount?: number | null;
  withheld_reason: string | null; dispute_reason: string | null; resolution: string | null; tenant_done: boolean; host_done: boolean;
  role: "tenant" | "host" | "staff"; listing: ListingCard & { landmark: string | null }; tenant_name: string | null; host_name: string | null; to_pay: number;
  rents: { period: string; amount: number; paid_at: string }[]; inspections: Inspection[];
};
export type DealStatus = "awaiting_payment" | "paid" | "active" | "ending" | "completed" | "cancelled" | "disputed";

export const TRANSACTIONS: { value: Transaction; label: string; short: string }[] = [
  { value: "rent", label: "Location (au mois)", short: "Louer" },
  { value: "sale", label: "Vente", short: "Acheter" },
  { value: "short_stay", label: "Courte durée (nuit, semaine)", short: "Séjour" },
];

export const TYPES: { value: PropertyType; label: string }[] = [
  { value: "apartment", label: "Appartement" }, { value: "house", label: "Maison" }, { value: "villa", label: "Villa" },
  { value: "studio", label: "Studio" }, { value: "room", label: "Chambre" }, { value: "land", label: "Terrain" },
  { value: "office", label: "Bureau" }, { value: "shop", label: "Boutique / magasin" }, { value: "warehouse", label: "Entrepôt" },
  { value: "building", label: "Immeuble" },
];
export const typeLabel = (t: string) => TYPES.find((x) => x.value === t)?.label ?? t;

export const FURNISHED: Record<string, string> = { unfurnished: "Non meublé", semi: "Semi-meublé", furnished: "Meublé" };
export const CONDITION: Record<string, string> = { new: "Neuf", good: "Bon état", to_renovate: "À rénover", under_construction: "En construction" };

export const AMENITIES: { value: string; label: string; group: string }[] = [
  { value: "eau_courante", label: "Eau courante", group: "Eau et énergie" }, { value: "forage", label: "Forage", group: "Eau et énergie" },
  { value: "chateau_eau", label: "Château d'eau", group: "Eau et énergie" }, { value: "electricite", label: "Électricité", group: "Eau et énergie" },
  { value: "compteur_prepaye", label: "Compteur prépayé", group: "Eau et énergie" }, { value: "groupe_electrogene", label: "Groupe électrogène", group: "Eau et énergie" },
  { value: "solaire", label: "Panneaux solaires", group: "Eau et énergie" },
  { value: "climatisation", label: "Climatisation", group: "Intérieur" }, { value: "ventilateurs", label: "Ventilateurs", group: "Intérieur" },
  { value: "cuisine_equipee", label: "Cuisine équipée", group: "Intérieur" }, { value: "placards", label: "Placards", group: "Intérieur" },
  { value: "carrelage", label: "Carrelage", group: "Intérieur" }, { value: "plafond", label: "Faux plafond", group: "Intérieur" },
  { value: "douche_interne", label: "Douche interne", group: "Intérieur" }, { value: "wc_interne", label: "WC interne", group: "Intérieur" },
  { value: "meuble", label: "Meubles", group: "Intérieur" }, { value: "internet", label: "Internet / wifi", group: "Intérieur" },
  { value: "balcon", label: "Balcon", group: "Extérieur" }, { value: "terrasse", label: "Terrasse", group: "Extérieur" }, { value: "jardin", label: "Jardin", group: "Extérieur" },
  { value: "piscine", label: "Piscine", group: "Extérieur" }, { value: "parking", label: "Parking", group: "Extérieur" }, { value: "garage", label: "Garage", group: "Extérieur" },
  { value: "dependance", label: "Dépendance", group: "Extérieur" }, { value: "buanderie", label: "Buanderie", group: "Extérieur" },
  { value: "cloture", label: "Clôture", group: "Sécurité" }, { value: "portail", label: "Portail", group: "Sécurité" }, { value: "gardien", label: "Gardien", group: "Sécurité" },
  { value: "videosurveillance", label: "Vidéosurveillance", group: "Sécurité" }, { value: "ascenseur", label: "Ascenseur", group: "Sécurité" },
  { value: "route_bitumee", label: "Route bitumée", group: "Quartier" }, { value: "proche_ecole", label: "Près d'une école", group: "Quartier" },
  { value: "proche_marche", label: "Près d'un marché", group: "Quartier" }, { value: "proche_hopital", label: "Près d'un hôpital", group: "Quartier" },
];
export const amenityLabel = (a: string) => AMENITIES.find((x) => x.value === a)?.label ?? a;

export const DOC_TYPES: Record<string, string> = {
  titre_foncier: "Titre foncier", permis_habiter: "Permis d'habiter", logement: "Attestation de logement", convention: "Convention de vente",
  attestation_vente: "Attestation de vente", bail: "Bail", mandat: "Mandat de l'agence", identite: "Pièce d'identité du propriétaire", autre: "Autre document",
};

export const REPORT_REASONS: Record<string, string> = {
  arnaque: "Arnaque ou faux bien", demande_argent_hors_app: "Demande d'argent hors de l'app ou en espèces", deja_loue: "Déjà loué ou vendu",
  prix_faux: "Prix faux", photos_fausses: "Photos qui ne correspondent pas", doublon: "Annonce en double", contenu_interdit: "Contenu interdit", autre: "Autre",
};

export const LISTING_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: "Brouillon", tone: "bg-muted text-muted-foreground" },
  pending: { label: "En vérification", tone: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  published: { label: "En ligne", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  rejected: { label: "Refusée", tone: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" },
  paused: { label: "En pause", tone: "bg-muted text-muted-foreground" },
  rented: { label: "Louée", tone: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  sold: { label: "Vendue", tone: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  expired: { label: "Expirée", tone: "bg-muted text-muted-foreground" },
  archived: { label: "Archivée", tone: "bg-muted text-muted-foreground" },
};

export const DEAL_STATUS: Record<DealStatus, string> = {
  awaiting_payment: "À payer dans l'app", paid: "Payé, en séquestre", active: "En cours", ending: "Fin en cours",
  completed: "Terminé", cancelled: "Annulé", disputed: "Litige en cours",
};
export const DEAL_KIND: Record<Deal["kind"], string> = { lease: "Bail", stay: "Séjour", sale: "Achat" };

export const VISIT_STATUS: Record<string, string> = {
  requested: "Demandée", confirmed: "Confirmée", declined: "Refusée", cancelled: "Annulée", done: "Effectuée", no_show: "Manquée",
};
export const APP_STATUS: Record<string, string> = { submitted: "Envoyée", accepted: "Acceptée", declined: "Non retenue", withdrawn: "Retirée", expired: "Close" };

export const periodLabel = (p: string) => (p === "month" ? "/ mois" : p === "night" ? "/ nuit" : p === "week" ? "/ semaine" : "");

/** Short facts line: "3 pièces · 2 ch. · 85 m²". */
export function facts(l: Pick<ListingCard, "rooms" | "bedrooms" | "bathrooms" | "surface_m2" | "land_m2">) {
  return [l.rooms ? `${l.rooms} pièce${l.rooms > 1 ? "s" : ""}` : null, l.bedrooms ? `${l.bedrooms} ch.` : null,
    l.bathrooms ? `${l.bathrooms} sdb` : null, l.surface_m2 ? `${l.surface_m2} m²` : null, l.land_m2 ? `terrain ${l.land_m2} m²` : null].filter(Boolean).join(" · ");
}

/** Amount the tenant pays in the app to enter (lease) / to book (stay) / as sale deposit. */
export function entryBreakdown(l: Pick<ListingDetail, "transaction" | "price" | "deposit_months" | "advance_months" | "agency_fee">) {
  if (l.transaction !== "rent") return [];
  return [
    { label: `Avance (${l.advance_months} mois)`, amount: l.price * l.advance_months, note: "versée au propriétaire à la remise des clés" },
    { label: `Caution (${l.deposit_months} mois)`, amount: l.price * l.deposit_months, note: "bloquée par MIYASHI, rendue à la sortie" },
    { label: "Frais d'agence", amount: l.agency_fee, note: "versés à l'agence à la remise des clés" },
  ].filter((x) => x.amount > 0);
}

export const mapsLink = (lat: number | null, lng: number | null) => (lat != null && lng != null ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}` : null);
