// A professional's brand (logo, colours, document template), used on their documents and page.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Brand = Omit<Tables<"brand_profiles">, "updated_at">;
export const DEFAULT_BRAND = (userId = ""): Brand => ({
  user_id: userId, display_name: null, logo_url: null, signature_url: null, primary_color: "#F5B301", accent_color: "#14532D",
  template: "moderne", font: "sans", tagline: null, address: null, legal_ids: null, doc_footer: null, quote_terms: null,
});
export const TEMPLATES: Record<string, string> = { moderne: "Moderne (bandeau de couleur)", classique: "Classique (centré)", elegant: "Élégant (filets fins)", compact: "Compact (tickets, reçus)" };
export const FONTS: Record<string, string> = { sans: "Moderne", serif: "Classique (serif)", mono: "Machine à écrire" };

export function useBrand(userId?: string | null) {
  const [brand, setBrand] = useState<Brand | null>(null);
  useEffect(() => {
    if (!userId) return;
    supabase.from("brand_profiles").select("*").eq("user_id", userId).maybeSingle()
      .then(({ data }) => setBrand(data ? (data as Brand) : DEFAULT_BRAND(userId)));
  }, [userId]);
  return brand;
}
