// Lot 16 · admin technique : Web Vitals réels, résultats des tests A/B, file de tâches, indexation des photos.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { indexProductPhoto } from "@/lib/visual";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

type Vital = { name: string; device: string | null; n: number; p75: number; good: number };
type Vitals = { overall: Vital[]; worst_pages: { path: string; n: number; lcp_p75: number }[] };
type ExpRes = { key: string; description: string | null; active: boolean; variants: { variant: string; exposed: number; converted: number }[] };
type Queue = { counts: Record<string, number>; failed: { id: number; kind: string; error: string | null; at: string }[] };

const fmt = (name: string, v: number) => (name === "CLS" ? v.toFixed(3) : `${Math.round(v)} ms`);

export default function AdminTech() {
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [exps, setExps] = useState<ExpRes[] | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [indexing, setIndexing] = useState<string | null>(null);

  const loadAll = async () => {
    const [v, e, q] = await Promise.all([supabase.rpc("admin_web_vitals", { p_days: 7 }), supabase.rpc("admin_experiment_results"), supabase.rpc("admin_job_queue")]);
    if (v.error || e.error || q.error) return toast.error((v.error ?? e.error ?? q.error)!.message);
    setVitals(v.data as Vitals); setExps(e.data as ExpRes[]); setQueue(q.data as Queue);
  };
  const retry = async (id: number) => {
    const { error } = await supabase.rpc("admin_retry_job", { p_id: id });
    if (error) return toast.error(error.message);
    toast.success("Tâche relancée"); loadAll();
  };
  const toggleExp = async (x: ExpRes) => {
    const { error } = await supabase.from("experiments").update({ active: !x.active }).eq("key", x.key);
    if (error) return toast.error(error.message);
    loadAll();
  };
  // Photo fingerprints for products created before search-by-photo: computed here, in batches.
  const backfill = async () => {
    let done = 0, failed = 0;
    for (let round = 0; round < 10; round++) {
      const { data, error } = await supabase.rpc("admin_products_without_visual", { p_limit: 50 });
      if (error) return toast.error(error.message);
      if (!data?.length) break;
      for (const p of data) {
        if (await indexProductPhoto(p.id, p.image)) done++; else failed++;
        setIndexing(`${done} indexées${failed ? `, ${failed} illisibles` : ""}…`);
      }
      if (failed >= data.length) break;
    }
    setIndexing(null);
    toast.success(`${done} photos indexées${failed ? ` · ${failed} images refusées par leur hébergeur` : ""}`);
  };

  return (
    <Card><CardContent className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Performance, tests A/B et tâches de fond</h3>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={backfill} disabled={!!indexing}>{indexing ?? "Indexer les photos (recherche par photo)"}</Button>
          <Button size="sm" onClick={loadAll}>Charger</Button>
        </div>
      </div>
      {vitals && (
        <div>
          <p className="mb-1 text-sm font-medium">Web Vitals réels (7 jours, 75ᵉ centile)</p>
          {!vitals.overall.length && <p className="text-sm text-muted-foreground">Pas encore de mesures (1 visite sur 4 est mesurée).</p>}
          <div className="flex flex-wrap gap-2">
            {vitals.overall.map((v) => (
              <span key={`${v.name}-${v.device}`} className="rounded-lg border px-2 py-1 text-xs">
                <b>{v.name}</b> {v.device ?? ""} : {fmt(v.name, v.p75)} · {v.good} % bon · {v.n} mesures
              </span>
            ))}
          </div>
          {!!vitals.worst_pages.length && <p className="mt-2 text-xs text-muted-foreground">Pages les plus lentes (LCP) : {vitals.worst_pages.map((p) => `${p.path} ${p.lcp_p75} ms`).join(" · ")}</p>}
        </div>
      )}
      {exps && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Tests A/B</p>
          {exps.map((x) => (
            <div key={x.key} className="rounded-lg border p-2 text-sm">
              <div className="flex items-center justify-between gap-2"><span><b>{x.key}</b> · {x.description}</span>
                <Button size="sm" variant="ghost" onClick={() => toggleExp(x)}>{x.active ? "Arrêter" : "Relancer"}</Button></div>
              <div className="mt-1 flex flex-wrap gap-3 text-xs">
                {x.variants.map((v) => <span key={v.variant}>{v.variant} : {v.exposed} vus, {v.converted} actions ({v.exposed ? Math.round((100 * v.converted) / v.exposed) : 0} %)</span>)}
              </div>
            </div>
          ))}
        </div>
      )}
      {queue && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">File de tâches</p>
          <div className="flex flex-wrap gap-2">{Object.entries(queue.counts).map(([k, n]) => <Badge key={k} variant={k === "failed" ? "destructive" : "secondary"}>{k} : {n}</Badge>)}
            {!Object.keys(queue.counts).length && <span className="text-muted-foreground">Vide</span>}</div>
          {queue.failed.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 text-xs"><span>#{f.id} {f.kind} · {f.error}</span><Button size="sm" variant="outline" onClick={() => retry(f.id)}>Relancer</Button></div>
          ))}
        </div>
      )}
    </CardContent></Card>
  );
}
