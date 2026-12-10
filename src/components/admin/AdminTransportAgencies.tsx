// Admin: rental companies waiting for verification (licence number, fleet size, drivers), approve / refuse / suspend.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { errMsg } from "@/lib/ai";
import { mrpc } from "@/lib/mobility";
import { AGENCY_STATUS, type Agency } from "@/lib/mobility-spaces";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Row = Pick<Agency, "id" | "name" | "slug" | "city" | "country" | "license_number" | "status" | "review_note" | "created_at"> & { owner_name: string; vehicles: number; drivers: number };

export default function AdminTransportAgencies() {
  const [rows, setRows] = useState<Row[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = useCallback(() => mrpc<Row[]>("admin_mobility_agencies").then(setRows).catch((e) => toast.error(errMsg(e))), []);
  useEffect(() => { load(); }, [load]);
  const review = async (id: string, status: string) => {
    try { await mrpc("admin_review_agency", { p_agency: id, p_status: status, p_note: notes[id] || null }); toast.success("Décision enregistrée"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="text-base">Agences de location ({rows.filter((r) => r.status === "pending").length} à vérifier)</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">Aucune agence.</p> : rows.map((r) => (
          <div key={r.id} className="space-y-2 rounded-lg border p-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{r.name} · {r.city} ({r.country}) · {r.owner_name}</p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${AGENCY_STATUS[r.status].tone}`}>{AGENCY_STATUS[r.status].label}</span>
            </div>
            <p className="text-xs text-muted-foreground">Agrément : {r.license_number ?? "non renseigné"} · {r.vehicles} véhicule(s) · {r.drivers} chauffeur(s) · depuis le {new Date(r.created_at).toLocaleDateString("fr-FR")}
              {r.status === "approved" && <> · <Link className="text-primary underline" to={`/transport/agence/${r.slug}`}>page publique</Link></>}</p>
            <div className="flex flex-wrap gap-2">
              <Input className="h-9 min-w-[200px] flex-1" placeholder="Note pour l'agence (motif)" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} aria-label={`Note pour ${r.name}`} />
              {r.status !== "approved" && <Button size="sm" onClick={() => review(r.id, "approved")}>Valider</Button>}
              {r.status === "pending" && <Button size="sm" variant="outline" onClick={() => review(r.id, "rejected")}>Refuser</Button>}
              {r.status === "approved" && <Button size="sm" variant="outline" onClick={() => review(r.id, "suspended")}>Suspendre</Button>}
            </div>
          </div>
        ))}
      </CardContent></Card>
  );
}
