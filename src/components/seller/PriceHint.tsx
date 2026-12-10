// Suggested price (#22): what similar products sell for on MIYASHI.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Lightbulb } from "lucide-react";

export function PriceHint({ title, category, onPick }: { title: string; category?: string | null; onPick?: (price: number) => void }) {
  const [r, setR] = useState<{ n: number; low?: number; median?: number; high?: number } | null>(null);
  useEffect(() => {
    if (title.trim().length < 4) { setR(null); return; }
    const t = window.setTimeout(() => {
      supabase.rpc("suggest_price", { p_title: title.trim(), p_category: category || undefined }).then(({ data }) => setR(data as typeof r));
    }, 600);
    return () => window.clearTimeout(t);
  }, [title, category]);
  if (!r?.median) return null;
  const f = (n: number) => Math.round(n).toLocaleString("fr-FR");
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 px-2 py-1.5 text-xs">
      <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
      <span>Articles semblables : {f(r.low!)} à {f(r.high!)} F (prix courant {f(r.median)} F, {r.n} annonces)</span>
      {onPick && <button type="button" className="font-semibold text-primary underline" onClick={() => onPick(r.median!)}>Utiliser {f(r.median)} F</button>}
    </div>
  );
}
