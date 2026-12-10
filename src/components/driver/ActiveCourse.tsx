// One course in progress, for the driver.
// Accepted: in-app route to the pickup (then the delivery), and the agent code to show to the seller / sender.
// Picked up: countdown, km travelled, in-app route to the delivery, minutes added with a reason, steps, the parcel QR.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { type Live } from "@/lib/delivery";
import InAppNavigation from "@/components/map/InAppNavigation";
import DelayDialog from "@/components/delivery/DelayDialog";
import DeliverySteps from "@/components/delivery/DeliverySteps";
import { Countdown } from "@/components/delivery/LiveCourse";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Clock, MapPin, Navigation, Package, QrCode, Route } from "lucide-react";

export type CourseRow = {
  id: string; order_id: string | null; parcel_id?: string | null; status: string; pickup_location: any; delivery_location: any;
  pickup_address: string | null; delivery_address: string | null; distance_km: number; total_delivery_price: number;
  cash_to_collect: number; pickup_cash?: number; due_at?: string | null; km_travelled?: number;
};

export default function ActiveCourse({ d, agentCode, onDelivered, onSelfPickup, onDelayed }: {
  d: CourseRow; agentCode?: string | null; onDelivered: () => void; onSelfPickup: () => void; onDelayed?: () => void;
}) {
  const [live, setLive] = useState<Live | null>(null);
  const [nav, setNav] = useState<null | "pickup" | "full" | "drop">(null);
  const [delay, setDelay] = useState(false);
  const picked = d.status === "picked_up";
  const parcel = !!d.parcel_id;
  const loadLive = () => supabase.rpc("get_delivery_live", { p_delivery_id: d.id }).then(({ data }) => setLive((data as unknown as Live | null) ?? null));
  useEffect(() => {
    if (!picked) return;
    loadLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id, picked, d.due_at]);
  const qr = live?.qr_token ?? null;

  const pickupPlace = { point: d.pickup_location, address: d.pickup_address, label: "Retrait" };
  const dropPlace = { point: d.delivery_location, address: d.delivery_address, label: "Livraison" };
  const hasPickup = !!(d.pickup_location || d.pickup_address);
  const hasDrop = !!(d.delivery_location || d.delivery_address);
  const who = parcel ? "l'expéditeur" : "le vendeur";

  return (
    <div className="space-y-3 rounded-xl border border-foreground/10 bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={parcel ? "default" : "secondary"} className="text-xs">{parcel ? "📦 Colis" : "Commande"}</Badge>
          <span className="text-xs font-medium text-muted-foreground">{picked ? "2. Livraison" : "1. Retrait"}</span>
        </div>
        <span className="text-sm font-semibold">{Number(d.total_delivery_price).toLocaleString("fr-FR")} F · {d.distance_km} km</span>
      </div>
      <div className="space-y-1 text-sm">
        <p className={`flex items-start gap-2 ${picked ? "text-muted-foreground line-through" : ""}`}><Package className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />{d.pickup_address || "Point de retrait"}</p>
        <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{d.delivery_address || "Adresse de livraison"}</p>
      </div>

      {!picked ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => setNav("pickup")} disabled={!hasPickup}><Navigation className="mr-1.5 h-4 w-4" />Itinéraire vers le retrait</Button>
            <Button variant="outline" onClick={() => setNav("full")} disabled={!hasPickup || !hasDrop}><Route className="mr-1.5 h-4 w-4" />Retrait puis livraison</Button>
          </div>
          <div className="rounded-lg bg-primary/5 p-3 text-sm">
            Sur place, donnez votre code agent {agentCode && <b className="font-mono tracking-widest">{agentCode}</b>} à {who} (ou laissez-le scanner votre badge).
            Vous recevez alors le QR du colis et le compte à rebours démarre. La distance est comptée à partir de là.
          </div>
          {Number(d.pickup_cash) > 0 && <p className="rounded-lg bg-amber-500/10 p-2 text-sm font-semibold">Ancien envoi en espèces, au retrait : {Number(d.pickup_cash).toLocaleString("fr-FR")} FCFA</p>}
          <button type="button" className="text-xs text-muted-foreground underline" onClick={onSelfPickup}>{who[0].toUpperCase() + who.slice(1)} n'a pas l'application ? Confirmer le retrait moi-même</button>
        </>
      ) : (
        <>
          <Countdown due={d.due_at} big />
          {Number(d.km_travelled) > 0 && <p className="text-xs text-muted-foreground">{Number(d.km_travelled).toFixed(1)} km parcourus depuis le retrait</p>}
          {Number(d.cash_to_collect) > 0 && <p className="rounded-lg bg-amber-500/10 p-2 text-sm font-semibold">Ancienne commande en espèces, à la livraison : {Number(d.cash_to_collect).toLocaleString("fr-FR")} FCFA</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => setNav("drop")} disabled={!hasDrop}><Navigation className="mr-1.5 h-4 w-4" />Itinéraire</Button>
            <Button variant="outline" onClick={() => setDelay(true)}><Clock className="mr-1.5 h-4 w-4" />Ajouter du temps</Button>
            {qr ? <Button variant="outline" asChild><Link to={`/colis/${qr}`}><QrCode className="mr-1.5 h-4 w-4" />QR du colis</Link></Button> : <span className="hidden sm:block" />}
            <Button onClick={onDelivered} className="bg-accent text-accent-foreground"><CheckCircle className="mr-1.5 h-4 w-4" />Livré</Button>
          </div>
          {live?.steps && <details className="rounded-lg border border-foreground/10 p-2 text-sm"><summary className="cursor-pointer font-medium">Étapes de la course</summary><div className="pt-2"><DeliverySteps steps={live.steps} progress={live.progress} delayMinutes={live.delay_minutes} compact /></div></details>}
          <DelayDialog deliveryId={d.id} open={delay} onClose={() => setDelay(false)} onDone={() => { loadLive(); onDelayed?.(); }} />
        </>
      )}
      <InAppNavigation open={!!nav} onClose={() => setNav(null)} deliveryId={d.id}
        destination={nav === "pickup" ? pickupPlace : dropPlace} stop={nav === "full" ? pickupPlace : null}
        title={nav === "pickup" ? "Itinéraire vers le retrait" : "Itinéraire vers la livraison"} />
    </div>
  );
}
