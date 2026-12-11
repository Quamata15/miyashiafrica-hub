// The sender's parcels: live follow-up from acceptance, hand-over by the driver's agent code,
// the code and the tracking link for the recipient, the QR label to stick on the parcel.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { PARCEL_STATUS, PAYER_LABELS } from "@/lib/delivery";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import LiveCourse from "@/components/delivery/LiveCourse";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ChevronDown, Copy, MapPin, Package, Plus, Printer, Share2, X } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { useSync } from "@/lib/sync";

type ParcelRow = Tables<"parcels">;
const ACTIVE = ["pending", "accepted", "picked_up"];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

async function printLabel(p: ParcelRow) {
  const qr = await QRCode.toDataURL(`${window.location.origin}/colis/${p.qr_token}`, { width: 320, margin: 1 });
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Colis ${esc(p.ref)}</title><style>
    body{font-family:system-ui,sans-serif;display:flex;justify-content:center;padding:16px}
    .l{width:90mm;border:2px solid #111;border-radius:4mm;padding:5mm;text-align:center}
    h1{margin:0;font-size:6mm;letter-spacing:1mm} .r{font-family:monospace;font-size:5mm;font-weight:800;margin:2mm 0}
    img{width:55mm;height:55mm} p{margin:1mm 0;font-size:3.2mm} .f{font-weight:800;color:#b91c1c}
  </style></head><body><div class="l"><h1>MIYASHI</h1><div class="r">${esc(p.ref)}</div><img loading="lazy" decoding="async" src="${qr}" alt="">
    ${p.fragile ? '<p class="f">⚠ FRAGILE</p>' : ""}<p>Scannez à la réception · ne pas retirer cette étiquette</p></div>
    <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

function ParcelCard({ p, deliveryId, open, onToggle, onChange }: { p: ParcelRow; deliveryId?: string; open: boolean; onToggle: () => void; onChange: () => void }) {
  const active = ACTIVE.includes(p.status);
  const trackUrl = `${window.location.origin}/suivi/${p.track_token}`;
  const shareText = `Votre colis MIYASHI ${p.ref} arrive. Suivez le livreur : ${trackUrl}\nDonnez ce code au livreur uniquement quand vous avez le colis en main : ${p.handover_code}`;
  const cancel = async () => {
    if (!window.confirm("Annuler cet envoi ?")) return;
    const { error } = await supabase.rpc("cancel_parcel", { p_id: p.id });
    if (error) return toast.error(errMsg(error));
    toast.success(p.payer === "wallet" ? "Envoi annulé : la livraison est remboursée sur votre portefeuille" : "Envoi annulé");
    onChange();
  };
  return (
    <Card id={p.id} className={open ? "border-primary/40" : ""}>
      <CardContent className="space-y-3 p-4">
        <button type="button" className="flex w-full items-start gap-3 text-left" onClick={onToggle} aria-expanded={open}>
          <span className="rounded-xl bg-primary/10 p-2"><Package className="h-5 w-5 text-primary" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold">{p.ref}</span>
              <Badge variant={p.status === "delivered" ? "secondary" : p.status === "cancelled" ? "outline" : "default"}>{PARCEL_STATUS[p.status] ?? p.status}</Badge>
            </span>
            <span className="block truncate font-medium">{p.description}</span>
            <span className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{p.dropoff_address}{p.recipient_name ? ` · ${p.recipient_name}` : ""}</span>
          </span>
          <span className="text-right text-sm font-semibold">{fcfa(Number(p.price))}<ChevronDown className={`ml-auto mt-1 h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} /></span>
        </button>
        {open && (
          <div className="space-y-3 border-t border-foreground/10 pt-3">
            {active && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">Code à donner au destinataire</p>
                  <p className="font-mono text-2xl font-bold tracking-[0.3em]">{p.handover_code}</p>
                  <p className="text-[11px] text-muted-foreground">Il le donne au livreur seulement quand il a le colis : c'est la preuve de livraison.</p>
                </div>
                <div className="flex flex-col justify-center gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer"><Share2 className="mr-1.5 h-4 w-4" />Envoyer au destinataire</a>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(shareText).then(() => toast.success("Copié"))}><Copy className="mr-1.5 h-4 w-4" />Copier le lien et le code</Button>
                  <Button size="sm" variant="ghost" onClick={() => printLabel(p)}><Printer className="mr-1.5 h-4 w-4" />Imprimer l'étiquette QR</Button>
                </div>
              </div>
            )}
            {deliveryId && p.status !== "cancelled" && <LiveCourse deliveryId={deliveryId} canHandover onChange={onChange} />}
            <p className="text-xs text-muted-foreground">
              Retrait : {p.pickup_address} · {PAYER_LABELS[p.payer] ?? p.payer} · {p.vehicle_type} · {p.distance_km} km
            </p>
            {p.status === "pending" && <Button size="sm" variant="outline" className="text-destructive" onClick={cancel}><X className="mr-1.5 h-4 w-4" />Annuler l'envoi</Button>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function MyParcels() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const fresh = params.get("nouveau") ?? params.get("colis");
  const [rows, setRows] = useState<ParcelRow[] | null>(null);
  const [rides, setRides] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(fresh);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("parcels").select("*").eq("sender_id", user.id).order("created_at", { ascending: false }).limit(50);
    setRows(data ?? []);
    const ids = (data ?? []).map((p) => p.id);
    if (!ids.length) return;
    const { data: d } = await supabase.from("delivery_requests").select("id, parcel_id, created_at").in("parcel_id", ids).order("created_at");
    setRides(Object.fromEntries((d ?? []).map((x) => [x.parcel_id as string, x.id])));
  }, [user]);
  useSync(() => load());
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (fresh && rows) document.getElementById(fresh)?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [fresh, rows]);

  return (
    <PageShell title="Mes expéditions" description="Suivez vos colis en direct et remettez-les au livreur avec son code agent."
      actions={<Button asChild><Link to="/expedier"><Plus className="mr-1.5 h-4 w-4" />Expédier un colis</Link></Button>}>
      {rows === null ? <p className="text-sm text-muted-foreground">Chargement…</p>
        : rows.length === 0 ? (
          <EmptyState icon={<Package className="h-8 w-8" />} title="Aucune expédition">
            <Button asChild className="mt-3"><Link to="/expedier">Expédier mon premier colis</Link></Button>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {rows.map((p) => <ParcelCard key={p.id} p={p} deliveryId={rides[p.id]} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onChange={load} />)}
          </div>
        )}
    </PageShell>
  );
}
