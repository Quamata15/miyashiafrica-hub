// The driver adds minutes to the deadline, with a reason, once he has the parcel.
// The buyer / sender is told immediately and sees it in the timeline.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

const MINUTES = [5, 10, 15, 20, 30, 45, 60];
export const DELAY_REASONS = [
  ["traffic", "🚦 Embouteillage"], ["rain", "🌧️ Pluie"], ["breakdown", "🔧 Panne ou crevaison"], ["address", "🧭 Adresse difficile à trouver"],
  ["recipient", "📵 Destinataire injoignable"], ["police", "👮 Contrôle routier"], ["fuel", "⛽ Carburant"], ["road", "🚧 Route coupée"], ["other", "✍️ Autre"],
] as const;

export default function DelayDialog({ deliveryId, open, onClose, onDone }: { deliveryId: string; open: boolean; onClose: () => void; onDone?: () => void }) {
  const [minutes, setMinutes] = useState(15);
  const [reason, setReason] = useState<string>("traffic");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    const pos = await new Promise<GeolocationPosition | null>((res) => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 });
    });
    const { data, error } = await supabase.rpc("add_delivery_delay" as any, {
      p_delivery_id: deliveryId, p_minutes: minutes, p_reason: reason, p_note: note.trim() || null,
      p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null,
    });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    const due = (data as { due_at?: string } | null)?.due_at;
    toast.success(`+${minutes} min ajoutées${due ? ` : livrez avant ${new Date(due).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}. Le client est prévenu.`);
    setNote(""); onClose(); onDone?.();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ajouter du temps</DialogTitle>
          <DialogDescription>Le client voit la raison et la nouvelle heure limite. 5 ajouts et 2 heures au maximum par course.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Combien de minutes ?</Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {MINUTES.map((m) => (
                <Button key={m} type="button" size="sm" variant={m === minutes ? "default" : "outline"} onClick={() => setMinutes(m)} aria-pressed={m === minutes}>+{m}</Button>
              ))}
            </div>
          </div>
          <div>
            <Label>Pourquoi ?</Label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {DELAY_REASONS.map(([v, l]) => (
                <Button key={v} type="button" size="sm" variant={v === reason ? "default" : "outline"} className="justify-start" onClick={() => setReason(v)} aria-pressed={v === reason}>{l}</Button>
              ))}
            </div>
          </div>
          <div>
            <Label htmlFor="delay-note">Précision {reason === "other" ? "(obligatoire)" : "(facultatif)"}</Label>
            <Textarea id="delay-note" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : accident sur le boulevard, je contourne" />
            <p className="mt-1 text-xs text-muted-foreground">Pas de numéro de téléphone : il serait masqué.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={send} disabled={busy || (reason === "other" && note.trim().length < 5)}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ajouter {minutes} min</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
