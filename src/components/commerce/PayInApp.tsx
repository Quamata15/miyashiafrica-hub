// "Pay at reception, in the app": shows what the buyer still owes on an order (the order and/or the delivery fee)
// and pays it from the wallet. The courier can hand over only once this is paid: no cash anywhere.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useStepUp } from "@/components/security/StepUp";
import { secError } from "@/lib/security";
import { feedback } from "@/lib/display";
import { fcfa } from "@/lib/prefs";
import { toast } from "sonner";
import { Loader2, Wallet } from "lucide-react";

export type AppDue = { order: number; delivery: number; total: number; paid: boolean };

export function useAppDue(orderId: string | null | undefined) {
  const [due, setDue] = useState<AppDue | null>(null);
  const load = useCallback(() => {
    if (!orderId) return;
    supabase.rpc("order_app_due", { p_order: orderId }).then(({ data }) => setDue((data as AppDue) ?? null));
  }, [orderId]);
  useEffect(load, [load]);
  return { due, reload: load };
}

export function PayInApp({ orderId, onPaid, compact }: { orderId: string; onPaid?: () => void; compact?: boolean }) {
  const { due, reload } = useAppDue(orderId);
  const [busy, setBusy] = useState(false);
  const [short, setShort] = useState(false);
  const { ask, dialog } = useStepUp();
  if (!due || due.paid || due.total <= 0) return null;

  const pay = async () => {
    setBusy(true); setShort(false);
    const call = () => supabase.rpc("pay_order_in_app", { p_order: orderId });
    let { error } = await call();
    if (error && secError(error).code === "SEC_REAUTH" && (await ask())) ({ error } = await call());
    setBusy(false);
    feedback(!error);
    if (error) {
      const e = secError(error);
      if (e.code === "SEC_FUNDS") setShort(true);
      return toast.error(e.text);
    }
    toast.success(`${fcfa(due.total)} payés dans l'app. Le livreur peut vous remettre le colis.`);
    reload(); onPaid?.();
  };

  return (
    <div className={`space-y-2 rounded-xl border border-primary/30 bg-primary/5 ${compact ? "p-2" : "p-3"}`}>
      <p className="text-sm">
        <strong>À payer dans l'app : {fcfa(due.total)}</strong>
        {due.order > 0 && due.delivery > 0 && <span className="text-muted-foreground"> (commande {fcfa(due.order)} + livraison {fcfa(due.delivery)})</span>}
        {due.order === 0 && due.delivery > 0 && <span className="text-muted-foreground"> (livraison)</span>}
      </p>
      {!compact && <p className="text-xs text-muted-foreground">Ne donnez jamais d'espèces au livreur : il ne peut remettre le colis qu'après ce paiement.</p>}
      <Button className="w-full" disabled={busy} onClick={pay}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wallet className="mr-2 h-4 w-4" />}Payer maintenant</Button>
      {short && <Button asChild variant="outline" className="w-full"><Link to="/wallet">Recharger mon portefeuille</Link></Button>}
      {dialog}
    </div>
  );
}
