// Transport disputes of the user (rides and rentals), with their steps. Order and service disputes are listed by the page itself.
import { T } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { mrpc } from "@/lib/mobility";
import { Card, CardContent } from "@/components/ui/card";
import { CarFront, CheckCircle2, Clock } from "lucide-react";

type D = { source: string; id: string; ref: string; status: string; reason: string | null; resolution: string | null; opened_at: string; mine: boolean;
  timeline: { at: string; type: string; text: string | null; by_me: boolean | null }[] };

export default function TransportDisputes() {
  const [list, setList] = useState<D[]>([]);
  useEffect(() => { mrpc<D[]>("my_disputes").then((r) => setList((r ?? []).filter((d) => d.source === "transport"))).catch(() => undefined); }, []);
  if (!list.length) return null;
  return (
    <div className="mb-4 space-y-2">
      <h2 className="flex items-center gap-2 font-semibold"><CarFront className="h-4 w-4" /><T>Litiges transport</T></h2>
      {list.map((d) => (
        <Card key={d.id}><CardContent className="space-y-2 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to={`/transport/mes-trajets?trajet=${d.id}`} className="font-medium hover:underline">Trajet {d.ref}{d.reason ? ` · ${d.reason}` : ""}</Link>
            <span className={`rounded-full px-2 py-0.5 text-xs ${d.status === "open" ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"}`}>
              {d.status === "open" ? "En examen" : "Tranché"}</span>
          </div>
          <ol className="space-y-1 border-l border-border pl-3">
            {d.timeline.map((e, i) => (
              <li key={i} className="relative text-xs">
                <span className="absolute -left-[17px] top-0.5">{e.type === "resolved" ? <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : <Clock className="h-3 w-3 text-amber-600" />}</span>
                <span className="text-muted-foreground">{new Date(e.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · </span>
                {e.type === "resolved" ? "Décision MIYASHI : " : "Ouverture : "}{e.text}
              </li>
            ))}
          </ol>
          {d.status === "open" && <p className="text-[11px] text-muted-foreground"><T>MIYASHI examine chaque litige ; au-delà de 48 h sans décision, l'équipe est relancée automatiquement.</T></p>}
        </CardContent></Card>
      ))}
    </div>
  );
}
