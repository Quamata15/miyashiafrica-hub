// Public status page (#49).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";

type Incident = { id: string; title: string; message: string | null; severity: string; started_at: string; resolved_at: string | null };
const SEV: Record<string, string> = { minor: "Incident mineur", major: "Incident majeur", maintenance: "Maintenance" };
type S = { component: string; ok: boolean; last_checked: string; uptime_24h: number | null; uptime_7d: number | null; latency_ms: number | null };

export default function Status() {
  const [list, setList] = useState<S[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  useEffect(() => {
    supabase.from("status_incidents").select("id, title, message, severity, started_at, resolved_at").order("started_at", { ascending: false }).limit(20)
      .then(({ data }) => setIncidents((data ?? []) as Incident[]));
  }, []);
  useEffect(() => {
    const load = () => supabase.rpc("get_status_summary").then(({ data }) => setList((data ?? []) as S[]));
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, []);
  const open = incidents.filter((i) => !i.resolved_at);
  const allOk = list?.every((s) => s.ok) && !open.some((i) => i.severity !== "maintenance");
  return (
    <PageShell title="État du service" description="Vérifié automatiquement toutes les 10 minutes.">
      {!list ? <Loader2 className="w-6 h-6 animate-spin" /> : (<>
        <Card className={`mb-6 ${allOk ? "border-accent/40" : "border-destructive/40"}`}><CardContent className="p-6 flex items-center gap-4">
          {allOk ? <CheckCircle2 className="w-10 h-10 text-accent" /> : <XCircle className="w-10 h-10 text-destructive" />}
          <div><p className="text-xl font-semibold">{list.length ? (allOk ? "Tous les services fonctionnent" : "Incident en cours") : "Pas encore de mesure"}</p>
            {list[0]?.last_checked && <p className="text-sm text-muted-foreground">Dernière vérification : {new Date(list[0].last_checked).toLocaleString("fr-FR")}</p>}</div>
        </CardContent></Card>
        <div className="space-y-2">{list.map((s) => (
          <div key={s.component} className="flex items-center gap-3 rounded-xl border border-foreground/10 p-4">
            <span className={`w-3 h-3 rounded-full ${s.ok ? "bg-accent" : "bg-destructive"}`} aria-hidden />
            <span className="flex-1 font-medium">{s.component}</span>
            <span className="text-sm text-muted-foreground">{s.ok ? "Opérationnel" : "Perturbé"} · disponibilité 7 j : {s.uptime_7d ?? "—"} %</span>
          </div>
        ))}</div>
        <h2 className="mb-2 mt-8 font-display text-lg font-semibold">Incidents des 30 derniers jours</h2>
        {incidents.length === 0 ? <p className="text-sm text-muted-foreground">Aucun incident signalé.</p> : (
          <div className="space-y-2">{incidents.map((i) => (
            <div key={i.id} className="rounded-xl border border-foreground/10 p-4">
              <p className="font-medium">{i.title} <span className={`ml-2 text-xs ${i.resolved_at ? "text-accent" : "text-destructive"}`}>{i.resolved_at ? "Résolu" : "En cours"}</span></p>
              <p className="text-xs text-muted-foreground">{SEV[i.severity] ?? i.severity} · {new Date(i.started_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}{i.resolved_at ? ` → ${new Date(i.resolved_at).toLocaleString("fr-FR", { timeStyle: "short" })}` : ""}</p>
              {i.message && <p className="mt-1 text-sm">{i.message}</p>}
            </div>
          ))}</div>
        )}
      </>)}
    </PageShell>
  );
}
