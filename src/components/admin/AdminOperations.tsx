// Admin day-to-day operations: orders, disputes, delivery courses and parcels, support tickets.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { PARCEL_STATUS } from "@/lib/delivery";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { askSecondApproval } from "@/components/admin/AdminStaff";
import { AlertTriangle, Clock, Headphones, Inbox, Package, Search, Truck } from "lucide-react";
import { useLive } from "@/hooks/useLive";
import { useSync } from "@/lib/sync";

const fmt = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const ORDER_STATUS: Record<string, string> = { pending: "En attente", confirmed: "Confirmée", processing: "En préparation", shipped: "Expédiée", delivered: "Livrée", completed: "Terminée", cancelled: "Annulée" };
const PAY_STATUS: Record<string, string> = { pending: "À payer", paid: "Payée", held: "En séquestre", released: "Versée", refunded: "Remboursée", failed: "Échec", cod: "À la livraison" };
const tone = (s: string) => ["delivered", "completed", "paid", "released", "resolved", "closed"].includes(s) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
  : ["cancelled", "failed", "refunded", "rejected"].includes(s) ? "bg-red-500/15 text-red-700 dark:text-red-300"
    : ["pending", "open", "held"].includes(s) ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-sky-500/15 text-sky-700 dark:text-sky-300";
const Pill = ({ s, label }: { s: string; label?: string }) => <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone(s)}`}>{label ?? s}</span>;

function Filters({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string, number?][] }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist">
      {options.map(([v, l, n]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${value === v ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/50"}`}>
          {l}{n !== undefined && <span className="ml-1 opacity-70">{n}</span>}
        </button>
      ))}
    </div>
  );
}
const Empty = ({ icon: Icon, text }: { icon: typeof Inbox; text: string }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground"><Icon className="h-8 w-8 opacity-40" />{text}</div>
);

// ---------------------------------------------------------------------------------------------
type Order = { id: string; total_price: number; status: string; payment_status: string; payment_mode: string | null; delivery_status: string | null; created_at: string; product: { title: string } | null; service: { title: string } | null };

export function AdminOrders() {
  const [rows, setRows] = useState<Order[] | null>(null);
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    let query = supabase.from("orders").select("id, total_price, status, payment_status, payment_mode, delivery_status, created_at, product:products(title), service:services(title)")
      .order("created_at", { ascending: false }).limit(limit);
    if (status !== "all") query = query.eq("status", status);
    query.then(({ data }) => setRows((data ?? []) as unknown as Order[]));
  }, [status, limit]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rows ?? []).filter((o) => !t || o.id.startsWith(t.replace(/^#/, "")) || (o.product?.title ?? o.service?.title ?? "").toLowerCase().includes(t));
  }, [rows, q]);
  const total = shown.reduce((s, o) => s + Number(o.total_price || 0), 0);

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Filters value={status} onChange={setStatus} options={[["all", "Toutes"], ["pending", "En attente"], ["confirmed", "Confirmées"], ["shipped", "Expédiées"], ["delivered", "Livrées"], ["cancelled", "Annulées"]]} />
          <div className="relative w-full sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="N° ou article" aria-label="Rechercher une commande" className="pl-8" /></div>
        </div>
        <p className="text-xs text-muted-foreground">{shown.length} commande(s) affichée(s) · {fcfa(total)}</p>
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader><TableRow>
              <TableHead>N°</TableHead><TableHead>Article</TableHead><TableHead className="text-right">Montant</TableHead>
              <TableHead>Statut</TableHead><TableHead className="hidden md:table-cell">Paiement</TableHead><TableHead className="hidden lg:table-cell">Livraison</TableHead><TableHead className="hidden sm:table-cell">Date</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {shown.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs">#{o.id.slice(0, 8)}</TableCell>
                  <TableCell className="max-w-[220px] truncate">{o.product?.title ?? o.service?.title ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold">{fcfa(Number(o.total_price))}</TableCell>
                  <TableCell><Pill s={o.status} label={ORDER_STATUS[o.status]} /></TableCell>
                  <TableCell className="hidden md:table-cell"><Pill s={o.payment_status} label={PAY_STATUS[o.payment_status]} />{o.payment_mode === "cod" && <span className="ml-1 text-[11px] text-muted-foreground">espèces</span>}</TableCell>
                  <TableCell className="hidden text-xs lg:table-cell">{o.delivery_status ?? "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">{fmt(o.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {rows && !shown.length && <Empty icon={Inbox} text="Aucune commande ne correspond." />}
        </div>
        {rows && rows.length >= limit && <Button variant="outline" size="sm" onClick={() => setLimit(limit + 50)}>Charger plus</Button>}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
type Dispute = { id: string; order_id: string | null; reason: string; description: string | null; status: string; refund_amount: number | null; resolution: string | null; created_at: string };
type Decision = { id: string; outcome: "refund_full" | "refund_partial" | "release" | "reject" };
const OUTCOMES: Record<Decision["outcome"], string> = { refund_full: "Rembourser tout l'acheteur", refund_partial: "Remboursement partiel", release: "Payer le vendeur", reject: "Rejeter la réclamation" };

export function AdminDisputes() {
  const [rows, setRows] = useState<Dispute[]>([]);
  const [view, setView] = useState<"open" | "done">("open");
  const [d, setD] = useState<Decision | null>(null);
  const [refund, setRefund] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { supabase.from("disputes").select("*").order("created_at", { ascending: false }).limit(200).then(({ data }) => setRows((data ?? []) as Dispute[])); }, []);
  useSync(() => load());
  useEffect(load, [load]);
  const closed = (s: string) => ["resolved", "closed", "rejected"].includes(s);
  const shown = rows.filter((r) => (view === "open" ? !closed(r.status) : closed(r.status)));

  const decide = async () => {
    if (!d) return;
    const amount = Number(refund.replace(/\s/g, ""));
    if (d.outcome === "refund_partial" && !(amount > 0)) return toast.error("Indiquez le montant remboursé");
    setBusy(true);
    const { error } = await supabase.rpc("resolve_dispute", { p_dispute_id: d.id, p_outcome: d.outcome, p_refund: d.outcome === "refund_partial" ? amount : 0, p_resolution: note.trim() || undefined });
    setBusy(false);
    if (error) {
      if (await askSecondApproval(error, "resolve_dispute", { dispute: d.id, outcome: d.outcome, refund: d.outcome === "refund_partial" ? amount : 0, resolution: note.trim() }, d.outcome === "refund_partial" ? amount : 0)) { setD(null); return; }
      return toast.error(errMsg(error));
    }
    toast.success("Litige réglé : les deux parties sont prévenues");
    setD(null); setRefund(""); setNote(""); load();
  };

  return (
    <div className="space-y-3">
      <Filters value={view} onChange={(v) => setView(v as typeof view)} options={[["open", "À trancher", rows.filter((r) => !closed(r.status)).length], ["done", "Réglés", rows.filter((r) => closed(r.status)).length]]} />
      {!shown.length ? <Card><CardContent><Empty icon={AlertTriangle} text={view === "open" ? "Aucun litige à trancher." : "Aucun litige réglé."} /></CardContent></Card> : shown.map((r) => (
        <Card key={r.id}>
          <CardContent className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{r.reason}</p>
                <p className="text-xs text-muted-foreground">Commande #{r.order_id?.slice(0, 8) ?? "—"} · ouvert le {fmt(r.created_at)}</p>
              </div>
              <Pill s={r.status} />
            </div>
            {r.description && <p className="rounded-xl bg-muted/50 p-3 text-sm">{r.description}</p>}
            {r.resolution && <p className="text-sm"><span className="font-medium">Décision :</span> {r.resolution}</p>}
            {Number(r.refund_amount) > 0 && <p className="text-xs text-muted-foreground">Remboursé : {fcfa(Number(r.refund_amount))}</p>}
            {!closed(r.status) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {(Object.keys(OUTCOMES) as Decision["outcome"][]).map((k) => (
                  <Button key={k} size="sm" variant={k === "refund_full" ? "default" : k === "reject" ? "ghost" : "outline"} onClick={() => setD({ id: r.id, outcome: k })}>{OUTCOMES[k]}</Button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
      <Dialog open={!!d} onOpenChange={(o) => !o && setD(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{d ? OUTCOMES[d.outcome] : ""}</DialogTitle><DialogDescription>L'argent est déplacé immédiatement et les deux parties reçoivent votre explication.</DialogDescription></DialogHeader>
          {d?.outcome === "refund_partial" && <div><label htmlFor="dp-amount" className="text-sm font-medium">Montant remboursé à l'acheteur (FCFA)</label><Input id="dp-amount" inputMode="numeric" value={refund} onChange={(e) => setRefund(e.target.value.replace(/[^\d\s]/g, ""))} /></div>}
          <div><label htmlFor="dp-note" className="text-sm font-medium">Explication envoyée aux deux parties</label><Textarea id="dp-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <DialogFooter><Button variant="outline" onClick={() => setD(null)}>Annuler</Button><Button onClick={decide} disabled={busy}>{busy ? "…" : "Confirmer la décision"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
type Course = { id: string; status: string; order_id: string | null; parcel_id: string | null; driver_id: string | null; pickup_address: string | null; delivery_address: string | null;
  distance_km: number | null; total_delivery_price: number | null; vehicle_type: string | null; created_at: string; accepted_at: string | null; picked_up_at: string | null; due_at: string | null; km_travelled: number | null };
type Parcel = { id: string; ref: string; description: string; status: string; price: number; pickup_address: string; dropoff_address: string; payer: string; created_at: string; track_token: string };
const COURSE: Record<string, string> = { pending: "Sans livreur", accepted: "Vers le retrait", picked_up: "En livraison", delivered: "Livrée", cancelled: "Annulée" };

export function AdminCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [view, setView] = useState<"live" | "parcels" | "done">("live");
  const load = useCallback(() => {
    supabase.from("delivery_requests").select("id, status, order_id, parcel_id, driver_id, pickup_address, delivery_address, distance_km, total_delivery_price, vehicle_type, created_at, accepted_at, picked_up_at, due_at, km_travelled")
      .order("created_at", { ascending: false }).limit(150).then(({ data }) => setCourses((data ?? []) as Course[]));
    supabase.from("parcels").select("id, ref, description, status, price, pickup_address, dropoff_address, payer, created_at, track_token")
      .order("created_at", { ascending: false }).limit(100).then(({ data }) => setParcels((data ?? []) as Parcel[]));
  }, []);
  useEffect(load, [load]);
  useLive("delivery_requests", "", load, 30_000);
  const live = courses.filter((c) => ["pending", "accepted", "picked_up"].includes(c.status));
  const done = courses.filter((c) => !["pending", "accepted", "picked_up"].includes(c.status));
  const late = (c: Course) => c.status === "picked_up" && c.due_at && new Date(c.due_at) < new Date();
  const waiting = (c: Course) => c.status === "pending" && Date.now() - new Date(c.created_at).getTime() > 30 * 60_000;

  const list = (rows: Course[]) => !rows.length ? <Card><CardContent><Empty icon={Truck} text="Aucune course." /></CardContent></Card> : (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((c) => (
        <Card key={c.id} className={late(c) || waiting(c) ? "border-red-500/50" : ""}>
          <CardContent className="space-y-2 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold">{c.parcel_id ? <Package className="h-4 w-4 text-primary" /> : <Truck className="h-4 w-4 text-primary" />}{c.parcel_id ? "Colis" : "Commande"} · <span className="font-mono text-xs">{c.id.slice(0, 6).toUpperCase()}</span></span>
              <Pill s={c.status === "picked_up" ? "shipped" : c.status} label={COURSE[c.status] ?? c.status} />
            </div>
            <p className="truncate"><span className="text-muted-foreground">De</span> {c.pickup_address ?? "—"}</p>
            <p className="truncate"><span className="text-muted-foreground">À</span> {c.delivery_address ?? "—"}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {c.distance_km != null && <span>{c.distance_km} km</span>}
              {c.total_delivery_price != null && <span>{fcfa(Number(c.total_delivery_price))}</span>}
              {c.vehicle_type && <span>{c.vehicle_type}</span>}
              <span>créée {fmt(c.created_at)}</span>
            </div>
            {late(c) && <p className="flex items-center gap-1 text-xs font-semibold text-red-600"><Clock className="h-3.5 w-3.5" />En retard (prévu {fmt(c.due_at!)})</p>}
            {waiting(c) && <p className="flex items-center gap-1 text-xs font-semibold text-red-600"><Clock className="h-3.5 w-3.5" />Aucun livreur depuis plus de 30 min</p>}
            {c.status === "picked_up" && !late(c) && c.due_at && <p className="text-xs">Livraison prévue avant {fmt(c.due_at)} · {Number(c.km_travelled ?? 0).toFixed(1)} km parcourus</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      <Filters value={view} onChange={(v) => setView(v as typeof view)} options={[["live", "En cours", live.length], ["parcels", "Colis", parcels.length], ["done", "Terminées", done.length]]} />
      {view === "live" && list(live)}
      {view === "done" && list(done)}
      {view === "parcels" && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Réf.</TableHead><TableHead>Contenu</TableHead><TableHead className="hidden md:table-cell">Trajet</TableHead><TableHead className="text-right">Prix</TableHead><TableHead>Statut</TableHead><TableHead className="hidden sm:table-cell">Date</TableHead></TableRow></TableHeader>
            <TableBody>
              {parcels.map((p) => (
                <TableRow key={p.id}>
                  <TableCell><Link to={`/suivi/${p.track_token}`} target="_blank" className="font-mono text-xs font-semibold text-primary hover:underline">{p.ref}</Link></TableCell>
                  <TableCell className="max-w-[180px] truncate">{p.description}</TableCell>
                  <TableCell className="hidden max-w-[260px] truncate text-xs md:table-cell">{p.pickup_address} → {p.dropoff_address}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold">{fcfa(Number(p.price))}</TableCell>
                  <TableCell><Pill s={p.status === "picked_up" ? "shipped" : p.status} label={PARCEL_STATUS[p.status] ?? p.status} /></TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">{fmt(p.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!parcels.length && <Empty icon={Package} text="Aucun colis expédié pour l'instant." />}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
type Ticket = { id: string; subject: string; message: string; category: string | null; status: string; created_at: string; updated_at: string };
const TICKET: Record<string, string> = { open: "Nouveau", in_progress: "En cours", resolved: "Résolu", closed: "Fermé" };

export function AdminTickets() {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [view, setView] = useState<"todo" | "done">("todo");
  const [open, setOpen] = useState<Ticket | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(200).then(({ data }) => setRows((data ?? []) as Ticket[])); }, []);
  useEffect(load, [load]);
  useLive("support_tickets", "", load);
  const todo = rows.filter((t) => ["open", "in_progress"].includes(t.status));
  const shown = view === "todo" ? todo : rows.filter((t) => !["open", "in_progress"].includes(t.status));

  const answer = async (status: string) => {
    if (!open) return;
    setBusy(true);
    const { error } = await supabase.rpc("admin_answer_ticket", { p_id: open.id, p_status: status, p_reply: reply.trim() || undefined });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success(reply.trim() ? "Réponse envoyée à l'utilisateur" : "Statut mis à jour");
    setOpen(null); setReply(""); load();
  };

  return (
    <div className="space-y-3">
      <Filters value={view} onChange={(v) => setView(v as typeof view)} options={[["todo", "À traiter", todo.length], ["done", "Traités", rows.length - todo.length]]} />
      {!shown.length ? <Card><CardContent><Empty icon={Headphones} text={view === "todo" ? "Aucun ticket en attente." : "Aucun ticket traité."} /></CardContent></Card> : (
        <Card><CardContent className="divide-y p-0">
          {shown.map((t) => (
            <button key={t.id} type="button" onClick={() => setOpen(t)} className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-muted/50">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Headphones className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{t.subject}</span>{t.category && <Badge variant="outline" className="text-[10px]">{t.category}</Badge>}</span>
                <span className="line-clamp-1 block text-sm text-muted-foreground">{t.message}</span>
              </span>
              <span className="flex flex-col items-end gap-1"><Pill s={t.status === "in_progress" ? "processing" : t.status} label={TICKET[t.status]} /><span className="text-[11px] text-muted-foreground">{fmt(t.created_at)}</span></span>
            </button>
          ))}
        </CardContent></Card>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{open?.subject}</DialogTitle><DialogDescription>Reçu le {open ? fmt(open.created_at) : ""} · {open ? TICKET[open.status] : ""}</DialogDescription></DialogHeader>
          <p className="max-h-60 overflow-y-auto whitespace-pre-line rounded-xl bg-muted/50 p-3 text-sm">{open?.message}</p>
          <div><label htmlFor="tk-reply" className="text-sm font-medium">Réponse (envoyée en notification)</label>
            <Textarea id="tk-reply" rows={4} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Bonjour, …" /></div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => answer("in_progress")}>Prendre en charge</Button>
            <Button variant="outline" disabled={busy} onClick={() => answer("closed")}>Fermer</Button>
            <Button disabled={busy} onClick={() => answer("resolved")}>{reply.trim() ? "Répondre et résoudre" : "Marquer résolu"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
