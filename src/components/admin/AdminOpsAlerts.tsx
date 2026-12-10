// Lot 17 · alertes d'exploitation (tâches en échec, grand livre, Web Vitals, restauration) et
// derniers exercices de restauration réelle. Les alertes se ferment toutes seules quand le problème disparaît.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle2, DatabaseBackup, RefreshCw } from "lucide-react";
import { toast } from "sonner";

type Alert = {
  id: number; key: string; team: string; severity: "low" | "medium" | "high"; title: string; message: string | null;
  opened_at: string; last_seen_at: string; seen_count: number; acknowledged_at: string | null; resolved_at: string | null;
};
type Restore = { run_at: string; ok: boolean; tables_ok: number; tables_total: number; detail: { rows?: number; duration_ms?: number; path?: string; encrypted?: boolean; failed?: string[]; error?: string } };
type Data = { alerts: Alert[]; restores: Restore[] };

const when = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const sevVariant = (s: Alert["severity"]) => (s === "high" ? "destructive" : s === "medium" ? "default" : "secondary");
const sevLabel = { high: "Urgent", medium: "À voir", low: "Info" } as const;

export default function AdminOpsAlerts({ showRestores = true }: { showRestores?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    const { data: d, error } = await supabase.rpc("admin_ops_alerts", { p_days: 14 });
    setBusy(false);
    if (error) return toast.error(error.message);
    setData(d as unknown as Data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const ack = async (id: number) => {
    const { error } = await supabase.rpc("admin_ack_ops_alert", { p_id: id });
    if (error) return toast.error(error.message);
    toast.success("Alerte prise en charge"); load();
  };

  const open = data?.alerts.filter((a) => !a.resolved_at) ?? [];
  const closed = data?.alerts.filter((a) => a.resolved_at) ?? [];

  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden /> Alertes automatiques
          {open.length > 0 && <Badge variant="destructive">{open.length}</Badge>}
        </h3>
        <Button size="sm" variant="ghost" onClick={load} disabled={busy} aria-label="Actualiser les alertes"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></Button>
      </div>
      <p className="text-xs text-muted-foreground">Vérifié toutes les 15 minutes : tâches de fond en échec ou bloquées, grand livre déséquilibré, site lent pour les visiteurs, restauration de sauvegarde. Une alerte se ferme d'elle-même quand le problème disparaît.</p>

      {data && !open.length && (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> Aucune alerte ouverte.</p>
      )}
      <ul className="space-y-2">
        {open.map((a) => (
          <li key={a.id} className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium"><Badge variant={sevVariant(a.severity)}>{sevLabel[a.severity]}</Badge>{a.title}</span>
              {a.acknowledged_at
                ? <span className="text-xs text-muted-foreground">Pris en charge {when(a.acknowledged_at)}</span>
                : <Button size="sm" variant="outline" onClick={() => ack(a.id)}>Je m'en occupe</Button>}
            </div>
            {a.message && <p className="mt-1 text-muted-foreground">{a.message}</p>}
            <p className="mt-1 text-xs text-muted-foreground">Depuis {when(a.opened_at)} · vu {a.seen_count} fois · dernière vérification {when(a.last_seen_at)}</p>
          </li>
        ))}
      </ul>
      {closed.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Alertes réglées (14 jours) : {closed.length}</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {closed.map((a) => <li key={a.id}>{when(a.opened_at)} → {when(a.resolved_at!)} · {a.title}</li>)}
          </ul>
        </details>
      )}

      {showRestores && !!data?.restores.length && (
        <div className="space-y-1 border-t pt-3">
          <p className="flex items-center gap-2 text-sm font-medium"><DatabaseBackup className="h-4 w-4" aria-hidden /> Restaurations réelles (chaque dimanche)</p>
          {data.restores.map((r) => (
            <p key={r.run_at} className="text-xs">
              <Badge variant={r.ok ? "secondary" : "destructive"} className="mr-2">{r.ok ? "Réussie" : "Échec"}</Badge>
              {when(r.run_at)} · {r.tables_ok}/{r.tables_total} tables rechargées · {r.detail.rows ?? 0} lignes
              {r.detail.duration_ms != null && ` · ${(r.detail.duration_ms / 1000).toFixed(1)} s`}
              {r.detail.encrypted && " · chiffrée"}
              {!!r.detail.failed?.length && ` · ${r.detail.failed.join(" ; ")}`}
              {r.detail.error && ` · ${r.detail.error}`}
            </p>
          ))}
        </div>
      )}
    </CardContent></Card>
  );
}
