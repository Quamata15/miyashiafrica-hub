// First-visit guided tour (#21): five short cards, shown once per device, skippable, reopenable from Aide.
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LayoutGrid, MessageSquare, ShieldCheck, Sparkles, Wallet } from "lucide-react";

const KEY = "miyashi_tour_done";
const STEPS = [
  { icon: Sparkles, title: "Bienvenue sur MIYASHI", text: "Acheter, vendre, proposer vos services, livrer : tout se fait ici, depuis votre téléphone." },
  { icon: LayoutGrid, title: "Vos espaces", text: "Acheteur, vendeur, prestataire, livreur… Activez seulement ceux dont vous avez besoin. Chaque espace n'affiche que ses outils." },
  { icon: Wallet, title: "Votre portefeuille", text: "Rechargez en Mobile Money, payez en un geste, encaissez vos ventes. Vous pouvez aussi payer un commerçant en scannant son QR." },
  { icon: ShieldCheck, title: "Achat protégé", text: "L'argent reste bloqué jusqu'à ce que vous ayez reçu votre commande. Un problème ? Ouvrez un litige, nous tranchons." },
  { icon: MessageSquare, title: "Besoin d'aide ?", text: "L'assistant et le support répondent à vos questions. Pensez à sécuriser votre compte dans « Sécurité du compte »." },
];

export const restartTour = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } window.dispatchEvent(new Event("miyashi:tour")); };

export function GuidedTour() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    const check = () => { try { if (!localStorage.getItem(KEY)) { setI(0); setOpen(true); } } catch { /* ignore */ } };
    const t = window.setTimeout(check, 900);
    window.addEventListener("miyashi:tour", check);
    return () => { window.clearTimeout(t); window.removeEventListener("miyashi:tour", check); };
  }, []);
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } };
  const s = STEPS[i];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-sm text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/15 text-primary"><s.icon className="h-8 w-8" /></span>
        <DialogTitle className="font-display text-xl">{s.title}</DialogTitle>
        <DialogDescription className="text-sm">{s.text}</DialogDescription>
        <div className="flex justify-center gap-1.5" aria-hidden>{STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-6 bg-primary" : "w-1.5 bg-foreground/20"}`} />)}</div>
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={close}>Passer</Button>
          {i < STEPS.length - 1
            ? <Button className="flex-1" onClick={() => setI(i + 1)}>Suivant</Button>
            : <Button className="flex-1" onClick={close}>C'est parti</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{i + 1} / {STEPS.length}</p>
      </DialogContent>
    </Dialog>
  );
}
