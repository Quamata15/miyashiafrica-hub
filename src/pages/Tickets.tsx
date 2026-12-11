// Drop-off tickets at the counter (dry cleaning, car wash, shoemaker, tailor, repairs).
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import PageShell from "@/components/layout/PageShell";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { useSync } from "@/lib/sync";

type T = Tables<"work_tickets">;
type Line = { label: string; qty: number; unit_price: number };
export const TICKET_STATUS: Record<string, [string, string]> = {
  received: ["Reçu", "secondary"], in_progress: ["En cours", "default"], ready: ["Prêt", "default"], delivered: ["Remis", "outline"], cancelled: ["Annulé", "destructive"],
};
const NEXT: Record<string, string> = { received: "in_progress", in_progress: "ready", ready: "delivered" };

export default function Tickets() {
  const { user } = useAuth();
  const sp = useSpaces();
  const [rows, setRows] = useState<T[]>([]);
  const [filter, setFilter] = useState("open");
  const [lines, setLines] = useState<Line[]>([{ label: "", qty: 1, unit_price: 0 }]);
  const [client, setClient] = useState("");
  const [due, setDue] = useState("");
  const [paid, setPaid] = useState(false);
  const [created, setCreated] = useState<{ code: string; qr: string; total: number } | null>(null);

  const load = useCallback(() => {
    if (!user) return;
    let q = supabase.from("work_tickets").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(200);
    if (filter === "open") q = q.in("status", ["received", "in_progress", "ready"]);
    q.then(({ data }) => setRows(data ?? []));
  }, [user, filter]);
  useSync(() => load());
  useEffect(load, [load]);

  const create = async () => {
    const items = lines.filter((l) => l.label.trim());
    if (!items.length) return toast.error("Ajoutez au moins un article");
    const { data, error } = await supabase.rpc("create_ticket", { p_items: items, p_client_label: client || undefined, p_due_at: due ? new Date(due).toISOString() : undefined, p_paid: paid });
    if (error) return toast.error(errMsg(error));
    const r = data as { code: string; total: number };
    setCreated({ ...r, qr: await QRCode.toDataURL(`${window.location.origin}/ticket/${r.code}`, { margin: 1, width: 220 }) });
    setLines([{ label: "", qty: 1, unit_price: 0 }]); setClient(""); setDue(""); setPaid(false); load();
  };
  const setStatus = async (t: T, status: string, markPaid?: boolean) => {
    const { error } = await supabase.rpc("set_ticket_status", { p_id: t.id, p_status: status, p_paid: markPaid });
    if (error) return toast.error(errMsg(error));
    load();
  };

  if (!user || sp.loading) return <PageShell title="Tickets de dépôt"><div /></PageShell>;
  if (!sp.can("sell") && !sp.can("provide")) return <PageShell title="Tickets de dépôt"><SpaceLocked feature="provide" /></PageShell>;
  const total = lines.reduce((s, l) => s + l.qty * l.unit_price, 0);
  return (
    <PageShell wide title="Tickets de dépôt" description="Pressing, lavage, cordonnerie, couture, réparation : le client suit son dépôt avec un code, même sans compte.">
      <div className="grid gap-4 lg:grid-cols-[380px_1fr] lg:items-start">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Nouveau ticket</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="flex gap-1.5">
                <Input className="min-w-0 flex-1" placeholder="Article (ex. chemise)" value={l.label} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Input className="w-14" type="number" min={1} aria-label="Quantité" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} />
                <Input className="w-24" type="number" min={0} aria-label="Prix unitaire" placeholder="Prix" value={l.unit_price || ""} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} />
                <Button size="icon" variant="ghost" aria-label="Retirer" onClick={() => setLines(lines.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setLines([...lines, { label: "", qty: 1, unit_price: 0 }])}><Plus className="mr-1 h-4 w-4" />Article</Button>
            <div><Label htmlFor="tk-client">Prénom du client (facultatif)</Label><Input id="tk-client" maxLength={80} value={client} onChange={(e) => setClient(e.target.value)} /></div>
            <div><Label htmlFor="tk-due">Prêt le</Label><Input id="tk-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />Déjà payé</label>
            <Button className="w-full" onClick={create}>Créer le ticket — {fcfa(total)}</Button>
          </CardContent>
        </Card>
        <div className="space-y-2">
          <div className="flex gap-2">{[["open", "En cours"], ["all", "Tous"]].map(([k, l]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{l}</Button>)}</div>
          {rows.map((t) => {
            const items = (t.items as Line[]) ?? [];
            return (
              <Card key={t.id}><CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="font-mono font-bold">{t.code}</span>
                <Badge variant={TICKET_STATUS[t.status][1] as "default"}>{TICKET_STATUS[t.status][0]}</Badge>
                {t.client_label && <span>{t.client_label}</span>}
                <span className="text-muted-foreground">{items.map((i) => `${i.qty} ${i.label}`).join(", ")}</span>
                <span className="font-semibold">{fcfa(t.total)}</span>{t.paid ? <Badge variant="outline">Payé</Badge> : <Badge variant="secondary">À payer</Badge>}
                {t.due_at && <span className="text-xs text-muted-foreground">prêt le {new Date(t.due_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>}
                <span className="ml-auto flex gap-1">
                  {NEXT[t.status] && <Button size="sm" onClick={() => setStatus(t, NEXT[t.status], NEXT[t.status] === "delivered" ? true : undefined)}>{TICKET_STATUS[NEXT[t.status]][0]}</Button>}
                  {!t.paid && t.status !== "cancelled" && <Button size="sm" variant="outline" onClick={() => setStatus(t, t.status, true)}>Encaissé</Button>}
                  {["received", "in_progress"].includes(t.status) && <Button size="sm" variant="ghost" onClick={() => confirm("Annuler ce ticket ?") && setStatus(t, "cancelled")}>Annuler</Button>}
                </span>
              </CardContent></Card>
            );
          })}
          {!rows.length && <p className="text-sm text-muted-foreground">Aucun ticket.</p>}
        </div>
      </div>
      <Dialog open={!!created} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent className="max-w-xs text-center">
          <DialogHeader><DialogTitle>Ticket {created?.code}</DialogTitle></DialogHeader>
          {created && <>
            <img loading="lazy" decoding="async" src={created.qr} alt={`QR du ticket ${created.code}`} className="mx-auto h-44 w-44" />
            <p className="text-sm">Donnez ce code au client : il suit son dépôt sur MIYASHI, par SMS (TICKET {created.code}) ou au *code# (option 6).</p>
            <Button variant="outline" asChild><Link to={`/ticket/${created.code}`} target="_blank">Imprimer le ticket</Link></Button>
          </>}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
