// Seller or sender: hand the parcel to the driver by typing or scanning his agent code.
// On success the driver receives the parcel QR and the delivery countdown starts.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { agentCodeOf, type DriverInfo } from "@/lib/delivery";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Camera, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import QrCamera, { canScanQr } from "./QrCamera";
import DriverCard from "./DriverCard";

export default function HandoverDialog({ deliveryId, driver, open, onClose, onDone }: {
  deliveryId: string; driver?: DriverInfo | null; open: boolean; onClose: () => void; onDone?: () => void;
}) {
  const [code, setCode] = useState("");
  const [cam, setCam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(null);

  const send = async (raw: string) => {
    const c = agentCodeOf(raw);
    setCode(c); setCam(false); setErr(null);
    if (c.length !== 6) { setErr("Le code agent a 6 caractères (lettres et chiffres)."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("handover_to_driver", { p_delivery_id: deliveryId, p_agent_code: c });
    setBusy(false);
    if (error) { setErr(errMsg(error)); return; }
    const r = data as { success: boolean; error?: string; due_at?: string };
    if (!r.success) { setErr(r.error ?? "Code refusé"); return; }
    setDue(r.due_at ?? null);
    toast.success("Colis remis : le livreur a reçu le QR, le compte à rebours est lancé");
    onDone?.();
  };

  const close = () => { setCode(""); setErr(null); setDue(null); setCam(false); onClose(); };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Remettre le colis au livreur</DialogTitle>
          <DialogDescription>Vérifiez que la personne correspond à la photo, puis saisissez ou scannez son code agent (sur son badge ou son téléphone).</DialogDescription>
        </DialogHeader>
        {due ? (
          <div className="space-y-2 py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <p className="text-lg font-bold">Colis remis</p>
            <p className="text-sm text-muted-foreground">Le livreur a reçu le QR du colis. Livraison attendue avant <b>{new Date(due).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</b>. Vous pouvez suivre la course en direct.</p>
            <Button className="w-full" onClick={close}>Fermer</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {driver && <DriverCard info={driver} />}
            {cam ? <QrCamera onCode={send} onClose={() => setCam(false)} /> : canScanQr() && (
              <Button variant="outline" className="w-full" onClick={() => setCam(true)}><Camera className="mr-2 h-4 w-4" />Scanner le badge du livreur</Button>
            )}
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(code); }}>
              <label htmlFor="agent-code" className="text-sm font-medium">Code agent</label>
              <Input id="agent-code" value={code} onChange={(e) => setCode(agentCodeOf(e.target.value))} placeholder="Ex. K7P2QX" autoComplete="off" autoCapitalize="characters"
                inputMode="text" maxLength={20} className="h-14 text-center font-mono text-2xl tracking-[0.35em] uppercase" />
              {err && <p className="flex items-start gap-1.5 rounded-lg bg-destructive/10 p-2 text-sm text-destructive"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />{err}</p>}
              <Button type="submit" className="h-12 w-full" disabled={busy || code.length !== 6}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Valider la remise
              </Button>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
