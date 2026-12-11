// Change every price of the menu (or of one section) by a percentage, rounded to the coin, with a preview before applying.
// The server applies the same formula: max(rounding, round(price × (1 + % / 100) / rounding) × rounding).
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Percent, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import { frpc } from "@/lib/food";
import { cn } from "@/lib/utils";
import type { MCategory, MItem } from "./MenuEditor";

const ROUNDS = [5, 10, 25, 50, 100] as const;
const newPrice = (price: number, pct: number, round: number) => Math.max(round, Math.round((price * (1 + pct / 100)) / round) * round);

export default function BulkPrice({ placeId, categories, items, reload }: { placeId: string; categories: MCategory[]; items: MItem[]; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState(10);
  const [round, setRound] = useState<number>(50);
  const [cat, setCat] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const target = useMemo(() => items.filter((i) => !cat || i.category_id === cat), [items, cat]);
  const before = target.reduce((a, i) => a + i.price, 0);
  const after = target.reduce((a, i) => a + newPrice(i.price, pct, round), 0);

  const apply = async () => {
    if (!pct) return;
    if (!window.confirm(`${pct > 0 ? "Augmenter" : "Baisser"} ${target.length} prix de ${Math.abs(pct)} % (arrondi à ${round} F) ?`)) return;
    setBusy(true);
    try {
      const r = await frpc<{ changed: number }>("food_bulk_price", { p_place: placeId, p_percent: pct, p_round: round, p_category: cat || null });
      toast.success(`${r.changed} prix mis à jour`);
      setOpen(false); reload();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Percent className="mr-1 h-4 w-4" />Changer tous les prix</Button>;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4" aria-label="Changer tous les prix">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Percent className="h-4 w-4 text-primary" />Changer les prix en une fois</h3>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Fermer</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="flex justify-between text-xs text-muted-foreground"><span>Variation</span><b className={cn(pct > 0 ? "text-emerald-600" : pct < 0 ? "text-rose-600" : "")}>{pct > 0 ? "+" : ""}{pct} %</b></span>
          <input type="range" min={-50} max={50} step={1} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" aria-label="Variation en pourcentage" />
          <span className="mt-1 flex gap-1">{[-10, -5, 5, 10, 15].map((v) => <button key={v} onClick={() => setPct(v)} className="rounded-full border px-2 text-xs hover:border-primary">{v > 0 ? "+" : ""}{v} %</button>)}</span>
        </label>
        <label className="text-sm"><span className="text-xs text-muted-foreground">Arrondi</span>
          <select className="h-10 w-full rounded-md border bg-background px-2" value={round} onChange={(e) => setRound(Number(e.target.value))}>{ROUNDS.map((r) => <option key={r} value={r}>{r} F</option>)}</select></label>
        <label className="text-sm"><span className="text-xs text-muted-foreground">Rubrique</span>
          <select className="h-10 w-full rounded-md border bg-background px-2" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Toute la carte</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>
      {target.length > 0 && (
        <div className="rounded-xl bg-muted/50 p-3 text-sm">
          <p className="mb-2 flex items-center gap-2 font-medium">{after >= before ? <TrendingUp className="h-4 w-4 text-emerald-600" /> : <TrendingDown className="h-4 w-4 text-rose-600" />}
            Aperçu : {target.length} plat{target.length > 1 ? "s" : ""}, prix moyen {fcfa(Math.round(before / target.length))} → {fcfa(Math.round(after / target.length))}</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {target.slice(0, 6).map((i) => <li key={i.id} className="flex justify-between gap-2 text-xs"><span className="truncate">{i.name}</span><span className="tabular-nums"><s className="text-muted-foreground">{fcfa(i.price)}</s> <b>{fcfa(newPrice(i.price, pct, round))}</b></span></li>)}
          </ul>
          {target.length > 6 && <p className="mt-1 text-xs text-muted-foreground">et {target.length - 6} autre{target.length - 6 > 1 ? "s" : ""}…</p>}
        </div>
      )}
      <Button onClick={apply} disabled={busy || !pct || target.length === 0}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Appliquer à {target.length} prix</Button>
    </section>
  );
}
