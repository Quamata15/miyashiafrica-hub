// Lot 16 · abonnement produit : commande automatique tous les 7 à 90 jours, payée depuis le portefeuille.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Repeat } from "lucide-react";
import { toast } from "sonner";

export const EVERY: Record<number, string> = { 7: "Chaque semaine", 14: "Toutes les 2 semaines", 30: "Chaque mois", 60: "Tous les 2 mois", 90: "Tous les 3 mois" };

export default function SubscribeButton({ productId, variantId, quantity }: { productId: string; variantId?: string | null; quantity: number }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [every, setEvery] = useState(30);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!user || user.is_anonymous) return nav("/auth");
    setBusy(true);
    const { error } = await supabase.rpc("subscribe_product", { p_product: productId, p_quantity: quantity, p_every_days: every, p_variant: variantId ?? undefined });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Abonnement créé : la première commande part aujourd'hui.", { action: { label: "Gérer", onClick: () => nav("/abonnements") } });
    setOpen(false);
  };
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Repeat className="mr-1 h-4 w-4" />S'abonner</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recevoir cet article régulièrement</DialogTitle>
            <DialogDescription>La commande est passée automatiquement et payée depuis votre portefeuille. Vous êtes prévenu avant chaque envoi et pouvez sauter, suspendre ou arrêter à tout moment.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2" role="radiogroup" aria-label="Fréquence">
            {Object.entries(EVERY).map(([d, l]) => (
              <button key={d} type="button" role="radio" aria-checked={every === Number(d)} onClick={() => setEvery(Number(d))}
                className={`rounded-lg border px-3 py-2 text-left text-sm ${every === Number(d) ? "border-primary bg-primary/10" : ""}`}>{l}</button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Quantité par envoi : {quantity}. Gardez assez d'argent sur votre portefeuille : sinon l'envoi est reporté et vous êtes prévenu.</p>
          <DialogFooter><Button onClick={go} disabled={busy}>{busy ? "…" : "Confirmer l'abonnement"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
