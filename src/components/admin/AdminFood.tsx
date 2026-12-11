// Admin: restaurants (hygiene certificates to check, reports, cancel rate), suspend/restore, catering disputes split by MIYASHI, weekly figures.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { frpc, kindOf } from "@/lib/food";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSync } from "@/lib/sync";

type Row = { id: string; name: string; slug: string; city: string; kind: string; status: string; hygiene_status: string; hygiene_doc_path: string | null; rating: number;
  orders_count: number; created_at: string; owner: string | null; admin_note: string | null; reports: number; cancel_rate: number | null };
type Data = { places: Row[]; disputes: { id: string; ref: string; place: string; event_type: string; event_date: string; paid_amount: number; dispute_reason: string | null }[];
  totals: { published: number; orders_7d: number; gmv_7d: number; commission_7d: number } };

export default function AdminFood() {
  const [filter, setFilter] = useState("all");
  const [d, setD] = useState<Data | null>(null);
  const load = useCallback(() => { frpc<Data>("food_admin_list", { p_filter: filter }).then(setD).catch((e) => toast.error(errMsg(e))); }, [filter]);
  useSync(() => load());
  useEffect(load, [load]);
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { try { await frpc(fn, args); toast.success(ok); load(); } catch (e) { toast.error(errMsg(e)); } };
  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage.from("food-documents").createSignedUrl(path, 120);
    if (error || !data) return toast.error("Document indisponible");
    window.open(data.signedUrl, "_blank", "noopener");
  };

  if (!d) return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[["Établissements en ligne", d.totals.published], ["Commandes (7 j)", d.totals.orders_7d], ["Ventes (7 j)", fcfa(d.totals.gmv_7d)], ["Commission (7 j)", fcfa(d.totals.commission_7d)]].map(([l, v]) =>
          <Card key={l as string}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="font-display text-lg font-bold">{v}</p></CardContent></Card>)}
      </div>

      {d.disputes.length > 0 && <Card><CardHeader className="pb-2"><CardTitle className="text-base">Litiges traiteur ({d.disputes.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
        {d.disputes.map((c) => <DisputeRow key={c.id} c={c} onDone={(refund, note) => run("food_admin_resolve_catering", { p_id: c.id, p_refund: refund, p_note: note }, "Litige tranché")} />)}
      </CardContent></Card>}

      <Card><CardHeader className="pb-2"><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Restaurants ({d.places.length})</CardTitle>
        <div className="flex gap-1">{[["all", "Tous"], ["hygiene", "Hygiène à vérifier"], ["reported", "Signalés"]].map(([k, l]) =>
          <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{l}</Button>)}</div></div></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {d.places.length === 0 && <p className="text-muted-foreground">Rien à afficher.</p>}
          {d.places.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
              <span className="min-w-56 flex-1"><Link to={`/restaurant/${p.slug}`} className="font-semibold hover:underline">{p.name}</Link> · {kindOf(p.kind).emoji} {kindOf(p.kind).label} · {p.city} · {p.owner ?? "—"}
                <span className="block text-xs text-muted-foreground">{p.status} · ★ {p.rating} · {p.orders_count} commandes{p.cancel_rate != null ? ` · ${p.cancel_rate} % annulées (30 j)` : ""}
                  {p.reports > 0 ? ` · ${p.reports} signalement(s)` : ""} · hygiène : {p.hygiene_status}{p.admin_note ? ` · note : ${p.admin_note}` : ""}</span></span>
              {p.hygiene_doc_path && <Button size="sm" variant="outline" onClick={() => openDoc(p.hygiene_doc_path!)}><FileText className="mr-1 h-4 w-4" />Certificat</Button>}
              {p.hygiene_status === "pending" && <>
                <Button size="sm" onClick={() => run("food_admin_action", { p_place: p.id, p_action: "hygiene_ok" }, "Hygiène validée")}>Valider</Button>
                <Button size="sm" variant="ghost" onClick={() => { const n = prompt("Motif du refus"); if (n) run("food_admin_action", { p_place: p.id, p_action: "hygiene_ko", p_note: n }, "Certificat refusé"); }}>Refuser</Button></>}
              {p.status === "suspended" ? <Button size="sm" variant="outline" onClick={() => run("food_admin_action", { p_place: p.id, p_action: "restore", p_note: prompt("Note (facultatif)") ?? null }, "Rétabli")}>Rétablir</Button>
                : <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => { const n = prompt("Motif de la suspension (le restaurateur le verra)"); if (n) run("food_admin_action", { p_place: p.id, p_action: "suspend", p_note: n }, "Suspendu"); }}>Suspendre</Button>}
            </div>
          ))}
        </CardContent></Card>
    </div>
  );
}

function DisputeRow({ c, onDone }: { c: Data["disputes"][number]; onDone: (refund: number, note: string) => void }) {
  const [refund, setRefund] = useState(String(c.paid_amount));
  const [note, setNote] = useState("");
  return (
    <div className="space-y-2 rounded-lg border p-2">
      <p><b>{c.ref}</b> · {c.place} · {c.event_type} du {new Date(c.event_date).toLocaleDateString()} · payé {fcfa(c.paid_amount)}</p>
      <p className="text-xs text-rose-700">{c.dispute_reason}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs">Rembourser au client <Input className="inline-block h-8 w-28" type="number" min={0} max={c.paid_amount} value={refund} onChange={(e) => setRefund(e.target.value)} /></label>
        <span className="text-xs text-muted-foreground">Au traiteur : {fcfa(Math.max(0, c.paid_amount - Number(refund || 0)))} (moins commission)</span>
        <Input className="h-8 flex-1" placeholder="Décision motivée" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button size="sm" disabled={!note.trim()} onClick={() => onDone(Number(refund || 0), note)}>Trancher</Button>
      </div>
    </div>
  );
}
