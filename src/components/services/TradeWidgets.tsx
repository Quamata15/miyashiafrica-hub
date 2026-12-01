// Booking a hotel room (dates, availability, total) and asking for a real-estate visit.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { BedDouble, CalendarCheck, Home, MessageSquare } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Service = Tables<"services">;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const nightsBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);

export function StayBooking({ service }: { service: Service }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const today = iso(new Date());
  const [from, setFrom] = useState(iso(new Date(Date.now() + 86_400_000)));
  const [to, setTo] = useState(iso(new Date(Date.now() + 2 * 86_400_000)));
  const [guests, setGuests] = useState(1);
  const [notes, setNotes] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const nights = nightsBetween(from, to);

  useEffect(() => {
    if (nights < 1) return setLeft(0);
    supabase.rpc("room_availability", { p_service: service.id, p_check_in: from, p_check_out: to }).then(({ data }) => setLeft((data as number) ?? 0));
  }, [service.id, from, to, nights]);

  const book = async () => {
    if (!user) return navigate("/auth");
    if (!confirm(`${service.title} — ${nights} nuit(s) : ${fcfa((service.price ?? 0) * nights)} payés depuis votre portefeuille et bloqués jusqu'à la fin du séjour. Continuer ?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("book_stay", { p_service: service.id, p_check_in: from, p_check_out: to, p_guests: guests, p_notes: notes || undefined });
    setBusy(false);
    if (error) {
      toast.error(errMsg(error));
      if (error.message.includes("Solde")) navigate("/wallet");
      return;
    }
    toast.success("Réservation confirmée ! Annulation gratuite jusqu'à la veille de l'arrivée.");
    navigate("/dashboard?espace=acheteur");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><BedDouble className="h-4 w-4" />{service.capacity ?? 2} pers. max · {service.units} chambre(s) de ce type</div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label htmlFor="st-in">Arrivée</Label><Input id="st-in" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value >= to) setTo(iso(new Date(new Date(e.target.value).getTime() + 86_400_000))); }} /></div>
        <div><Label htmlFor="st-out">Départ</Label><Input id="st-out" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      <div><Label htmlFor="st-g">Personnes</Label><Input id="st-g" type="number" min={1} max={service.capacity ?? 10} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value)))} /></div>
      <Textarea rows={2} placeholder="Heure d'arrivée, demande particulière… (facultatif)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="rounded-xl bg-muted/50 p-3 text-sm">
        {nights >= 1 ? <>
          <p className="flex justify-between"><span>{fcfa(service.price ?? 0)} × {nights} nuit(s)</span><strong>{fcfa((service.price ?? 0) * nights)}</strong></p>
          <p className={left ? "text-emerald-600" : "text-destructive"}>{left == null ? "Vérification…" : left > 0 ? `${left} chambre(s) libre(s) à ces dates` : "Complet à ces dates"}</p>
        </> : <p className="text-destructive">Choisissez au moins une nuit</p>}
      </div>
      <Button size="lg" className="w-full rounded-xl" disabled={busy || nights < 1 || !left || !service.price} onClick={book}><CalendarCheck className="mr-2 h-5 w-5" />{busy ? "Réservation…" : "Réserver et payer"}</Button>
    </div>
  );
}

export function PropertyVisit({ service, onContact }: { service: Service; onContact: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const a = (service.attrs ?? {}) as { transaction?: string; property_type?: string; rooms?: number; surface?: number; district?: string; furnished?: boolean };
  const [at, setAt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    if (!user) return navigate("/auth");
    setBusy(true);
    const { error } = await supabase.rpc("request_visit", { p_service: service.id, p_at: new Date(at).toISOString(), p_note: note || undefined });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Demande envoyée : vous serez prévenu dès que la visite est confirmée"); setAt(""); setNote("");
  };
  const facts = [
    [a.transaction === "vente" ? "Vente" : "Location", ""], [a.property_type, ""], [a.rooms, " pièces"], [a.surface, " m²"], [a.district, ""], [a.furnished ? "Meublé" : null, ""],
  ].filter(([v]) => v != null && v !== "").map(([v, u]) => `${v}${u}`);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm"><Home className="h-4 w-4 text-primary" />{facts.join(" · ")}</div>
      <p className="text-2xl font-bold">{service.price ? fcfa(service.price) : "Prix sur demande"}{service.price && a.transaction !== "vente" ? <span className="text-sm font-normal text-muted-foreground"> / mois</span> : null}</p>
      <div><Label htmlFor="pv-at">Demander une visite (gratuite)</Label><Input id="pv-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></div>
      <Textarea rows={2} placeholder="Vos questions, vos disponibilités… (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button size="lg" className="w-full rounded-xl" onClick={ask} disabled={busy || !at}><CalendarCheck className="mr-2 h-5 w-5" />{busy ? "Envoi…" : "Demander la visite"}</Button>
      <Button size="lg" variant="outline" className="w-full rounded-xl" onClick={onContact}><MessageSquare className="mr-2 h-5 w-5" />Poser une question</Button>
      <p className="text-xs text-muted-foreground">Caution, loyer ou acompte : réglez-les sur MIYASHI par devis, jamais en liquide avant la visite.</p>
    </div>
  );
}
