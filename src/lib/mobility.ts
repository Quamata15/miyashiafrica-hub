// MIYASHI Transport: moto-taxis (zems), car rides, vehicle rental with or without driver.
// Every action goes through database functions (prices, money held, checks are done on the server).
import { supabase } from "@/integrations/supabase/client";

export type MobilityKind = "zem" | "car" | "rental";
export type PaymentMode = "cash" | "wallet" | "company";
export type TripStatus = "open" | "requested" | "accepted" | "arrived" | "in_progress" | "completed" | "cancelled" | "expired" | "declined" | "disputed";

export type Vehicle = {
  id: string; kind: MobilityKind; operator: "individual" | "company"; company_name: string | null; owner_name?: string;
  make: string; model: string | null; color: string | null; year: number | null; seats: number; photo_url: string | null;
  city: string; country: string; with_driver: boolean; self_drive: boolean;
  price_per_hour: number | null; price_per_day: number | null; price_per_day_driver: number | null; deposit: number;
  out_of_city: boolean; description: string | null; rating: number; ratings_count: number; trips: number;
  price_per_week?: number | null; price_per_month?: number | null;
  verified?: boolean; docs_verified?: boolean; plate?: string | null; available_now?: boolean; km?: number | null;
  // owner view only
  status?: "pending" | "approved" | "rejected" | "suspended"; review_note?: string | null; is_available?: boolean; seen_at?: string | null;
  assigned_from?: string | null; driver_name?: string | null;
};

export type Quote = {
  kind: MobilityKind; service: string; distance_km: number | null; price: number; deposit: number; hours: number | null; days: number | null;
  commission_pct: number | null; minutes: number | null; payment: "cash" | "wallet" | "cash_or_wallet"; rate?: "hour" | "day" | "week" | "month" | null;
  pickup: { lat: number; lng: number } | null; dropoff: { lat: number; lng: number } | null;
};

export type TripSummary = {
  id: string; code: string; kind: MobilityKind; service: string; status: TripStatus; pickup_address: string; dropoff_address: string | null;
  start_at: string; end_at: string | null; price: number; deposit: number; payment_mode: PaymentMode; rating?: number | null; created_at?: string;
  vehicle?: { make: string; model: string | null; photo_url: string | null } | null;
};

export type Trip = TripSummary & {
  role: "rider" | "provider" | "admin"; scope: "city" | "out_of_city"; with_driver: boolean; passengers: number; note: string | null;
  hours: number | null; days: number | null; distance_km: number | null; commission: number; commission_pct: number;
  amount_held: number; deposit_held: number; cancel_reason: string | null; dispute_reason: string | null; resolution: string | null;
  pickup_lat: number | null; pickup_lng: number | null; dropoff_lat: number | null; dropoff_lng: number | null;
  accepted_at: string | null; arrived_at: string | null; started_at: string | null; completed_at: string | null; expires_at: string | null;
  review: string | null; rider_name: string; promo_discount?: number;
  rider_rating?: number | null; rider_review?: string | null; rider_score?: { rating: number; count: number } | null; sos_open?: boolean;
  provider: { name: string; photo_url: string | null; verified: boolean } | null;
  vehicle: Vehicle | null;
  provider_position: { lat: number; lng: number; seen_at: string } | null;
  km_to_pickup: number | null;
  messages: { mine: boolean; body: string; at: string }[];
};

export type OpenRequest = {
  id: string; code: string; kind: MobilityKind; service: string; pickup_address: string; dropoff_address: string | null; start_at: string;
  hours: number | null; passengers: number; note: string | null; distance_km: number | null; price: number; payment_mode: PaymentMode;
  commission_pct: number; rider_name: string; vehicle_id: string; km_to_pickup: number | null; rider_rating?: number | null; rider_ratings?: number;
};

export type Job = {
  id: string; code: string; kind: MobilityKind; service: string; status: TripStatus; pickup_address: string; dropoff_address: string | null;
  start_at: string; end_at: string | null; price: number; payment_mode: PaymentMode; with_driver: boolean; scope: string; deposit: number;
  rider_name: string; pickup_lat: number | null; pickup_lng: number | null; dropoff_lat: number | null; dropoff_lng: number | null;
  deposit_held?: number; damage_reported_at?: string | null; damage_amount?: number | null; damage_invoice?: string | null;
};

export type MyMobility = {
  vehicles: Vehicle[]; jobs: Job[]; earned_month: number; trips_month: number; fleet_pro_until: string | null;
  rates: { car: number; rental: number; fleet_pro_price: number; fleet_pro_pct: number };
};

/** Calls a transport database function (these are not in the generated client types). */
export async function mrpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const call = supabase.rpc.bind(supabase) as unknown as (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await call(fn, args);
  if (error) throw error;
  return data as T;
}

export const KINDS: { value: MobilityKind; label: string; emoji: string; hint: string }[] = [
  { value: "zem", label: "Zem", emoji: "🛵", hint: "Moto-taxi, payé dans l'app" },
  { value: "car", label: "Voiture", emoji: "🚕", hint: "Course simple ou voiture à disposition" },
  { value: "rental", label: "Location", emoji: "🚙", hint: "À l'heure ou au jour, avec ou sans chauffeur" },
];

export const STATUS_LABEL: Record<TripStatus, string> = {
  open: "Recherche d'un chauffeur", requested: "En attente du loueur", accepted: "Acceptée", arrived: "Chauffeur arrivé",
  in_progress: "En cours", completed: "Terminée", cancelled: "Annulée", expired: "Sans réponse", declined: "Refusée", disputed: "Litige en cours",
};

export const STATUS_TONE: Record<TripStatus, string> = {
  open: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
  requested: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
  accepted: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200",
  arrived: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200",
  in_progress: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-200",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200",
  cancelled: "bg-muted text-muted-foreground", expired: "bg-muted text-muted-foreground", declined: "bg-muted text-muted-foreground",
  disputed: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200",
};

export const ACTIVE: TripStatus[] = ["open", "requested", "accepted", "arrived", "in_progress"];

export const serviceLabel = (t: { kind: MobilityKind; service: string; with_driver?: boolean; scope?: string }) =>
  t.kind === "zem" ? "Zem" :
  t.kind === "car" ? (t.service === "full_course" ? "Voiture à disposition" : "Course en voiture") :
  `Location ${t.with_driver === false ? "sans" : "avec"} chauffeur${t.scope === "out_of_city" ? " · hors ville" : ""}`;

export const vehicleName = (v: { make: string; model?: string | null; color?: string | null } | null | undefined) =>
  v ? [v.make, v.model, v.color].filter(Boolean).join(" ") : "";

/** "2026-12-10T08:30" for <input type="datetime-local"> (local time). */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

/** Cheapest rental price to show on a card. */
export function fromPrice(v: Vehicle): { amount: number; unit: string } | null {
  if (v.price_per_hour) return { amount: v.price_per_hour, unit: "/ heure" };
  const day = [v.price_per_day, v.price_per_day_driver].filter((x): x is number => !!x);
  return day.length ? { amount: Math.min(...day), unit: "/ jour" } : null;
}

export type DocType = "license" | "registration" | "insurance" | "inspection";
export const DOC_LABEL: Record<DocType, string> = { license: "Permis de conduire", registration: "Carte grise", insurance: "Assurance", inspection: "Visite technique" };
export type VehicleDoc = { id: string; vehicle_id: string; doc_type: DocType; expires_at: string; status: "pending" | "approved" | "rejected" | "expired"; review_note: string | null };
export type MobilityExtras = {
  documents: VehicleDoc[];
  docs_state: Record<string, { state: "verified" | "incomplete" | "expired"; required: DocType[] }>;
  blocks: { id: string; vehicle_id: string; start_date: string; end_date: string; reason: string | null }[];
  to_rate: { id: string; code: string; kind: MobilityKind; rider_name: string; completed_at: string; pickup_address: string }[];
  rider: { rating: number; count: number; suspended_until: string | null } | null;
};
export type BusyRange = { start: string; end: string; type: "booked" | "blocked" };

export const RATE_LABEL: Record<string, string> = { hour: "tarif à l'heure", day: "tarif au jour", week: "tarif à la semaine", month: "tarif au mois" };

/** Public link a relative can open to follow the trip. */
export const shareUrl = (token: string) => `${window.location.origin}/suivi-trajet/${token}`;

/** Days between two "YYYY-MM-DD" dates, both included. */
export function daysIn(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
}
