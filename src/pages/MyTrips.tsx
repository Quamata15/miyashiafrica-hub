// The customer's transport trips: the active one followed live, the history, rating and problems.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { ACTIVE, mrpc, serviceLabel, STATUS_LABEL, STATUS_TONE, when, type TripSummary } from "@/lib/mobility";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import TripView from "@/components/transport/TripView";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CarFront, Loader2 } from "lucide-react";
import { useSync } from "@/lib/sync";

export default function MyTrips() {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState<TripSummary[] | null>(null);
  const selected = params.get("trajet");

  const load = useCallback(() => mrpc<TripSummary[]>("my_mobility_trips").then((l) => {
    setList(l);
    if (!params.get("trajet")) { const a = l.find((t) => ACTIVE.includes(t.status)); if (a) setParams({ trajet: a.id }, { replace: true }); }
  }).catch((e) => { toast.error(errMsg(e)); setList([]); }), [params, setParams]);
  useSync(() => load());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  return (
    <PageShell title="Mes trajets" description="Vos courses en zem ou en voiture et vos locations, suivies en direct."
      actions={<Button asChild><Link to="/transport">Nouveau trajet</Link></Button>}>
      {list === null ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : list.length === 0 ? (
          <EmptyState icon={<CarFront className="h-10 w-10" />} title="Aucun trajet pour l'instant">
            <Button asChild className="mt-3"><Link to="/transport">Trouver un zem, une voiture ou une location</Link></Button>
          </EmptyState>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[340px_1fr] lg:items-start">
            <div className="space-y-2">
              {list.map((t) => (
                <button key={t.id} onClick={() => setParams({ trajet: t.id })} aria-current={selected === t.id}
                  className={`w-full rounded-xl border p-3 text-left transition ${selected === t.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{t.kind === "zem" ? "🛵" : t.kind === "car" ? "🚕" : "🚙"} {serviceLabel(t)}</p>
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] ${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{t.pickup_address}{t.dropoff_address ? ` → ${t.dropoff_address}` : ""}</p>
                  <p className="text-xs text-muted-foreground">{when(t.start_at)} · {fcfa(t.price)}</p>
                </button>
              ))}
            </div>
            <Card><CardContent className="p-4">
              {selected ? <TripView key={selected} tripId={selected} onChanged={load} /> : <p className="text-sm text-muted-foreground">Choisissez un trajet pour voir le détail.</p>}
            </CardContent></Card>
          </div>
        )}
    </PageShell>
  );
}
