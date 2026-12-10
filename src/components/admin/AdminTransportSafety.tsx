// Admin → Transport safety: open SOS alerts, drivers' papers to check, riders suspended by ratings.
import { pollMs } from "@/lib/net";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { DOC_LABEL, KINDS, mrpc, type DocType } from "@/lib/mobility";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { askSecondApproval } from "@/components/admin/AdminStaff";
import { FileText, MapPin, Siren } from "lucide-react";

type Sos = { id: string; trip_id: string; code: string; kind: string; status: string; who: "rider" | "driver"; name: string; rider: string; driver: string; plate: string | null;
  lat: number | null; lng: number | null; live_lat: number | null; live_lng: number | null; live_at: string | null; note: string | null; created_at: string; pickup_address: string; dropoff_address: string | null };
type Doc = { id: string; vehicle_id: string; doc_type: DocType; file_path: string; expires_at: string; make: string; plate: string; kind: string; owner_name: string; created_at: string };
type Safety = { sos: Sos[]; documents: Doc[]; suspended_riders: { user_id: string; name: string; rating: number; count: number; until: string }[]; expiring: number };

const osm = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
const t = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function AdminTransportSafety() {
  const [s, setS] = useState<Safety | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = useCallback(() => { mrpc<Safety>("admin_mobility_safety").then(setS).catch((e) => toast.error(errMsg(e))); }, []);
  useEffect(() => { load(); const id = setInterval(load, pollMs(30000)); return () => clearInterval(id); }, [load]);

  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try { await mrpc(fn, args); toast.success(ok); load(); } catch (e) {
      if (fn === "admin_lift_rider_suspension" && (await askSecondApproval(e, fn, { user: args.p_user }))) return;
      toast.error(errMsg(e));
    }
  };
  const view = async (path: string) => {
    const { data, error } = await supabase.storage.from("kyc-documents").createSignedUrl(path, 120);
    if (error || !data) return toast.error("Fichier introuvable");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  if (!s) return null;
  return (
    <div className="space-y-4">
      {s.sos.length > 0 && (
        <Card className="border-red-500/60 bg-red-500/[0.04]"><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base text-red-700 dark:text-red-300"><Siren className="h-5 w-5" />Alertes SOS ouvertes ({s.sos.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {s.sos.map((a) => {
              const lat = a.live_lat ?? a.lat, lng = a.live_lng ?? a.lng;
              return (
                <div key={a.id} className="space-y-1 rounded-lg border border-red-500/30 p-3 text-sm">
                  <p className="font-medium">#{a.code} · {KINDS.find((k) => k.value === a.kind)?.label ?? a.kind} · alerte du {a.who === "rider" ? "client" : "chauffeur"} {a.name} · {t(a.created_at)}</p>
                  <p className="text-muted-foreground">Client {a.rider} · chauffeur {a.driver}{a.plate ? ` · plaque ${a.plate}` : ""} · {a.pickup_address}{a.dropoff_address ? ` → ${a.dropoff_address}` : ""}</p>
                  {a.note && <p>« {a.note} »</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    {lat != null && lng != null && <Button size="sm" variant="outline" asChild><a href={osm(lat, lng)} target="_blank" rel="noreferrer"><MapPin className="mr-1 h-4 w-4" />Position {a.live_at ? `(${t(a.live_at)})` : ""}</a></Button>}
                    <Input className="h-8 max-w-xs" placeholder="Suite donnée (police, appel…)" value={notes[a.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))} />
                    <Button size="sm" onClick={() => run("admin_handle_sos", { p_sos: a.id, p_note: notes[a.id] || null }, "Alerte traitée")}>Marquer traitée</Button>
                  </div>
                </div>
              );
            })}
          </CardContent></Card>
      )}

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Papiers des chauffeurs à vérifier ({s.documents.length}){s.expiring > 0 ? <span className="ml-2 text-xs font-normal text-amber-700 dark:text-amber-300">{s.expiring} expirent sous 15 jours</span> : null}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {s.documents.length === 0 && <p className="text-sm text-muted-foreground">Rien à vérifier.</p>}
          {s.documents.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm">
              <span className="min-w-0 flex-1">{DOC_LABEL[d.doc_type]} · {d.make} <span className="font-mono">{d.plate}</span> · {d.owner_name} · expire le {new Date(d.expires_at).toLocaleDateString("fr-FR")}</span>
              <Button size="sm" variant="outline" onClick={() => view(d.file_path)}><FileText className="mr-1 h-4 w-4" />Voir</Button>
              <Input className="h-8 w-48" placeholder="Motif si refus" value={notes[d.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [d.id]: e.target.value }))} />
              <Button size="sm" onClick={() => run("admin_review_mobility_document", { p_doc: d.id, p_status: "approved", p_note: null }, "Document validé")}>Valider</Button>
              <Button size="sm" variant="outline" onClick={() => run("admin_review_mobility_document", { p_doc: d.id, p_status: "rejected", p_note: notes[d.id] || "Illisible ou non conforme" }, "Document refusé")}>Refuser</Button>
            </div>
          ))}
        </CardContent></Card>

      {s.suspended_riders.length > 0 && (
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">Clients suspendus par les notes ({s.suspended_riders.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {s.suspended_riders.map((r) => (
              <div key={r.user_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{r.name} · ★ {r.rating} sur {r.count} course(s) · jusqu'au {new Date(r.until).toLocaleDateString("fr-FR")}</span>
                <Button size="sm" variant="outline" onClick={() => run("admin_lift_rider_suspension", { p_user: r.user_id }, "Suspension levée")}>Lever la suspension</Button>
              </div>
            ))}
          </CardContent></Card>
      )}
    </div>
  );
}
