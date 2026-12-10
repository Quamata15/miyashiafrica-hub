// Trust signals (#27-30): trust level badge, buyer guarantee badge, support response time.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { BadgeCheck, Clock, ShieldCheck } from "lucide-react";

type Trust = { level: number; label: string; checks: Record<string, boolean>; sales: number; rating: number };
const CHECK_LABEL: Record<string, string> = {
  phone: "Téléphone vérifié", identity: "Pièce d'identité vérifiée", sales: "10 ventes réussies ou plus",
  rating: "Note moyenne de 4,2 ou plus", no_disputes: "Aucun litige sur 90 jours", seniority: "Membre depuis plus de 3 mois",
};
const COLORS = ["bg-muted text-muted-foreground", "bg-sky-500/15 text-sky-700 dark:text-sky-300", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-primary/15 text-primary", "bg-amber-400/25 text-amber-800 dark:text-amber-300"];

const cache = new Map<string, Promise<Trust | null>>();
const loadTrust = (id: string) => {
  if (!cache.has(id)) cache.set(id, Promise.resolve(supabase.rpc("trust_level", { p_user: id })).then(({ data }) => (data as Trust) ?? null).catch(() => null));
  return cache.get(id)!;
};

/** "Vendeur confirmé" chip; with `detailed`, the list of checks passed. */
export function TrustBadge({ userId, detailed = false }: { userId: string; detailed?: boolean }) {
  const [t, setT] = useState<Trust | null>(null);
  useEffect(() => { let live = true; loadTrust(userId).then((v) => live && setT(v)); return () => { live = false; }; }, [userId]);
  if (!t) return null;
  const chip = (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${COLORS[t.level] ?? COLORS[0]}`}
      title={Object.entries(t.checks).filter(([, v]) => v).map(([k]) => CHECK_LABEL[k]).join(" · ") || "Nouveau membre"}>
      <BadgeCheck className="h-3.5 w-3.5" />Niveau {t.level} · {t.label}
    </span>
  );
  if (!detailed) return chip;
  return (
    <div className="space-y-2">
      {chip}
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {Object.entries(CHECK_LABEL).map(([k, l]) => (
          <li key={k} className={t.checks[k] ? "text-foreground" : "text-muted-foreground line-through"}>{t.checks[k] ? "✓" : "·"} {l}</li>
        ))}
      </ul>
      <Link to="/confiance" className="text-xs font-medium text-primary">Comment fonctionnent les niveaux ?</Link>
    </div>
  );
}

/** Buyer guarantee: money held until delivery is confirmed. */
export function GuaranteeBadge({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/confiance" className={`flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-800 dark:text-emerald-300 ${compact ? "px-2 py-1 text-xs" : "p-3 text-sm"}`}>
      <ShieldCheck className={compact ? "h-4 w-4 shrink-0" : "h-6 w-6 shrink-0"} />
      <span><b>Garantie acheteur MIYASHI</b>{!compact && <><br /><span className="text-xs opacity-90">Votre argent est bloqué jusqu'à la réception. Article non conforme ou jamais livré : remboursé.</span></>}</span>
    </Link>
  );
}

/** "Réponse en 3 h en moyenne" from real tickets of the last 30 days. */
export function SupportResponseTime() {
  const [s, setS] = useState<{ median_hours: number | null; answered_30d: number } | null>(null);
  useEffect(() => { supabase.rpc("support_response_stats").then(({ data }) => setS(data as typeof s)); }, []);
  if (!s || s.median_hours == null || s.answered_30d < 3) {
    return <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4" />Nous répondons en général dans la journée (8 h - 20 h).</p>;
  }
  const h = Number(s.median_hours);
  const txt = h < 1 ? "moins d'une heure" : h < 24 ? `${Math.round(h)} h` : `${Math.round(h / 24)} jour(s)`;
  return <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4" />Temps de première réponse : <b className="text-foreground">{txt}</b> en moyenne (30 derniers jours, {s.answered_30d} demandes).</p>;
}
