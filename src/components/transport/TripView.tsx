// One trip, seen by the customer or the provider: status, live map, vehicle, short messages, cancel, rate, report.
import { pollMs } from "@/lib/net";
import { useCallback, useEffect, useRef, useState } from "react";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { supabase } from "@/integrations/supabase/client";
import SafetyBar from "./SafetyBar";
import InspectionPanel from "./InspectionPanel";
import { ACTIVE, mrpc, serviceLabel, STATUS_LABEL, STATUS_TONE, vehicleName, when, type Trip } from "@/lib/mobility";
import LiveMap from "@/components/delivery/LiveMap";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { BadgeCheck, Flag, Loader2, MessageCircle, Send, Star, X } from "lucide-react";

const STEPS: { key: string; label: string }[] = [
  { key: "accepted", label: "Accepté" }, { key: "arrived", label: "Sur place" }, { key: "in_progress", label: "En route" }, { key: "completed", label: "Arrivé" },
];
const RENTAL_STEPS = [{ key: "accepted", label: "Confirmée" }, { key: "in_progress", label: "Véhicule remis" }, { key: "completed", label: "Rendu" }];
const ORDER = ["open", "requested", "accepted", "arrived", "in_progress", "completed"];

export function TripStepper({ trip }: { trip: Pick<Trip, "kind" | "status"> }) {
  const steps = trip.kind === "rental" ? RENTAL_STEPS : STEPS;
  const at = trip.status === "disputed" ? ORDER.length - 1 : ORDER.indexOf(trip.status);
  if (at < 0) return null;
  return (
    <ol className="flex items-center gap-1" aria-label="Étapes">
      {steps.map((s, i) => {
        const done = ORDER.indexOf(s.key) <= at;
        return (
          <li key={s.key} className="flex flex-1 flex-col items-center gap-1">
            <span className={`h-1.5 w-full rounded-full ${done ? "bg-primary" : "bg-muted"}`} />
            <span className={`text-[11px] ${done ? "font-medium text-foreground" : "text-muted-foreground"}`}>{i + 1}. {s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function TripView({ tripId, onChanged, compact }: { tripId: string; onChanged?: () => void; compact?: boolean }) {
  const [t, setT] = useState<Trip | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState("");
  const [report, setReport] = useState<string | null>(null);
  const [riderStars, setRiderStars] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => mrpc<Trip>("get_mobility_trip", { p_trip: tripId }).then(setT).catch((e) => setErr(errMsg(e))), [tripId]);
  useEffect(() => { load(); }, [load]);
  const live = !!t && ACTIVE.includes(t.status);
  // Live updates: Supabase Realtime pushes every change of the trip and new messages (row level security applies);
  // a slow poll stays as a safety net when the realtime connection drops.
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(load, 300); };
    const channel = supabase.channel(`trip-${tripId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "mobility_trips", filter: `id=eq.${tripId}` }, soon)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mobility_messages", filter: `trip_id=eq.${tripId}` }, soon)
      .subscribe();
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, pollMs(30000));
    return () => { clearInterval(id); clearTimeout(timer); supabase.removeChannel(channel); };
  }, [live, load, tripId]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [t?.messages.length]);

  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await mrpc(fn, args); toast.success(ok); await load(); onChanged?.(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (err) return <p className="text-sm text-destructive">{err}</p>;
  if (!t) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const rider = t.role === "rider";
  const pickup = t.pickup_lat != null ? { lat: t.pickup_lat, lng: t.pickup_lng as number } : null;
  const drop = t.dropoff_lat != null ? { lat: t.dropoff_lat, lng: t.dropoff_lng as number } : null;
  const driver = t.provider_position ? { lat: t.provider_position.lat, lng: t.provider_position.lng } : null;
  const chatOpen = !!t.provider && ["requested", "accepted", "arrived", "in_progress"].includes(t.status);
  const canCancel = ["open", "requested", "accepted", "arrived"].includes(t.status);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{serviceLabel(t)} <span className="font-mono text-xs text-muted-foreground">#{t.code}</span></p>
          <p className="text-sm text-muted-foreground">{t.pickup_address}{t.dropoff_address ? ` → ${t.dropoff_address}` : ""}</p>
          <p className="text-xs text-muted-foreground">
            {when(t.start_at)}{t.end_at && t.kind !== "car" ? ` → ${when(t.end_at)}` : ""}{t.distance_km ? ` · ${t.distance_km} km` : ""}{t.hours && t.kind === "car" ? ` · ${t.hours} h` : ""}
            {t.passengers > 1 ? ` · ${t.passengers} passagers` : ""}
          </p>
        </div>
        <div className="text-right">
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
          <p className="mt-1 text-lg font-bold">{fcfa(t.price)}</p>
          <p className="text-[11px] text-muted-foreground">{t.payment_mode === "cash" ? "En espèces (ancienne course)" : t.payment_mode === "company" ? "Facturé à l'entreprise" : "Payé par portefeuille MIYASHI"}{t.deposit > 0 ? ` · caution ${fcfa(t.deposit)}` : ""}</p>
          {!!t.promo_discount && rider && <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Code promo : -{fcfa(t.promo_discount)} (vous payez {fcfa(t.price - t.promo_discount)})</p>}
        </div>
      </div>

      <TripStepper trip={t} />

      {t.status === "open" && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          Les {t.kind === "zem" ? "zems" : "chauffeurs"} proches sont prévenus. Dès que l'un accepte, vous voyez son nom, son véhicule, sa plaque et sa position.
        </p>
      )}
      {t.status === "requested" && rider && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          Le loueur doit confirmer la disponibilité. Votre argent reste bloqué chez MIYASHI et vous est rendu s'il refuse ou ne répond pas.
        </p>
      )}

      {(t.provider || t.vehicle) && (
        <Card><CardContent className="flex items-center gap-3 p-3">
          {t.vehicle?.photo_url ? <img src={t.vehicle.photo_url} alt="" className="h-14 w-20 rounded-md object-cover" loading="lazy" />
            : t.provider?.photo_url ? <img src={t.provider.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" loading="lazy" />
            : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-xl">{t.kind === "zem" ? "🛵" : "🚗"}</div>}
          <div className="min-w-0 flex-1 text-sm">
            {t.provider && <p className="font-medium">{rider ? (t.kind === "rental" ? "Loueur" : "Chauffeur") : "Vous"} : {t.provider.name}
              {t.provider.verified && <BadgeCheck className="ml-1 inline h-4 w-4 text-emerald-600" aria-label="Identité vérifiée" />}</p>}
            {!rider && <p className="font-medium">Client : {t.rider_name}
              {t.rider_score && t.rider_score.count > 0 && <span className="ml-1 text-xs font-normal text-muted-foreground">★ {t.rider_score.rating} ({t.rider_score.count})</span>}</p>}
            {t.vehicle && <p className="text-muted-foreground">{vehicleName(t.vehicle)}{t.vehicle.seats ? ` · ${t.vehicle.seats} places` : ""}</p>}
            {t.vehicle?.plate && <p className="font-mono text-xs">Plaque : <span className="rounded bg-muted px-1.5 py-0.5 font-semibold">{t.vehicle.plate}</span></p>}
            {t.km_to_pickup != null && rider && <p className="text-xs text-sky-700 dark:text-sky-300">À {t.km_to_pickup} km de vous</p>}
          </div>
        </CardContent></Card>
      )}

      {!compact && (pickup || drop || driver) && live && <LiveMap pickup={pickup} destination={drop} driver={driver} phase={t.status === "in_progress" ? "to_dropoff" : undefined} />}

      {t.kind === "rental" && t.role !== "admin" && ["accepted", "in_progress", "completed", "disputed"].includes(t.status) && (
        <InspectionPanel tripId={t.id} status={t.status} side={t.role === "rider" ? "rider" : "provider"} />
      )}

      {t.role !== "admin" && ["accepted", "arrived", "in_progress"].includes(t.status) && (
        <SafetyBar tripId={t.id} code={t.code} sosOpen={t.sos_open} onSos={load} />
      )}

      {t.note && <p className="text-sm"><span className="text-muted-foreground">Note : </span>{t.note}</p>}
      {t.cancel_reason && <p className="text-sm text-muted-foreground">Motif : {t.cancel_reason}</p>}
      {t.dispute_reason && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-100">{t.dispute_reason}</p>}
      {t.resolution && <p className="text-sm text-muted-foreground">Décision : {t.resolution}</p>}

      {(chatOpen || t.messages.length > 0) && (
        <div className="rounded-xl border border-border">
          <p className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-medium"><MessageCircle className="h-4 w-4" />Messages</p>
          <div className="max-h-48 space-y-1.5 overflow-y-auto p-3">
            {t.messages.length === 0 && <p className="text-xs text-muted-foreground">Ex. « Je suis devant la pharmacie ». Les numéros de téléphone sont masqués : restez sur MIYASHI.</p>}
            {t.messages.map((m, i) => (
              <p key={i} className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ${m.mine ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>{m.body}</p>
            ))}
            <div ref={endRef} />
          </div>
          {chatOpen && (
            <form className="flex gap-2 border-t border-border p-2" onSubmit={(e) => { e.preventDefault(); const b = msg.trim(); if (!b) return; setMsg(""); act("send_mobility_message", { p_trip: t.id, p_body: b }, "Message envoyé"); }}>
              <Input value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={500} placeholder="Votre message" aria-label="Message" />
              <Button type="submit" size="icon" disabled={busy || !msg.trim()} aria-label="Envoyer"><Send className="h-4 w-4" /></Button>
            </form>
          )}
        </div>
      )}

      {rider && (t.status === "completed" || t.status === "disputed") && !t.rating && (
        <Card><CardContent className="space-y-2 p-3">
          <p className="text-sm font-medium">Notez {t.kind === "rental" ? "la location" : "la course"}</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Note">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} sur 5`} onClick={() => setStars(n)}>
                <Star className={`h-7 w-7 ${n <= stars ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
              </button>
            ))}
          </div>
          <Textarea rows={2} maxLength={300} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Un mot sur le chauffeur ou le véhicule (facultatif)" />
          <Button size="sm" disabled={!stars || busy} onClick={() => act("rate_mobility", { p_trip: t.id, p_rating: stars, p_review: review || null }, "Merci pour votre note")}>Envoyer la note</Button>
        </CardContent></Card>
      )}
      {t.rating ? <p className="text-sm">{rider ? "Votre note" : "Note du client"} : {"★".repeat(t.rating)}{t.review ? ` · « ${t.review} »` : ""}</p> : null}

      {t.role === "provider" && (t.status === "completed" || t.status === "disputed") && !t.rider_rating
        && t.completed_at && Date.now() - Date.parse(t.completed_at) < 7 * 86400000 && (
        <Card><CardContent className="space-y-2 p-3">
          <p className="text-sm font-medium">Notez le client</p>
          <p className="text-xs text-muted-foreground">Ponctualité, respect, paiement. Un client trop mal noté ne peut plus commander pendant 30 jours.</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Note du client">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={riderStars === n} aria-label={`${n} sur 5`} onClick={() => setRiderStars(n)}>
                <Star className={`h-7 w-7 ${n <= riderStars ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
              </button>
            ))}
          </div>
          <Button size="sm" disabled={!riderStars || busy} onClick={() => act("rate_mobility_rider", { p_trip: t.id, p_rating: riderStars, p_review: null }, "Client noté")}>Envoyer</Button>
        </CardContent></Card>
      )}
      {t.role === "provider" && t.rider_rating ? <p className="text-sm">Vous avez noté le client : {"★".repeat(t.rider_rating)}</p> : null}

      <div className="flex flex-wrap gap-2">
        {canCancel && (rider || t.kind !== "rental" || t.status !== "requested") && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => {
            const reason = window.prompt(rider ? "Pourquoi annulez-vous ? (facultatif)" : "Motif de l'annulation (le client est remboursé)") ;
            if (reason === null) return;
            act("cancel_mobility", { p_trip: t.id, p_reason: reason || null }, "Annulé");
          }}><X className="mr-1 h-4 w-4" />Annuler</Button>
        )}
        {rider && ["accepted", "arrived", "in_progress", "completed"].includes(t.status) && report === null && (
          <Button variant="ghost" size="sm" onClick={() => setReport("")}><Flag className="mr-1 h-4 w-4" />Signaler un problème</Button>
        )}
      </div>
      {rider && report !== null && (
        <Card><CardContent className="space-y-2 p-3">
          <Textarea rows={3} maxLength={500} value={report} onChange={(e) => setReport(e.target.value)} placeholder="Décrivez ce qui s'est passé : MIYASHI examine et peut vous rembourser" />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={busy || report.trim().length < 10} onClick={() => act("report_mobility", { p_trip: t.id, p_reason: report }, "Signalement envoyé à MIYASHI").then(() => setReport(null))}>Envoyer</Button>
            <Button size="sm" variant="ghost" onClick={() => setReport(null)}>Fermer</Button>
          </div>
        </CardContent></Card>
      )}
      {rider && canCancel && t.kind === "car" && ["accepted", "arrived"].includes(t.status) && (
        <p className="text-[11px] text-muted-foreground">Annulation gratuite pendant 3 minutes après l'acceptation, ensuite des frais peuvent être versés au chauffeur.</p>
      )}
      {rider && canCancel && t.kind === "rental" && t.status === "accepted" && (
        <p className="text-[11px] text-muted-foreground">Annulation gratuite jusqu'à 24 h avant le début, ensuite 20 % sont versés au loueur.</p>
      )}
    </div>
  );
}
