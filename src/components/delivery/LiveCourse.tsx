// Live follow-up of a course, from the moment a driver accepts it (buyer, seller, sender).
// Phase 1: driver on his way to the pickup point. Phase 2 (after the hand-over): countdown to the delivery.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCountdown, type Live } from "@/lib/delivery";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Clock, Handshake, Loader2, MapPin, Route, Search } from "lucide-react";
import LiveMap from "./LiveMap";
import DriverCard from "./DriverCard";
import HandoverDialog from "./HandoverDialog";
import DeliverySteps from "./DeliverySteps";
import { useSync } from "@/lib/sync";

export function Countdown({ due, big = false }: { due?: string | null; big?: boolean }) {
  const c = useCountdown(due);
  if (!c) return null;
  return (
    <div className={`flex items-center gap-2 rounded-xl px-3 py-2 ${c.late ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`} role="timer" aria-live="off">
      <Clock className={big ? "h-5 w-5" : "h-4 w-4"} />
      <span className={`font-mono font-bold tabular-nums ${big ? "text-xl" : "text-sm"}`}>{c.late ? `Retard ${c.text}` : c.text}</span>
      <span className="text-xs opacity-80">· avant {c.at}</span>
    </div>
  );
}

export default function LiveCourse({ deliveryId, canHandover = false, onChange }: { deliveryId: string; canHandover?: boolean; onChange?: () => void }) {
  const [t, setT] = useState<Live | null>(null);
  const [err, setErr] = useState(false);
  const [handover, setHandover] = useState(false);
  const load = useCallback(() => supabase.rpc("get_delivery_live", { p_delivery_id: deliveryId }).then(({ data, error }) => {
    if (error) setErr(true); else setT(data as unknown as Live);
  }), [deliveryId]);
  useSync(() => load());
  useEffect(() => {
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, [load]);

  if (err) return null;
  if (!t) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement du suivi…</p>;
  if (t.status === "pending") return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Search className="h-4 w-4" />Recherche d'un livreur… Vous pourrez le suivre dès qu'il accepte.</p>;
  if (t.status === "cancelled" || t.status === "declined") return <p className="text-sm text-muted-foreground">Course annulée.</p>;

  const stale = t.driver?.seen_at ? Date.now() - new Date(t.driver.seen_at).getTime() > 5 * 60000 : true;
  const toPickup = t.phase === "to_pickup";
  return (
    <div className="space-y-3">
      {t.status === "delivered" ? (
        <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-5 w-5" />Livré{t.delivered_at ? ` à ${new Date(t.delivered_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}{t.km_travelled ? ` · ${t.km_travelled} km parcourus` : ""}</p>
      ) : (
        <>
          <p className="flex items-start gap-2 text-sm">
            <Route className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              <b>{toPickup ? "Le livreur va au point de retrait" : "Le livreur apporte le colis"}</b>
              {t.driver ? ` · à ${t.distance_km ?? "?"} km${t.eta_min ? `, environ ${t.eta_min} min` : ""}${stale ? " (position d'il y a plus de 5 min)" : ""}` : " · position pas encore partagée"}
            </span>
          </p>
          {!toPickup && <Countdown due={t.due_at} />}
          {!toPickup && Number(t.km_travelled) > 0 && <p className="text-xs text-muted-foreground">{t.km_travelled} km parcourus depuis le retrait (sur {t.route_km} km prévus)</p>}
        </>
      )}
      {t.steps && t.steps.length > 0 && <DeliverySteps steps={t.steps} progress={t.status === "picked_up" || t.status === "delivered" ? t.progress : null} delayMinutes={t.delay_minutes} compact />}
      {t.driver_info && t.status !== "delivered" && <DriverCard info={t.driver_info} />}
      {t.status !== "delivered" && <LiveMap pickup={t.pickup} destination={t.destination} driver={t.driver} phase={t.phase} />}
      {toPickup && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />Retrait : {t.pickup_address ?? "—"} → Livraison : {t.delivery_address ?? "—"}</p>
      )}
      {toPickup && canHandover && (
        <>
          <Button className="h-12 w-full" onClick={() => setHandover(true)}><Handshake className="mr-2 h-5 w-5" />Remettre le colis au livreur</Button>
          <HandoverDialog open={handover} deliveryId={t.delivery_id} driver={t.driver_info} onClose={() => setHandover(false)} onDone={() => { load(); onChange?.(); }} />
        </>
      )}
    </div>
  );
}
