// Compatibility views: the full table (who can hold which space next to which) and the composer
// where a visitor picks up to 4 spaces and sees conflicts and synergies live.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, X, Sparkles, Ban, ArrowRight, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ProRole, SpaceConflict } from "@/hooks/useSpaces";
import { SPACES } from "./registry";
import { PRO_ROLES, SPACE_LIMIT, KNOWN_CONFLICTS, relation, conflictOf, synergyOf, checkCombo, addable } from "./compat";

const def = (r: ProRole) => SPACES.find((s) => s.role === r)!;

export function CompatMatrix({ conflicts = KNOWN_CONFLICTS, highlight = [] }: { conflicts?: SpaceConflict[]; highlight?: ProRole[] }) {
  const [pick, setPick] = useState<[ProRole, ProRole] | null>(null);
  const info = pick ? (() => {
    const rel = relation(pick[0], pick[1], conflicts);
    if (rel === "conflict") return { tone: "text-rose-700 dark:text-rose-300", text: `Incompatibles : ${conflictOf(pick[0], pick[1], conflicts)!.reason}.` };
    if (rel === "synergy") return { tone: "text-amber-700 dark:text-amber-300", text: `Duo gagnant : ${synergyOf(pick[0], pick[1])!.pitch}` };
    return { tone: "text-emerald-700 dark:text-emerald-300", text: "Compatibles : vous pouvez avoir les deux espaces." };
  })() : null;
  return (
    <div>
      <div className="overflow-x-auto rounded-2xl border border-foreground/10">
        <table className="w-full min-w-[560px] border-collapse text-center text-xs">
          <caption className="sr-only">Compatibilité des espaces professionnels MIYASHI</caption>
          <thead>
            <tr>
              <th scope="col" className="bg-muted/40 p-2"><span className="sr-only">Espace</span></th>
              {PRO_ROLES.map((r) => { const d = def(r); return (
                <th key={r} scope="col" className={cn("bg-muted/40 p-1.5 font-medium", highlight.includes(r) && "text-primary")}>
                  <d.icon className="mx-auto mb-0.5 h-4 w-4" aria-hidden /><span className="block leading-tight">{d.label}</span>
                </th>); })}
            </tr>
          </thead>
          <tbody>
            {PRO_ROLES.map((row) => { const d = def(row); return (
              <tr key={row} className="border-t border-foreground/5">
                <th scope="row" className={cn("whitespace-nowrap bg-muted/20 px-2 py-1.5 text-left font-medium", highlight.includes(row) && "text-primary")}>
                  <d.icon className="mr-1.5 inline h-3.5 w-3.5" aria-hidden />{d.label}
                </th>
                {PRO_ROLES.map((col) => {
                  const rel = relation(row, col, conflicts);
                  const label = rel === "same" ? "même espace" : rel === "conflict" ? "incompatibles" : rel === "synergy" ? "duo gagnant" : "compatibles";
                  return (
                    <td key={col} className="p-0.5">
                      {rel === "same" ? <span className="block h-8 rounded-md bg-foreground/[0.04]" aria-label={`${d.label} : ${label}`} /> : (
                        <button type="button" onClick={() => setPick([row, col])} aria-label={`${d.label} et ${def(col).label} : ${label}`}
                          className={cn("grid h-8 w-full place-items-center rounded-md transition-transform hover:scale-105",
                            rel === "conflict" ? "bg-rose-500/15 text-rose-700 dark:text-rose-300" : rel === "synergy" ? "bg-amber-400/20 text-amber-700 dark:text-amber-300" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                            pick && ((pick[0] === row && pick[1] === col) || (pick[0] === col && pick[1] === row)) && "ring-2 ring-primary")}>
                          {rel === "conflict" ? <X className="h-4 w-4" /> : rel === "synergy" ? <Sparkles className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                        </button>)}
                    </td>);
                })}
              </tr>); })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5 text-emerald-600" />Compatibles</span>
        <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5 text-amber-600" />Duo gagnant</span>
        <span className="inline-flex items-center gap-1"><X className="h-3.5 w-3.5 text-rose-600" />Incompatibles</span>
        <span>Acheteur est toujours inclus · {SPACE_LIMIT} espaces professionnels au maximum</span>
      </div>
      <p aria-live="polite" className={cn("mt-2 min-h-[2.5rem] text-sm", info?.tone)}>{info?.text ?? "Touchez une case pour voir pourquoi deux espaces vont ensemble ou non."}</p>
    </div>
  );
}

/** Visitors compose their activity: up to 4 spaces, conflicts refused live, synergies shown. */
export function SpaceComposer({ cta = true }: { cta?: boolean }) {
  const [picked, setPicked] = useState<ProRole[]>(["restaurateur", "seller"]);
  const combo = checkCombo(picked);
  const can = addable(picked);
  const toggle = (r: ProRole) => setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : can.includes(r) ? [...p, r] : p));
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <div className="mb-3 flex items-center gap-3 text-sm">
          <span className="font-semibold">{picked.length}/{SPACE_LIMIT} espaces pro</span>
          <div className="flex gap-1" aria-hidden>{Array.from({ length: SPACE_LIMIT }, (_, i) => <span key={i} className={cn("h-2 w-8 rounded-full transition-colors", i < picked.length ? "bg-primary" : "bg-foreground/10")} />)}</div>
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground"><ShoppingBag className="h-3.5 w-3.5" />+ Acheteur inclus</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRO_ROLES.map((r) => {
            const d = def(r); const on = picked.includes(r); const blocked = !on && !can.includes(r);
            const why = blocked ? (picked.length >= SPACE_LIMIT ? `Maximum de ${SPACE_LIMIT} espaces` : `Incompatible avec ${def(picked.find((x) => relation(x, r) === "conflict")!).label}`) : null;
            return (
              <button key={r} type="button" onClick={() => toggle(r)} aria-pressed={on} disabled={blocked}
                className={cn("relative flex min-h-[92px] flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all",
                  on ? "border-primary bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary))]" : blocked ? "cursor-not-allowed border-foreground/10 bg-muted/40 opacity-60" : "border-foreground/10 bg-card hover:-translate-y-0.5 hover:border-primary/40")}>
                <d.icon className={cn("h-5 w-5", on ? "text-primary" : "text-muted-foreground")} />
                <span className="text-sm font-semibold">{d.label}</span>
                <span className="text-[11px] leading-tight text-muted-foreground">{why ?? d.tagline}</span>
                {on && <Check className="absolute right-2 top-2 h-4 w-4 text-primary" />}
              </button>);
          })}
        </div>
      </div>
      <div className="rounded-2xl border border-foreground/10 bg-card/80 p-4" aria-live="polite">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Votre combinaison</p>
        {picked.length === 0 ? <p className="text-sm text-muted-foreground">Choisissez vos activités : Acheteur est toujours inclus.</p> : (
          <div className="flex flex-wrap gap-1.5">{picked.map((r) => { const d = def(r); return <span key={r} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"><d.icon className="h-3.5 w-3.5" />{d.label}</span>; })}</div>
        )}
        {combo.bonus.length > 0 && (
          <ul className="mt-3 space-y-2">{combo.bonus.map((b) => (
            <li key={b.a + b.b} className="flex gap-2 text-sm"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span><b>{def(b.a).label} + {def(b.b).label}</b> : {b.pitch}</span></li>))}
          </ul>
        )}
        {picked.length > 0 && combo.bonus.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Ces espaces sont compatibles.</p>}
        {picked.length >= SPACE_LIMIT && <p className="mt-3 flex gap-1.5 text-xs text-muted-foreground"><Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" />Maximum atteint : retirez un espace pour en choisir un autre.</p>}
        {cta && <Button asChild className="mt-4 w-full"><Link to="/auth?mode=signup">Créer mon compte gratuit<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>}
      </div>
    </div>
  );
}
