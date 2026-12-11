// MIYASHI Restauration: types, labels and the cart shared by the directory, the restaurant page, the customer's orders,
// the restaurant space, the kitchen screen and the admin tab. Every meal is paid in the app (now, or at the end for a table), never in cash.
import { mrpc } from "@/lib/mobility";
import type { PageCfg } from "@/lib/pageThemes";

export const frpc = mrpc;

export type FoodKind = "restaurant" | "maquis" | "fast_food" | "cantine" | "bar_resto" | "patisserie" | "traiteur" | "street_food" | "food_truck" | "jus_glaces";
export type Mode = "sur_place" | "emporter" | "livraison";
export type OptionGroup = { name: string; required: boolean; max: number; choices: { label: string; price: number }[] };
export type Hours = Record<string, [string, string][]>; // "0" = Sunday … "6" = Saturday, local time

export type PlaceCard = {
  id: string; slug: string; name: string; kind: FoodKind; cuisines: string[]; city: string; district: string | null; country: string;
  logo_url: string | null; cover_url: string | null; rating: number; reviews_count: number; price_level: number; modes: Mode[]; is_open: boolean;
  prep_minutes: number; halal: boolean; hygiene_verified: boolean; loyalty_every: number | null; orders_count: number; takes_reservations: boolean;
  does_catering: boolean; min_price: number | null; specials_today: number; distance_km: number | null; delivery_radius_km: number; lat: number | null; lng: number | null;
};

export type MenuItem = {
  id: string; category_id: string | null; name: string; description: string | null; photo_url: string | null; price: number; options: OptionGroup[];
  tags: string[]; allergens: string[]; spicy: number; prep_minutes: number | null; on_now: boolean; available_days: number[] | null;
  available_from: string | null; available_to: string | null; left_today: number | null;
};
export type Special = {
  id: string; name: string; description: string | null; photo_url: string | null; price: number; old_price: number | null;
  kind: "plat_du_jour" | "anti_gaspi" | "promo"; left: number | null; available_from: string | null; available_to: string | null; options: OptionGroup[];
};
export type PlaceDetail = PlaceCard & {
  status: string; page?: PageCfg | null; description: string | null; address: string; landmark: string | null; photos: string[]; opening_hours: Hours; min_order: number;
  accepts_preorder: boolean; allow_pay_later: boolean; vehicle: string; wifi: boolean; parking: boolean; air_conditioned: boolean; terrace: boolean;
  tables_count: number; reservation_deposit: number; loyalty_value: number; paused: boolean; closed_until: string | null; closed_note: string | null;
  busy: boolean; today: string; local_time: string; categories: { id: string; name: string }[]; items: MenuItem[]; specials: Special[];
  week_plan: { weekday: number; name: string; price: number }[];
  passes: { id: string; name: string; description: string | null; meals: number; price: number; valid_days: number; meal_value: number }[];
  reviews: { rating: number; taste: number | null; speed: number | null; comment: string | null; reply: string | null; created_at: string; name: string | null }[];
  me: null | { following: boolean; loyalty: { stamps: number; rewards: number } | null; passes: { id: string; meals_left: number; meal_value: number; expires_at: string }[];
    deposit_credit: number; can_manage: boolean };
};

export type SpecialFeed = {
  id: string; name: string; description: string | null; photo_url: string | null; price: number; old_price: number | null; kind: Special["kind"]; left: number | null;
  available_from: string | null; available_to: string | null; distance_km: number | null;
  place: { id: string; slug: string; name: string; city: string; district: string | null; is_open: boolean; modes: Mode[]; logo_url: string | null };
};

export type OrderLine = { item_id: string | null; special_id: string | null; name: string; qty: number; unit_price: number; options: { group: string; label: string; price: number }[]; note: string | null };
export type OrderStatus = "placed" | "accepted" | "preparing" | "ready" | "delivering" | "completed" | "rejected" | "cancelled";
export type FoodOrder = {
  id: string; ref: string; place_id: string; customer_id: string; mode: Mode; table_label: string | null; scheduled_for: string | null; status: OrderStatus;
  payment_status: "held" | "due" | "released" | "refunded"; items: OrderLine[]; subtotal: number; reward_discount: number; deposit_discount: number; pass_value: number;
  delivery_fee: number; total_paid: number; note: string | null; delivery_address: string | null; delivery_instructions: string | null; pickup_code?: string;
  eta: string | null; accepted_at: string | null; ready_at: string | null; completed_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
  created_at: string; parcel_id: string | null; delivery_id: string | null;
};

export const KINDS: { value: FoodKind; label: string; emoji: string }[] = [
  { value: "restaurant", label: "Restaurant", emoji: "🍽️" }, { value: "maquis", label: "Maquis", emoji: "🍗" },
  { value: "fast_food", label: "Fast-food", emoji: "🍔" }, { value: "cantine", label: "Cantine", emoji: "🍛" },
  { value: "bar_resto", label: "Bar-restaurant", emoji: "🍻" }, { value: "patisserie", label: "Pâtisserie, boulangerie", emoji: "🥐" },
  { value: "traiteur", label: "Traiteur", emoji: "🎉" }, { value: "street_food", label: "Cuisine de rue", emoji: "🔥" },
  { value: "food_truck", label: "Food truck", emoji: "🚚" }, { value: "jus_glaces", label: "Jus, glaces, yaourts", emoji: "🥤" },
];
export const kindOf = (k: string) => KINDS.find((x) => x.value === k) ?? KINDS[0];

// Cuisines people search for in West and Central Africa (free text is also accepted).
export const CUISINES = ["Togolaise", "Béninoise", "Ivoirienne", "Sénégalaise", "Nigériane", "Ghanéenne", "Camerounaise", "Malienne", "Burkinabè",
  "Grillades", "Poisson braisé", "Poulet bicyclette", "Porc au four", "Attiéké", "Akoumé, pâte", "Foufou", "Riz", "Garba", "Alloco", "Soupes et sauces",
  "Fruits de mer", "Libanaise", "Chawarma", "Pizza", "Burgers", "Chinoise", "Indienne", "Européenne", "Végétarienne", "Petit-déjeuner", "Pâtisserie", "Jus naturels"];

export const MODES: { value: Mode; label: string; short: string; emoji: string }[] = [
  { value: "sur_place", label: "Sur place (à table)", short: "Sur place", emoji: "🍽️" },
  { value: "emporter", label: "À emporter", short: "À emporter", emoji: "🥡" },
  { value: "livraison", label: "Livraison", short: "Livraison", emoji: "🛵" },
];
export const modeLabel = (m: string) => MODES.find((x) => x.value === m)?.short ?? m;

export const TAGS: { value: string; label: string }[] = [
  { value: "maison", label: "Fait maison" }, { value: "populaire", label: "Populaire" }, { value: "nouveau", label: "Nouveau" },
  { value: "halal", label: "Halal" }, { value: "vegetarien", label: "Végétarien" }, { value: "vegan", label: "Vegan" }, { value: "sans_porc", label: "Sans porc" },
  { value: "sans_gluten", label: "Sans gluten" }, { value: "local", label: "Produits locaux" }, { value: "grillade", label: "Grillade" },
  { value: "petit_dej", label: "Petit-déjeuner" }, { value: "boisson_locale", label: "Boisson locale" },
];
export const tagLabel = (t: string) => TAGS.find((x) => x.value === t)?.label ?? t;

export const SPECIAL_KIND: Record<Special["kind"], { label: string; tone: string }> = {
  plat_du_jour: { label: "Plat du jour", tone: "bg-amber-700 text-white" },
  anti_gaspi: { label: "Anti-gaspi", tone: "bg-emerald-700 text-white" },
  promo: { label: "Promo", tone: "bg-rose-700 text-white" },
};

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: string }> = {
  placed: { label: "Envoyée au restaurant", tone: "bg-amber-100 text-amber-900" },
  accepted: { label: "Acceptée", tone: "bg-sky-100 text-sky-900" },
  preparing: { label: "En cuisine", tone: "bg-indigo-100 text-indigo-900" },
  ready: { label: "Prête", tone: "bg-emerald-100 text-emerald-900" },
  delivering: { label: "En route", tone: "bg-violet-100 text-violet-900" },
  completed: { label: "Terminée", tone: "bg-muted text-foreground" },
  rejected: { label: "Refusée", tone: "bg-rose-100 text-rose-900" },
  cancelled: { label: "Annulée", tone: "bg-rose-100 text-rose-900" },
};
export const ACTIVE_ORDER: OrderStatus[] = ["placed", "accepted", "preparing", "ready", "delivering"];

export const RES_STATUS: Record<string, string> = { requested: "En attente", confirmed: "Confirmée", declined: "Refusée", cancelled: "Annulée", seated: "Installé", no_show: "Absent", expired: "Expirée" };
export const CATERING_STATUS: Record<string, string> = { sent: "Demande envoyée", quoted: "Devis reçu", declined: "Refusée", paid: "Payé (argent gardé)", done: "Terminé",
  cancelled: "Annulée", disputed: "Litige en cours", refunded: "Remboursé" };
export const STAFF_ROLES: Record<string, string> = { owner: "Propriétaire", manager: "Gérant", cashier: "Caisse", kitchen: "Cuisine", waiter: "Serveur" };
export const EVENT_TYPES = ["Mariage", "Baptême", "Anniversaire", "Funérailles", "Séminaire", "Fête d'entreprise", "Communion", "Dot", "Autre"];

export const DAY_NAMES = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
export const priceLevel = (n: number) => "F".repeat(Math.max(1, Math.min(3, n)));

/** "08:00–15:00, 18:00–23:00" for one weekday, or "Fermé". */
export const hoursText = (h: Hours | null | undefined, day: number) => {
  const r = h?.[String(day)] ?? [];
  return r.length ? r.map(([a, b]) => `${a}–${b}`).join(", ") : "Fermé";
};

/** Local time from the restaurant's offset: the sub-region is GMT (Lomé, Abidjan, Dakar…) or GMT+1 (Cotonou, Lagos, Douala…). */
export const GMT1 = ["BJ", "NG", "NE", "CM", "TD", "CF", "GA", "CG", "CD", "GQ", "AO"];

// ---- Cart (kept in the browser per restaurant, so a dropped connection does not lose it) ----
export type CartLine = { key: string; item_id?: string; special_id?: string; name: string; unit: number; qty: number; options: { group: string; label: string }[]; note?: string };

const cartKey = (placeId: string) => `miyashi-food-cart:${placeId}`;
export function loadCart(placeId: string): CartLine[] {
  try { const v = JSON.parse(localStorage.getItem(cartKey(placeId)) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveCart(placeId: string, lines: CartLine[]) {
  try { if (lines.length) localStorage.setItem(cartKey(placeId), JSON.stringify(lines)); else localStorage.removeItem(cartKey(placeId)); } catch { /* private mode */ }
}
export const lineKey = (id: string, options: { group: string; label: string }[], note?: string) =>
  `${id}|${options.map((o) => `${o.group}:${o.label}`).sort().join(",")}|${note ?? ""}`;
export const cartTotal = (lines: CartLine[]) => lines.reduce((s, l) => s + l.unit * l.qty, 0);
export const cartCount = (lines: CartLine[]) => lines.reduce((s, l) => s + l.qty, 0);
export const toOrderItems = (lines: CartLine[]) =>
  lines.map((l) => ({ ...(l.special_id ? { special_id: l.special_id } : { item_id: l.item_id }), qty: l.qty, options: l.options, note: l.note || undefined }));

/** Price of one unit with the chosen options. */
export function unitPrice(base: number, groups: OptionGroup[], picked: { group: string; label: string }[]) {
  return picked.reduce((s, p) => s + (groups.find((g) => g.name === p.group)?.choices.find((c) => c.label === p.label)?.price ?? 0), base);
}

/** "dans 12 min" / "il y a 3 min" for the kitchen board. */
export function minutesFrom(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - now) / 60000);
}
