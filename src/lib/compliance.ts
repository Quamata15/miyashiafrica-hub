// Compliance mode (set by the admin): no free wallet top-up, no paying from the balance,
// no savings and no bills paid from the wallet, until a licensed partner carries them.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

let cached: boolean | null = null;
export function useComplianceMode() {
  const [on, setOn] = useState<boolean>(cached ?? false);
  useEffect(() => {
    if (cached !== null) return;
    supabase.rpc("compliance_mode").then(({ data }) => { cached = !!data; setOn(!!data); });
  }, []);
  return on;
}
export const COMPLIANCE_TEXT = "Pour respecter la réglementation des paiements, chaque achat se paie directement par mobile money ou à la livraison. Le portefeuille sert seulement à recevoir vos gains et remboursements, que vous pouvez retirer.";
