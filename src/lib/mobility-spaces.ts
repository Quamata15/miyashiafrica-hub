// Types of the three transport spaces (driver, individual, rental company) returned by the database functions.
import type { MobilityKind, TripStatus } from "@/lib/mobility";

export type DocsState = "verified" | "incomplete" | "expired";

export type DriverSpace = {
  earnings: { today: number; week: number; month: number };
  by_day: { day: string; amount: number }[];
  stats: { trips_total: number; trips_month: number; cancelled_by_me: number; accepted_30d: number; rating: number | null; ratings: number; km_month: number };
  reviews: { rating: number; review: string | null; at: string }[];
  online: boolean;
  vehicles: { id: string; kind: MobilityKind; name: string; plate: string | null; status: string; is_available: boolean; docs: DocsState; from_agency: boolean }[];
  active_trip: string | null;
  open_requests: number;
  missions: { id: string; code: string; status: TripStatus; start_at: string; end_at: string | null; pickup_address: string; dropoff_address: string | null; rider_name: string; vehicle: string | null }[];
  hot_areas: { area: string; requests: number }[];
  agency: { name: string; slug: string; city: string; share_pct: number; vehicle: string | null; joined_at: string } | null;
  balance: number | null;
};

export type RiderSpace = {
  upcoming: { id: string; code: string; kind: MobilityKind; service: string; status: TripStatus; with_driver: boolean; scope: string; start_at: string; end_at: string | null;
    pickup_address: string; dropoff_address: string | null; price: number; deposit_held: number; to_sign: boolean }[];
  spent: { month: number; year: number; saved_promo: number; trips: number; zem: number; car: number; rental: number };
  deposits_held: number;
  places: Place[];
  favourite_routes: { kind: MobilityKind; pickup: string; dropoff: string; times: number }[];
  to_rate: number;
  rider: { rating: number; count: number; suspended_until: string | null } | null;
  company: { name: string; role: string; monthly_cap: number | null } | null;
  owned: { vehicles: number; approved: number; earned_month: number; requests: number };
  balance: number | null;
};
export type Place = { id: string; label: string; address: string; lat: number | null; lng: number | null };

export type Agency = {
  id: string; name: string; slug: string; logo_url: string | null; cover_url: string | null; city: string; country: string; address: string | null;
  description: string | null; opening_hours: string | null; license_number: string | null; status: "pending" | "approved" | "rejected" | "suspended";
  review_note: string | null; default_driver_share: number; created_at: string;
};
export type FleetVehicle = {
  id: string; kind: MobilityKind; name: string; plate: string | null; photo_url: string | null; status: string; is_available: boolean; with_driver: boolean; self_drive: boolean;
  price_per_day: number | null; price_per_day_driver: number | null; price_per_hour: number | null; deposit: number; rating: number; ratings_count: number; trips: number;
  docs: DocsState; driver: { id: string; name: string } | null; revenue_month: number; booked_days_30: number; maintenance_cost_year: number;
};
export type FleetDriver = { id: string; name: string; share_pct: number; vehicle_id: string | null; joined_at: string; trips_month: number; rating: number | null; online: boolean };
export type Booking = { id: string; code: string; kind: MobilityKind; status: TripStatus; start_at: string; end_at: string | null; with_driver: boolean; scope: string; price: number;
  deposit: number; rider_name: string; vehicle_id: string; driver_id: string | null; driver_name: string | null; pickup_done: boolean; return_done: boolean };
export type Maintenance = { id: string; vehicle_id: string; kind: string; done_on: string; km: number | null; cost: number; note: string | null; next_due_on: string | null; next_due_km: number | null };
export type FleetSpace = {
  agency: Agency | null; vehicles: FleetVehicle[]; drivers: FleetDriver[]; invites: { code: string; expires_at: string }[]; bookings: Booking[];
  revenue_months: { month: string; revenue: number; trips: number; maintenance: number }[];
  maintenance: Maintenance[]; due_soon: { vehicle_id: string; kind: string; next_due_on: string }[]; fleet_pro_until: string | null; balance: number | null;
};

export type Inspection = { phase: "pickup" | "return"; km: number | null; fuel_pct: number | null; photos: string[]; damages: string | null;
  rider_ok: boolean | null; rider_note: string | null; rider_at: string | null; updated_at: string };

export const MAINTENANCE_KINDS: Record<string, string> = {
  vidange: "Vidange", pneus: "Pneus", freins: "Freins", revision: "Révision", reparation: "Réparation", assurance: "Assurance", visite: "Visite technique", autre: "Autre",
};
export const DOCS_LABEL: Record<DocsState, { label: string; tone: string }> = {
  verified: { label: "Papiers à jour", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
  incomplete: { label: "Papiers manquants", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
  expired: { label: "Papier expiré", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
};
export const AGENCY_STATUS: Record<Agency["status"], { label: string; tone: string }> = {
  pending: { label: "En vérification", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
  approved: { label: "Agence vérifiée", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
  rejected: { label: "Refusée", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
  suspended: { label: "Suspendue", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200" },
};
