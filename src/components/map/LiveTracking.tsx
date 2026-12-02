// Order follow-up (buyer and seller): live from the moment a driver accepts the course.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import LiveCourse from "@/components/delivery/LiveCourse";

export default function LiveTracking({ orderId, canHandover = false }: { orderId: string; canHandover?: boolean }) {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    const load = () => supabase.rpc("get_delivery_tracking", { p_order_id: orderId }).then(({ data }) => {
      if (!stop) setId((data as { delivery_id?: string } | null)?.delivery_id ?? null);
    });
    load();
    const t = setInterval(() => { if (!stop) load(); }, 20000);
    return () => { stop = true; clearInterval(t); };
  }, [orderId]);
  if (id === undefined) return <p className="text-sm text-muted-foreground">Chargement du suivi…</p>;
  if (!id) return <p className="text-sm text-muted-foreground">Aucun livreur n'a encore accepté la course. Le suivi en direct démarre dès qu'un livreur accepte.</p>;
  return <LiveCourse deliveryId={id} canHandover={canHandover} />;
}
