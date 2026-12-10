// Safety during a trip: share a live link with a relative, alert MIYASHI (SOS) with the current position.
import { T } from "@/lib/i18n";
import { useState } from "react";
import { errMsg } from "@/lib/ai";
import { mrpc, shareUrl } from "@/lib/mobility";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Phone, Share2, ShieldAlert } from "lucide-react";

function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

export default function SafetyBar({ tripId, code, sosOpen, onSos }: { tripId: string; code: string; sosOpen?: boolean; onSos?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");

  const share = async () => {
    setBusy(true);
    try {
      const { token } = await mrpc<{ token: string }>("share_mobility_trip", { p_trip: tripId });
      const url = shareUrl(token);
      const text = `Suivez mon trajet MIYASHI ${code} en direct`;
      if (navigator.share) {
        await navigator.share({ title: "Mon trajet", text, url }).catch(() => undefined);
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Lien copié : envoyez-le à un proche");
      }
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const sos = async () => {
    setBusy(true);
    try {
      const pos = await currentPosition();
      await mrpc("mobility_sos", { p_trip: tripId, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_note: note.trim() || null });
      toast.success("Alerte envoyée : l'équipe MIYASHI a votre position et vous recontacte.");
      setOpen(false); setNote(""); onSos?.();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      {sosOpen && (
        <p className="rounded-lg bg-red-50 p-2 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-100">
          Votre alerte est reçue : MIYASHI suit votre trajet. En danger immédiat, appelez la police.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={share}><Share2 className="mr-1 h-4 w-4" /><T>Partager mon trajet</T></Button>
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => setOpen(true)}><ShieldAlert className="mr-1 h-4 w-4" /><T>SOS</T></Button>
        <Button size="sm" variant="ghost" asChild><a href="tel:117"><Phone className="mr-1 h-4 w-4" /><T>Police 117</T></a></Button>
      </div>
      <p className="text-[11px] text-muted-foreground"><T>Le lien montre votre trajet et la position du véhicule à un proche, sans votre numéro. Il expire après la course.</T></p>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle><T>Alerter MIYASHI ?</T></AlertDialogTitle>
            <AlertDialogDescription>
              Votre position et les détails de la course sont envoyés à l'équipe de sécurité. En danger immédiat, appelez aussi la police (117 au Togo, 112 ailleurs).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce qui se passe (facultatif)" aria-label="Ce qui se passe" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}><T>Annuler</T></AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); sos(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Envoyer l'alerte
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
