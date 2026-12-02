// Admin overview numbers (exact counts, queue, 14-day series), refreshed every minute.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Day = { day: string; orders: number; gmv: number; signups: number; parcels: number };
export type Overview = {
  users: number; users_7d: number; users_prev_7d: number; orders_30d: number; orders_prev_30d: number; gmv_30d: number; gmv_prev_30d: number;
  products: number; services: number; shops: number; drivers: number; drivers_available: number; deliveries_pending: number; deliveries_active: number;
  parcels_today: number; parcels_30d: number; ai_24h: number; assistants_on: number;
  queue: { kyc: number; disputes: number; reports: number; moderation: number; tickets: number; partners: number; deliveries_waiting: number };
  settings: { escrow: boolean; compliance: boolean };
  daily: Day[];
  recent_orders: { id: string; total_price: number; status: string; payment_status: string; created_at: string; title: string | null }[];
  recent_users: { user_id: string; full_name: string | null; avatar_url: string | null; created_at: string }[];
};
export function useAdminOverview() {
  const [o, setO] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    supabase.rpc("admin_overview").then(({ data, error: e }) => (e ? setError(e.message) : (setO(data as unknown as Overview), setError(null))));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  return { o, error, reload: load };
}

