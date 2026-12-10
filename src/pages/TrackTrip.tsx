// Public link a rider or driver shares with a relative (/suivi-trajet/<token>): trip, vehicle and plate, live position.
// No phone number, no full name. Position only while the trip is running.
import { pollMs } from "@/lib/net";
import { T } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { mrpc, STATUS_LABEL, STATUS_TONE, serviceLabel, when, type MobilityKind, type TripStatus } from "@/lib/mobility";
import { errMsg } from "@/lib/ai";
import SEOHead from "@/components/SEOHead";
import LiveMap from "@/components/delivery/LiveMap";
import { TripStepper } from "@/components/transport/TripView";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, Loader2, Phone } from "lucide-react";

type Pt = { lat: number; lng: number } | null;
type Shared = {
  code: string; kind: MobilityKind; service: string; status: TripStatus; pickup_address: string; dropoff_address: string | null;
  start_at: string; end_at: string | null; pickup: Pt; dropoff: Pt; rider_name: string; driver_name: string | null;
  vehicle: { make: string; model: string | null; color: string | null; plate: string } | null;
  position: (Pt & { seen_at?: string }) | null; started_at: string | null; completed_at: string | null;
};

export default function TrackTrip() {
  const { token = "" } = useParams();
  const [t, setT] = useState<Shared | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () => mrpc<Shared>("track_shared_trip", { p_token: token })
      .then((d) => { if (!stop) { setT(d); setErr(null); } })
      .catch((e) => { if (!stop) setErr(errMsg(e)); });
    load();
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, pollMs(15000));
    return () => { stop = true; clearInterval(id); };
  }, [token]);

  const shell = (body: React.ReactNode) => (
    <div className="min-h-screen bg-muted/40 px-4 py-8">
      <SEOHead title="Trajet partagé — MIYASHI" description="Suivez un trajet MIYASHI en direct" noindex />
      <div className="mx-auto max-w-md space-y-4"><Link to="/" className="block text-center font-display text-xl font-bold">MIYASHI</Link>{body}</div>
    </div>
  );
  if (err && !t) return shell(<Card><CardContent className="space-y-2 p-6 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-amber-500" /><p className="font-semibold">{err}</p></CardContent></Card>);
  if (!t) return shell(<Card><CardContent className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></CardContent></Card>);

  const live = ["accepted", "arrived", "in_progress"].includes(t.status);
  return shell(<>
    <Card><CardContent className="space-y-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Trajet de {t.rider_name} · #{t.code}</p>
          <p className="font-semibold">{serviceLabel(t)}</p>
          <p className="text-sm text-muted-foreground">{t.pickup_address}{t.dropoff_address ? ` → ${t.dropoff_address}` : ""}</p>
          <p className="text-xs text-muted-foreground">Départ {when(t.started_at ?? t.start_at)}{t.completed_at ? ` · arrivée ${when(t.completed_at)}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
      </div>
      <TripStepper trip={t} />
      {t.vehicle && (
        <div className="rounded-lg bg-muted/60 p-3 text-sm">
          <p>{t.driver_name ? `Chauffeur : ${t.driver_name}` : ""}</p>
          <p className="text-muted-foreground">{[t.vehicle.make, t.vehicle.model, t.vehicle.color].filter(Boolean).join(" ")}</p>
          <p className="font-mono"><T>Plaque :</T> <span className="rounded bg-background px-1.5 py-0.5 font-semibold">{t.vehicle.plate}</span></p>
        </div>
      )}
      {live && <LiveMap pickup={t.pickup} destination={t.dropoff} driver={t.position} phase={t.status === "in_progress" ? "to_dropoff" : undefined} />}
      {live && t.position?.seen_at && <p className="text-xs text-muted-foreground">Position mise à jour {when(t.position.seen_at)} · actualisée toutes les 15 secondes</p>}
      {t.status === "completed" && <p className="font-medium text-emerald-700 dark:text-emerald-300"><T>Trajet terminé ✅</T></p>}
    </CardContent></Card>
    <p className="flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
      <Phone className="h-3 w-3" />Inquiet ? Appelez votre proche, ou la police (117 au Togo, 112 ailleurs).
    </p>
  </>);
}
