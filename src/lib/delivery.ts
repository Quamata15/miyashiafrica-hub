// Shared helpers for deliveries: Google Maps routes, countdown, labels, live data shape.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Point = { lat: number; lng: number; approx?: boolean } | null | undefined;

export type DriverInfo = {
  first_name: string; photo_url: string | null; vehicle?: string; rating?: number; deliveries?: number;
  compliant: boolean; verified: boolean; active?: boolean;
};

export type Live = {
  delivery_id: string; ref: string; status: "pending" | "accepted" | "picked_up" | "delivered" | "cancelled" | "declined";
  kind: "order" | "parcel"; phase: "searching" | "to_pickup" | "to_dropoff" | "delivered" | string;
  driver?: { lat: number; lng: number; seen_at: string } | null; driver_info?: DriverInfo | null;
  pickup?: Point; destination?: Point; target?: Point; pickup_address?: string | null; delivery_address?: string | null;
  distance_km?: number | null; eta_min?: number | null; route_km?: number | null; km_travelled?: number | null;
  accepted_at?: string | null; picked_up_at?: string | null; due_at?: string | null; delivered_at?: string | null;
  vehicle?: string; pickup_cash?: number; cash_to_collect?: number; qr_token?: string | null;
  progress?: number | null; delay_minutes?: number; steps?: { kind: string; at: string; minutes?: number | null; reason?: string | null; note?: string | null }[];
};

const where = (p: Point, address?: string | null) =>
  p && Number.isFinite(p.lat) && !p.approx ? `${p.lat},${p.lng}` : address ? encodeURIComponent(address) : p ? `${p.lat},${p.lng}` : "";

/**
 * Google Maps directions from the phone's current position (no origin = "my location", always up to date).
 * With a stop: current position -> pickup -> delivery.
 */
export function mapsRoute(dest: Point, destAddress?: string | null, stop?: Point, stopAddress?: string | null) {
  const d = where(dest, destAddress);
  if (!d) return null;
  const s = stop || stopAddress ? where(stop, stopAddress) : "";
  return `https://www.google.com/maps/dir/?api=1&destination=${d}${s ? `&waypoints=${s}` : ""}&travelmode=driving&dir_action=navigate`;
}

export function openMaps(url: string | null, win?: Window | null) {
  if (!url) { win?.close(); return false; }
  if (win && !win.closed) { win.location.href = url; return true; }
  window.open(url, "_blank", "noopener");
  return true;
}

/** Remaining time before `due`, refreshed every second. */
export function useCountdown(due?: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!due) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [due]);
  if (!due) return null;
  const ms = new Date(due).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3600000), m = Math.floor((abs % 3600000) / 60000), s = Math.floor((abs % 60000) / 1000);
  const text = `${h > 0 ? `${h} h ` : ""}${String(m).padStart(2, "0")} min ${String(s).padStart(2, "0")} s`;
  return { late: ms < 0, text, ms, at: new Date(due).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) };
}

export const PARCEL_STATUS: Record<string, string> = {
  pending: "Recherche d'un livreur", accepted: "Livreur en route vers le retrait", picked_up: "En livraison",
  delivered: "Livré", cancelled: "Annulé",
};

/** Tout se paie dans l'app, jamais en espèces : maintenant, ou par le destinataire à la livraison. */
export const PAYERS = [
  { value: "wallet", label: "Mon portefeuille MIYASHI", hint: "payé maintenant, remboursé si personne n'accepte" },
  { value: "app_recipient", label: "Le destinataire paie à la livraison", hint: "dans l'app, jamais en espèces : votre portefeuille sert de garantie et vous est rendu dès qu'il paie" },
] as const;

/** Libellés des anciens envois payés en espèces (avant l'arrêt du cash). */
export const PAYER_LABELS: Record<string, string> = {
  wallet: "Portefeuille MIYASHI",
  app_recipient: "Destinataire, dans l'app à la livraison",
  cash_sender: "Espèces (ancien envoi)",
  cash_recipient: "Espèces destinataire (ancien envoi)",
};

export const VEHICLES = [
  { value: "moto", label: "Moto", hint: "petits colis" },
  { value: "tricycle", label: "Tricycle", hint: "colis moyens" },
  { value: "voiture", label: "Voiture", hint: "colis fragiles ou lourds" },
  { value: "camionnette", label: "Camionnette", hint: "gros volumes" },
] as const;

/** Agent code typed or scanned: keeps the 6 characters (accepts MYS-DRV-XXXXXX or a /livreur/XXXXXX link). */
export const agentCodeOf = (v: string) => (v.trim().split(/[/-]/).pop() ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

// ---- Delivery tariff (table delivery_tariffs, editable by admins) ----
export type Tariff = { vehicle: string; label: string; per_km: number; platform_per_km: number; max_per_km?: number; max_platform_per_km?: number; max_kg: number; max_liters: number; max_length_cm: number; sort: number };
export type VehicleSuggestion = { vehicle: string; label: string; kg: number; liters: number; items: number; fits: boolean; reason: string };
export type DeliveryQuote = {
  distance_km: number; price: number; precise: boolean; vehicle: string; per_km: number; out_of_city: boolean; night?: boolean; night_pct?: number;
  suggestion: VehicleSuggestion | null; options: { vehicle: string; label: string; price: number; per_km: number }[];
};

/** Defaults shown until the table answers (same values as the migration). */
export const DEFAULT_TARIFFS: Tariff[] = [
  { vehicle: "moto", label: "Moto", per_km: 550, platform_per_km: 150, max_per_km: 550, max_platform_per_km: 150, max_kg: 25, max_liters: 80, max_length_cm: 80, sort: 1 },
  { vehicle: "tricycle", label: "Tricycle", per_km: 990, platform_per_km: 270, max_per_km: 990, max_platform_per_km: 270, max_kg: 500, max_liters: 2000, max_length_cm: 200, sort: 2 },
  { vehicle: "voiture", label: "Voiture", per_km: 1540, platform_per_km: 420, max_per_km: 1540, max_platform_per_km: 420, max_kg: 200, max_liters: 800, max_length_cm: 150, sort: 3 },
  { vehicle: "camionnette", label: "Camionnette", per_km: 1980, platform_per_km: 540, max_per_km: 1980, max_platform_per_km: 540, max_kg: 1500, max_liters: 8000, max_length_cm: 350, sort: 4 },
];

let tariffCache: Promise<Tariff[]> | null = null;
export function loadTariffs(fresh = false): Promise<Tariff[]> {
  if (!tariffCache || fresh) {
    tariffCache = Promise.resolve(supabase.from("delivery_tariffs").select("*").order("sort"))
      .then(({ data }) => (data?.length ? (data as Tariff[]) : DEFAULT_TARIFFS));
  }
  return tariffCache;
}

/** Price per km after the out-of-town / night surcharges, capped, and MIYASHI's share of it (same rule as the database). */
export function tariffPerKm(t: Tariff, mult = 1, nightPct = 0) {
  const raw = t.per_km * mult * (1 + nightPct / 100);
  const cap = t.max_per_km ?? raw;
  const rate = Math.min(raw, cap);
  const maxShare = t.max_platform_per_km ?? (cap * t.platform_per_km) / t.per_km;
  const share = cap <= t.per_km || rate <= t.per_km ? (rate * t.platform_per_km) / t.per_km
    : t.platform_per_km + ((rate - t.per_km) * (maxShare - t.platform_per_km)) / (cap - t.per_km);
  return { rate, share, driver: rate - share };
}

export function useTariffs() {
  const [t, setT] = useState<Tariff[]>(DEFAULT_TARIFFS);
  useEffect(() => { loadTariffs().then(setT).catch(() => undefined); }, []);
  return t;
}

export const VEHICLE_EMOJI: Record<string, string> = { moto: "🏍️", tricycle: "🛺", voiture: "🚗", camionnette: "🚚" };

/** Delivery format of a product (weight, volume and size of one unit are estimated from it). */
export const SHIP_SIZES = [
  { value: "enveloppe", label: "Enveloppe ou bijou", hint: "documents, bijoux, cartes" },
  { value: "petit", label: "Petit", hint: "tient dans un sac : vêtement, téléphone, cosmétique" },
  { value: "moyen", label: "Moyen", hint: "carton de 40 L : petit électroménager, déco, sac de 10 kg" },
  { value: "grand", label: "Grand", hint: "télévision, sac de 50 kg, valise" },
  { value: "encombrant", label: "Encombrant", hint: "meuble, réfrigérateur, moto, matériaux" },
] as const;
