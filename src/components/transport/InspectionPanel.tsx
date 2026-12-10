// Check-in / check-out report of a rental: the owner (or his driver) records mileage, fuel, photos and damage,
// the customer signs it in the app or contests it. A signed report can no longer be changed.
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { uploadFile } from "@/lib/upload";
import { mrpc, type TripStatus } from "@/lib/mobility";
import type { Inspection } from "@/lib/mobility-spaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Camera, CheckCircle2, ClipboardCheck, Fuel, Gauge, Loader2, XCircle } from "lucide-react";
import { T, useT } from "@/lib/i18n";

const PHASE = { pickup: "État des lieux de départ", return: "État des lieux de retour" } as const;

export default function InspectionPanel({ tripId, status, side }: { tripId: string; status: TripStatus; side: "rider" | "provider" }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [list, setList] = useState<Inspection[] | null>(null);
  const [f, setF] = useState({ km: "", fuel: "50", damages: "", photos: [] as string[] });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => mrpc<Inspection[]>("mobility_trip_inspections", { p_trip: tripId }).then(setList).catch(() => setList([])), [tripId]);
  useEffect(() => { load(); }, [load]);

  const phase: "pickup" | "return" | null = status === "accepted" ? "pickup" : status === "in_progress"
    ? (list?.some((i) => i.phase === "pickup") ? "return" : "pickup") : null;
  const current = list?.find((i) => i.phase === phase);
  const canEdit = side === "provider" && phase && !(current && current.rider_ok !== null);

  const addPhoto = async (files: FileList | null) => {
    if (!files || !user) return;
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, 8 - f.photos.length)) urls.push(await uploadFile("product-media", user.id, file));
      setF((p) => ({ ...p, photos: [...p.photos, ...urls] }));
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!phase) return;
    setBusy(true);
    try {
      await mrpc("save_mobility_inspection", { p_trip: tripId, p_phase: phase, p_km: f.km ? Number(f.km) : null, p_fuel: Number(f.fuel), p_photos: f.photos, p_damages: f.damages || null });
      toast.success("État des lieux envoyé au client pour signature");
      load();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const sign = async (p: "pickup" | "return", ok: boolean) => {
    setBusy(true);
    try { await mrpc("sign_mobility_inspection", { p_trip: tripId, p_phase: p, p_ok: ok, p_note: ok ? null : note }); toast.success(ok ? "État des lieux signé" : "Contestation envoyée"); setNote(""); load(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (list === null) return <div className="flex justify-center p-3"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-3 rounded-xl border p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><ClipboardCheck className="h-4 w-4 text-primary" /><T>{"États des lieux"}</T></p>
      {list.length === 0 && !canEdit && <p className="text-xs text-muted-foreground"><T>{"Aucun état des lieux pour l'instant. Il se fait à la remise du véhicule, puis au retour."}</T></p>}
      {list.map((i) => (
        <div key={i.phase} className="space-y-1 rounded-lg bg-muted/40 p-2 text-sm">
          <p className="font-medium">{PHASE[i.phase]}</p>
          <p className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            {i.km !== null && <span className="flex items-center gap-1"><Gauge className="h-3 w-3" />{i.km.toLocaleString("fr-FR")} {" "}<T>{"km"}</T></span>}
            {i.fuel_pct !== null && <span className="flex items-center gap-1"><Fuel className="h-3 w-3" />{i.fuel_pct} %</span>}
          </p>
          {i.damages && <p className="text-xs"><T>{"Remarques :"}</T>{" "}{i.damages}</p>}
          {i.photos.length > 0 && <div className="flex gap-1 overflow-x-auto">{i.photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" loading="lazy" className="h-14 w-14 rounded object-cover" /></a>)}</div>}
          {i.rider_ok === true && <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3 w-3" /><T>{"Signé par le client"}</T></p>}
          {i.rider_ok === false && <p className="flex items-center gap-1 text-xs text-destructive"><XCircle className="h-3 w-3" /><T>{"Contesté :"}</T>{" "}{i.rider_note}</p>}
          {i.rider_ok === null && side === "rider" && (
            <div className="space-y-2 pt-1">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={trUi("Si quelque chose ne correspond pas, décrivez-le ici")} aria-label={trUi("Remarque sur l'état des lieux")} />
              <div className="flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => sign(i.phase, true)}><T>{"C'est conforme, je signe"}</T></Button>
                <Button size="sm" variant="outline" disabled={busy || note.trim().length < 5} onClick={() => sign(i.phase, false)}><T>{"Contester"}</T></Button>
              </div>
            </div>
          )}
          {i.rider_ok === null && side === "provider" && <p className="text-xs text-muted-foreground"><T>{"En attente de la signature du client."}</T></p>}
        </div>
      ))}
      {canEdit && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{current ? trUi("Modifier") : trUi("Faire")} l'{PHASE[phase!].charAt(0).toLowerCase() + PHASE[phase!].slice(1)}</p>
          <div className="grid grid-cols-2 gap-2">
            <div><Label htmlFor="ins-km"><T>{"Compteur (km)"}</T></Label><Input id="ins-km" inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value.replace(/\D/g, "") })} /></div>
            <div><Label htmlFor="ins-fuel"><T>{"Carburant :"}</T>{" "}{f.fuel} %</Label><input id="ins-fuel" type="range" min={0} max={100} step={5} value={f.fuel} onChange={(e) => setF({ ...f, fuel: e.target.value })} className="mt-3 w-full accent-primary" /></div>
          </div>
          <Textarea value={f.damages} onChange={(e) => setF({ ...f, damages: e.target.value })} rows={2} placeholder={trUi("Rayures, chocs, propreté, accessoires présents…")} aria-label={trUi("Remarques")} />
          <div className="flex flex-wrap items-center gap-2">
            {f.photos.map((u) => <img key={u} src={u} alt="" className="h-12 w-12 rounded object-cover" />)}
            {f.photos.length < 8 && (
              <label className="flex h-12 cursor-pointer items-center gap-1 rounded border border-dashed px-3 text-xs text-muted-foreground">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}<T>{"Photos"}</T><input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => addPhoto(e.target.files)} />
              </label>
            )}
          </div>
          <Button size="sm" disabled={busy} onClick={save}><T>{"Envoyer au client pour signature"}</T></Button>
        </div>
      )}
    </div>
  );
}
