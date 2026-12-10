// Owner tools under each vehicle: papers with expiry dates, and for rentals the calendar and weekly / monthly prices.
import { T } from "@/lib/i18n";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { DOC_LABEL, mrpc, type DocType, type MobilityExtras, type Vehicle } from "@/lib/mobility";
import BusyCalendar from "./BusyCalendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { CalendarDays, FileCheck2, FileWarning, Loader2, Upload, X } from "lucide-react";

const DOC_TONE: Record<string, string> = {
  approved: "text-emerald-700 dark:text-emerald-300", pending: "text-amber-700 dark:text-amber-300",
  rejected: "text-red-700 dark:text-red-300", expired: "text-red-700 dark:text-red-300",
};
const DOC_STATUS: Record<string, string> = { approved: "Validé", pending: "En vérification", rejected: "Refusé", expired: "Expiré" };
const fr = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR");

function DocRow({ vehicle, type, extras, required, onSaved }: { vehicle: Vehicle; type: DocType; extras: MobilityExtras; required: boolean; onSaved: () => void }) {
  const { user } = useAuth();
  const doc = extras.documents.find((d) => d.vehicle_id === vehicle.id && d.doc_type === type);
  const [file, setFile] = useState<File | null>(null);
  const [exp, setExp] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const send = async () => {
    if (!user || !file || !exp) return toast.error("Choisissez le fichier et sa date d'expiration");
    setBusy(true);
    try {
      const path = await uploadFile("kyc-documents", user.id, file, { publicUrl: false });
      await mrpc("save_mobility_document", { p_vehicle: vehicle.id, p_type: type, p_path: path, p_expires: exp });
      toast.success("Document envoyé : MIYASHI le vérifie");
      setOpen(false); setFile(null); setExp(""); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const soon = doc && doc.status === "approved" && Date.parse(doc.expires_at) - Date.now() < 30 * 864e5;
  return (
    <li className="rounded-md border border-border p-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">{DOC_LABEL[type]}{required ? " *" : " (facultatif)"}</span>
        <span className="flex items-center gap-2">
          {doc ? <span className={DOC_TONE[doc.status]}>{DOC_STATUS[doc.status]} · expire le {fr(doc.expires_at)}{soon ? " ⚠️" : ""}</span> : <span className="text-muted-foreground"><T>Non envoyé</T></span>}
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setOpen((o) => !o)}>{doc ? "Remplacer" : "Envoyer"}</Button>
        </span>
      </div>
      {doc?.review_note && doc.status === "rejected" && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{doc.review_note}</p>}
      {open && (
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px_auto] sm:items-end">
          <div><Label className="text-xs" htmlFor={`f-${vehicle.id}-${type}`}>Photo ou PDF lisible</Label>
            <Input id={`f-${vehicle.id}-${type}`} type="file" accept="image/*,application/pdf" className="h-9" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <div><Label className="text-xs" htmlFor={`e-${vehicle.id}-${type}`}>Expire le</Label>
            <Input id={`e-${vehicle.id}-${type}`} type="date" className="h-9" value={exp} min={new Date(Date.now() + 864e5).toISOString().slice(0, 10)} onChange={(e) => setExp(e.target.value)} /></div>
          <Button size="sm" disabled={busy} onClick={send}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}</Button>
        </div>
      )}
    </li>
  );
}

function RentalTools({ vehicle: v, extras, onSaved }: { vehicle: Vehicle; extras: MobilityExtras; onSaved: () => void }) {
  const [week, setWeek] = useState(v.price_per_week ? String(v.price_per_week) : "");
  const [month, setMonth] = useState(v.price_per_month ? String(v.price_per_month) : "");
  const [from, setFrom] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [tick, setTick] = useState(0);
  const blocks = extras.blocks.filter((b) => b.vehicle_id === v.id);

  const savePrices = async () => {
    try {
      await mrpc("set_rental_long_prices", { p_vehicle: v.id, p_week: week ? Number(week) : null, p_month: month ? Number(month) : null });
      toast.success("Prix longue durée enregistrés"); onSaved();
    } catch (e) { toast.error(errMsg(e)); }
  };
  // first tap = start, second tap = end of the period to block
  const onDay = async (day: string, busy: { type: string } | null) => {
    if (busy && !from) return toast.info(busy.type === "booked" ? "Jour déjà réservé par un client" : "Jour déjà bloqué : supprimez la période ci-dessous");
    if (!from) { setFrom(day); return; }
    const [s, e] = from <= day ? [from, day] : [day, from];
    setFrom(null);
    try {
      await mrpc("block_mobility_dates", { p_vehicle: v.id, p_start: s, p_end: e, p_reason: reason.trim() || null });
      toast.success(`Indisponible du ${fr(s)} au ${fr(e)}`); setReason(""); setTick((t) => t + 1); onSaved();
    } catch (err) { toast.error(errMsg(err)); }
  };
  const unblock = async (id: string) => {
    try { await mrpc("unblock_mobility_dates", { p_block: id }); setTick((t) => t + 1); onSaved(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-3">
      {v.self_drive && (
        <div>
          <p className="mb-1 text-xs font-medium"><T>Prix longue durée (sans chauffeur)</T></p>
          <div className="flex flex-wrap items-end gap-2">
            <div><Label className="text-xs" htmlFor={`w-${v.id}`}>Semaine</Label><Input id={`w-${v.id}`} inputMode="numeric" className="h-9 w-28" value={week} onChange={(e) => setWeek(e.target.value.replace(/\D/g, ""))} placeholder={v.price_per_day ? String(v.price_per_day * 6) : ""} /></div>
            <div><Label className="text-xs" htmlFor={`m-${v.id}`}>Mois</Label><Input id={`m-${v.id}`} inputMode="numeric" className="h-9 w-28" value={month} onChange={(e) => setMonth(e.target.value.replace(/\D/g, ""))} placeholder={v.price_per_day ? String(v.price_per_day * 22) : ""} /></div>
            <Button size="sm" variant="outline" onClick={savePrices}><T>Enregistrer</T></Button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Le client paie automatiquement le moins cher : jours, semaines ou mois{v.price_per_day ? ` (jour : ${fcfa(v.price_per_day)})` : ""}.</p>
        </div>
      )}
      <div>
        <p className="mb-1 flex items-center gap-1 text-xs font-medium"><CalendarDays className="h-3.5 w-3.5" /><T>Calendrier · touchez le premier puis le dernier jour pour bloquer une période</T></p>
        <Input className="mb-2 h-8 text-xs" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif (facultatif) : entretien, usage personnel…" />
        {from && <p className="mb-1 text-xs text-primary">Début : {fr(from)} · touchez le dernier jour <button type="button" className="underline" onClick={() => setFrom(null)}><T>annuler</T></button></p>}
        <BusyCalendar vehicleId={v.id} refresh={tick} onDay={onDay} selStart={from ?? undefined} selEnd={from ?? undefined} />
        {blocks.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs">
            {blocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between rounded bg-muted px-2 py-1">
                <span>{fr(b.start_date)} → {fr(b.end_date)}{b.reason ? ` · ${b.reason}` : ""}</span>
                <button type="button" aria-label="Rendre disponible" onClick={() => unblock(b.id)}><X className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function VehicleTools({ vehicle: v, extras, onSaved }: { vehicle: Vehicle; extras: MobilityExtras | null; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  if (!extras) return null;
  const st = extras.docs_state[v.id];
  const required = st?.required ?? [];
  const types: DocType[] = ["license", "registration", "insurance", "inspection"].filter((t) => required.includes(t as DocType) || t === "inspection") as DocType[];
  return (
    <div className="border-t border-border pt-2">
      <button type="button" className="flex w-full items-center justify-between text-xs" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-1">
          {st?.state === "verified" ? <><FileCheck2 className="h-3.5 w-3.5 text-emerald-600" /><T>Papiers vérifiés</T></>
            : st?.state === "expired" ? <><FileWarning className="h-3.5 w-3.5 text-red-600" /><span className="text-red-700 dark:text-red-300"><T>Un papier a expiré : véhicule hors ligne</T></span></>
            : <><FileWarning className="h-3.5 w-3.5 text-amber-600" /><T>Papiers à envoyer</T></>}
        </span>
        <span className="text-primary underline">{open ? "Fermer" : v.kind === "rental" ? "Papiers, prix et calendrier" : "Mes papiers"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <ul className="space-y-1.5">{types.map((t) => <DocRow key={t} vehicle={v} type={t} extras={extras} required={required.includes(t)} onSaved={onSaved} />)}</ul>
          <p className="text-[11px] text-muted-foreground">Fichiers privés : seuls vous et l'équipe MIYASHI les voient. Rappel {15} jours avant l'expiration ; un papier expiré met le véhicule hors ligne.</p>
          {v.kind === "rental" && <RentalTools vehicle={v} extras={extras} onSaved={onSaved} />}
        </div>
      )}
    </div>
  );
}
