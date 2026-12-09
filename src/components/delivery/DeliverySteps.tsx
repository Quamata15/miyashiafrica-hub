// Timeline of a course, synchronised with what really happens: accepted, parcel picked up, delays added
// by the driver (with the reason), almost there, delivered. Shared by the buyer, seller, sender and recipient.
import { AlertCircle, CheckCircle2, Clock, Flag, Handshake, MapPin, Package, Search, XCircle } from "lucide-react";

export type Step = { kind: string; at: string; minutes?: number | null; reason?: string | null; note?: string | null };

const META: Record<string, { label: string; icon: typeof Clock; tone: string }> = {
  created: { label: "Course créée, recherche d'un livreur", icon: Search, tone: "text-muted-foreground" },
  accepted: { label: "Livreur en route vers le retrait", icon: Handshake, tone: "text-primary" },
  picked_up: { label: "Colis pris en charge par le livreur", icon: Package, tone: "text-primary" },
  delay: { label: "Temps ajouté par le livreur", icon: Clock, tone: "text-amber-600 dark:text-amber-400" },
  near: { label: "Le livreur arrive (moins de 500 m)", icon: MapPin, tone: "text-primary" },
  delivered: { label: "Livré", icon: CheckCircle2, tone: "text-emerald-600 dark:text-emerald-400" },
  cancelled: { label: "Course annulée", icon: XCircle, tone: "text-destructive" },
  declined: { label: "Course refusée par le livreur", icon: AlertCircle, tone: "text-destructive" },
};

const time = (at: string) => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString("fr-FR", today ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export default function DeliverySteps({ steps, progress, delayMinutes, compact = false }: {
  steps?: Step[] | null; progress?: number | null; delayMinutes?: number | null; compact?: boolean;
}) {
  if (!steps?.length) return null;
  const done = steps.some((s) => s.kind === "delivered");
  return (
    <div className="space-y-3">
      {progress != null && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Package className="h-3.5 w-3.5" />Retrait</span>
            <span className="font-medium text-foreground">{done ? "Livré" : `${progress} % du trajet`}</span>
            <span className="flex items-center gap-1"><Flag className="h-3.5 w-3.5" />Livraison</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement de la livraison">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(3, progress)}%` }} />
          </div>
        </div>
      )}
      {!!delayMinutes && <p className="text-xs text-amber-700 dark:text-amber-300">Temps ajouté au total : {delayMinutes} min (raisons ci-dessous).</p>}
      <ol className={`relative space-y-${compact ? "2" : "3"} border-l border-foreground/10 pl-5`}>
        {steps.map((s, i) => {
          const m = META[s.kind] ?? { label: s.kind, icon: Clock, tone: "" };
          const Icon = m.icon;
          return (
            <li key={`${s.kind}-${i}`} className="relative">
              <span className={`absolute -left-[29px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-background ${m.tone}`}><Icon className="h-4 w-4" /></span>
              <p className={`text-sm ${i === steps.length - 1 ? "font-semibold" : ""}`}>
                {s.kind === "delay" ? `+${s.minutes} min · ${s.reason}` : m.label}
                <span className="ml-2 text-xs font-normal text-muted-foreground">{time(s.at)}</span>
              </p>
              {s.kind === "delay" && s.note && <p className="text-xs italic text-muted-foreground">« {s.note} »</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
