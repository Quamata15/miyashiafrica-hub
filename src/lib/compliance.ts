// Platform payment settings read by the screens:
// - compliance mode (admin): no free wallet top-up, no paying from the balance, no savings or bills;
// - escrow (admin): money held until reception (or 24 h after delivery); off = the seller is paid at once.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Mode = { compliance: boolean; escrow: boolean; escrowHours: number };
let cached: Mode | null = null;
const listeners = new Set<(m: Mode) => void>();

function load() {
  supabase.from("platform_settings").select("key, value").in("key", ["compliance_mode", "escrow_enabled", "escrow_hours"]).then(({ data }) => {
    const v = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
    cached = { compliance: v.compliance_mode === true, escrow: v.escrow_enabled === true, escrowHours: Number(v.escrow_hours ?? 24) };
    listeners.forEach((l) => l(cached!));
  });
}

export function usePaymentMode(): Mode {
  const [m, setM] = useState<Mode>(cached ?? { compliance: false, escrow: false, escrowHours: 24 });
  useEffect(() => {
    listeners.add(setM);
    if (!cached) load(); else setM(cached);
    return () => { listeners.delete(setM); };
  }, []);
  return m;
}
export const useComplianceMode = () => usePaymentMode().compliance;
/** Call after the admin changes a setting. */
export const refreshPaymentMode = () => { cached = null; load(); };

export const COMPLIANCE_TEXT = "Pour respecter la réglementation des paiements, chaque achat se paie directement par mobile money ou dans l'app à la réception. Aucune espèce n'est acceptée. Le portefeuille sert seulement à recevoir vos gains et remboursements, que vous pouvez retirer.";

/** What protects the buyer, in the current mode. */
export function protectionText(m: Mode, short = false) {
  if (m.escrow) return short
    ? `Fonds bloqués en séquestre : versés au vendeur à votre confirmation, ou ${m.escrowHours} h après la livraison sans réclamation.`
    : `Votre argent reste bloqué jusqu'à la réception : le vendeur est payé à votre confirmation, ou automatiquement ${m.escrowHours} h après la livraison si vous n'avez rien signalé. Un problème ? Ouvrez un litige dans ce délai.`;
  return short
    ? "Paiement sécurisé par MIYASHI : remboursé si la commande est annulée avant l'envoi."
    : "Paiement sécurisé par MIYASHI et versé au vendeur dès la commande. Commande annulée avant l'envoi : vous êtes remboursé. Article non conforme : ouvrez un litige, l'équipe MIYASHI tranche.";
}
