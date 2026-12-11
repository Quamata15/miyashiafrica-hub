// Admin: listings to check (automatic flags, reports), private documents, agencies, contract disputes split by MIYASHI.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { InvoiceLink } from "@/components/RepairInvoice";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { DEAL_KIND, DOC_TYPES, rrpc, typeLabel, type ListingCard } from "@/lib/realestate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSync } from "@/lib/sync";

type Queue = {
  pending: (ListingCard & { description: string; review_note: string | null; photos: string[]; owner_name: string | null; flags: { reason: string; keyword?: string }[][]; reports: number })[];
  documents: { id: string; doc_type: string; file_path: string; created_at: string; listing_ref: string; listing_title: string; owner_name: string | null }[];
  agencies: { id: string; name: string; slug: string; city: string; license_number: string | null; status: string; created_at: string; owner_name: string | null; listings: number }[];
  disputes: { id: string; ref: string; kind: "lease" | "stay" | "sale"; escrow_held: number; deposit_held: number; dispute_reason: string | null; deposit_withheld: number | null;
    withheld_reason: string | null; deposit_invoice_path?: string | null; deposit_invoice_amount?: number | null; tenant_name: string | null; host_name: string | null; listing_ref: string }[];
  stats: { published: number; deals_month: number; escrow: number; commission_month: number };
};

export default function AdminRealEstate() {
  const [q, setQ] = useState<Queue | null>(null);
  const load = useCallback(() => { rrpc<Queue>("re_admin_queue").then(setQ).catch((e) => toast.error(errMsg(e))); }, []);
  useSync(() => load());
  useEffect(load, [load]);
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { try { await rrpc(fn, args); toast.success(ok); load(); } catch (e) { toast.error(errMsg(e)); } };
  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage.from("property-documents").createSignedUrl(path, 120);
    if (error || !data) return toast.error("Document indisponible");
    window.open(data.signedUrl, "_blank", "noopener");
  };

  if (!q) return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[["Annonces en ligne", q.stats.published], ["Contrats payés ce mois", q.stats.deals_month], ["En séquestre", fcfa(q.stats.escrow)], ["Commission du mois", fcfa(q.stats.commission_month)]].map(([l, v]) =>
          <Card key={l as string}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="font-display text-lg font-bold">{v}</p></CardContent></Card>)}
      </div>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Annonces à vérifier ({q.pending.length})</CardTitle></CardHeader><CardContent className="space-y-3">
        {q.pending.length === 0 && <p className="text-sm text-muted-foreground">Rien à vérifier.</p>}
        {q.pending.map((l) => <PendingRow key={l.id} l={l} run={run} />)}
      </CardContent></Card>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Documents à contrôler ({q.documents.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
        {q.documents.length === 0 && <p className="text-muted-foreground">Aucun document en attente.</p>}
        {q.documents.map((d) => <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
          <FileText className="h-4 w-4" /><span className="flex-1">{DOC_TYPES[d.doc_type] ?? d.doc_type} · {d.listing_ref} · {d.listing_title} · {d.owner_name ?? "—"}</span>
          <Button size="sm" variant="outline" onClick={() => openDoc(d.file_path)}>Ouvrir</Button>
          <Button size="sm" onClick={() => run("re_admin_review_document", { p_doc: d.id, p_status: "approved" }, "Document validé")}>Valider</Button>
          <Button size="sm" variant="ghost" onClick={() => { const n = prompt("Motif du refus"); if (n) run("re_admin_review_document", { p_doc: d.id, p_status: "rejected", p_note: n }, "Document refusé"); }}>Refuser</Button>
        </div>)}
      </CardContent></Card>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Agences immobilières ({q.agencies.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
        {q.agencies.map((a) => <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
          <span className="flex-1"><b>{a.name}</b> · {a.city} · agrément {a.license_number ?? "—"} · {a.owner_name ?? "—"} · {a.listings} annonce(s) · <i>{a.status}</i></span>
          {a.status !== "approved" && <Button size="sm" onClick={() => run("re_admin_review_agency", { p_agency: a.id, p_status: "approved" }, "Agence validée")}>Valider</Button>}
          {a.status === "pending" && <Button size="sm" variant="outline" onClick={() => { const n = prompt("Motif du refus"); if (n) run("re_admin_review_agency", { p_agency: a.id, p_status: "rejected", p_note: n }, "Agence refusée"); }}>Refuser</Button>}
          {a.status === "approved" && <><Button size="sm" variant="ghost" asChild><Link to={`/immobilier/agence/${a.slug}`}>Page</Link></Button>
            <Button size="sm" variant="ghost" className="text-red-600" onClick={() => { const n = prompt("Motif de la suspension"); if (n) run("re_admin_review_agency", { p_agency: a.id, p_status: "suspended", p_note: n }, "Agence suspendue, annonces en pause"); }}>Suspendre</Button></>}
        </div>)}
      </CardContent></Card>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Litiges ({q.disputes.length})</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
        {q.disputes.length === 0 && <p className="text-muted-foreground">Aucun litige.</p>}
        {q.disputes.map((d) => <DisputeRow key={d.id} d={d} run={run} />)}
      </CardContent></Card>
    </div>
  );
}

type Run = (fn: string, args: Record<string, unknown>, ok: string) => Promise<void>;

function PendingRow({ l, run }: { l: Queue["pending"][number]; run: Run }) {
  const [note, setNote] = useState("");
  const reasons = l.flags.flat();
  return (
    <div className="space-y-2 rounded-xl border p-3 text-sm">
      <div className="flex flex-wrap gap-2">{l.photos.slice(0, 6).map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="h-16 w-20 rounded object-cover" /></a>)}</div>
      <p><Link to={`/immobilier/annonce/${l.ref}`} className="font-semibold hover:underline">{l.title}</Link> · {typeLabel(l.property_type)} · {fcfa(l.price)} · {l.district}, {l.city} · par {l.owner_name ?? "—"}{l.agency ? ` (${l.agency.name})` : ""}</p>
      <p className="line-clamp-3 text-xs text-muted-foreground">{l.description}</p>
      {(reasons.length > 0 || l.reports > 0) && <p className="flex items-start gap-1 text-xs text-amber-700"><AlertTriangle className="h-3 w-3 shrink-0" />{[...reasons.map((r) => r.reason + (r.keyword ? ` (« ${r.keyword} »)` : "")), l.reports ? `${l.reports} signalement(s)` : null].filter(Boolean).join(" · ")}</p>}
      {l.review_note && <p className="text-xs">Note : {l.review_note}</p>}
      <div className="flex flex-wrap gap-2">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Motif (obligatoire pour refuser)" className="min-w-48 flex-1" />
        <Button size="sm" onClick={() => run("re_admin_review_listing", { p_listing: l.id, p_status: "published", p_note: note || null }, "Annonce publiée")}>Publier</Button>
        <Button size="sm" variant="outline" disabled={note.trim().length < 5} onClick={() => run("re_admin_review_listing", { p_listing: l.id, p_status: "rejected", p_note: note }, "Annonce refusée")}>Refuser</Button>
      </div>
    </div>
  );
}

function DisputeRow({ d, run }: { d: Queue["disputes"][number]; run: Run }) {
  const held = d.escrow_held + d.deposit_held;
  const [toTenant, setToTenant] = useState(Math.round(held / 2)), [note, setNote] = useState("");
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <p><b>{DEAL_KIND[d.kind]} {d.ref}</b> · {d.listing_ref} · locataire / acheteur : {d.tenant_name ?? "—"} · propriétaire : {d.host_name ?? "—"} · bloqué : <b>{fcfa(held)}</b></p>
      {d.dispute_reason && <p className="text-xs">Motif : {d.dispute_reason}</p>}
      {d.deposit_withheld != null && <p className="text-xs text-muted-foreground">Retenue proposée sur caution : {fcfa(d.deposit_withheld)} · {d.withheld_reason}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {d.deposit_invoice_path ? <>Facture des réparations : <b>{fcfa(d.deposit_invoice_amount ?? 0)}</b><InvoiceLink path={d.deposit_invoice_path} /></> : <span className="text-muted-foreground">Aucune facture de réparation : la caution revient au locataire.</span>}
        <span className="text-muted-foreground">Maximum au propriétaire : {fcfa(d.escrow_held + Math.min(d.deposit_held, d.deposit_invoice_amount ?? 0))}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs">Au locataire <Input type="number" min={0} max={held} value={toTenant} onChange={(e) => setToTenant(Math.max(0, Math.min(held, Number(e.target.value) || 0)))} className="inline-block w-32" /></label>
        <span className="text-xs">Au propriétaire : {fcfa(held - toTenant)}</span>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Décision motivée" className="min-w-48 flex-1" />
        <Button size="sm" disabled={note.trim().length < 5} onClick={() => run("re_admin_resolve_deal", { p_deal: d.id, p_to_tenant: toTenant, p_to_host: held - toTenant, p_note: note }, "Litige tranché")}>Trancher</Button>
      </div>
    </div>
  );
}
