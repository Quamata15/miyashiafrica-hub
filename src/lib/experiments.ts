// Lot 16 · tests A/B : chaque visiteur voit toujours la même variante (calcul à partir de son identifiant de
// session), l'exposition et la conversion sont comptées une fois par session. Sans outil externe.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { sessionId } from "@/lib/prefs";

type Exp = { key: string; variants: string[]; weights: number[]; active: boolean };
let cache: Promise<Record<string, Exp>> | null = null;
const load = () => (cache ??= Promise.resolve(supabase.from("experiments").select("key, variants, weights, active"))
  .then(({ data }) => Object.fromEntries(((data as Exp[]) ?? []).map((e) => [e.key, e])), () => ({} as Record<string, Exp>)));

/** Stable bucket 0..99 for a string (FNV-1a). */
export function bucket(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 100;
}
export function pick(e: Pick<Exp, "variants" | "weights">, seed: string) {
  const total = e.weights.reduce((a, b) => a + b, 0) || 1;
  let b = (bucket(seed) / 100) * total;
  for (let i = 0; i < e.variants.length; i++) { b -= e.weights[i]; if (b < 0) return e.variants[i]; }
  return e.variants[e.variants.length - 1];
}

const chosen: Record<string, string> = {};
const log = (key: string, variant: string, event: string) =>
  supabase.rpc("log_experiment", { p_key: key, p_variant: variant, p_event: event, p_session: sessionId() }).then(() => undefined, () => undefined);

/** Variant for this visitor, or `fallback` while loading / when the experiment is off. Logs one exposure. */
export function useVariant(key: string, fallback: string) {
  const [v, setV] = useState(chosen[key] ?? fallback);
  useEffect(() => {
    let alive = true;
    load().then((all) => {
      const e = all[key];
      if (!alive || !e?.active) return;
      const variant = pick(e, `${sessionId()}:${key}`);
      if (!chosen[key]) { chosen[key] = variant; log(key, variant, "exposure"); }
      setV(variant);
    });
    return () => { alive = false; };
  }, [key]);
  return v;
}

/** Records a conversion for the variant this visitor saw (no-op if they were not exposed). */
export function trackConversion(key: string, event: string) {
  if (chosen[key]) log(key, chosen[key], event);
}
