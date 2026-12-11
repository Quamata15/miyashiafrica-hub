import { useEffect, useState } from "react";
import { Flame, Minus, Plus } from "lucide-react";
import { fcfa } from "@/lib/prefs";
import { tagLabel, unitPrice, type OptionGroup } from "@/lib/food";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";

export type Pickable = { id: string; name: string; description: string | null; photo_url: string | null; price: number; options: OptionGroup[];
  tags?: string[]; allergens?: string[]; spicy?: number; special?: boolean; left?: number | null };

/** Choose options (sauce, accompaniment, size…), quantity and a note for the kitchen, then add to the cart. */
export default function ItemDialog({ item, onClose, onAdd }: { item: Pickable | null; onClose: () => void;
  onAdd: (picked: { group: string; label: string }[], qty: number, note: string, unit: number) => void }) {
  const { t: trUi } = useT();
  const [picked, setPicked] = useState<{ group: string; label: string }[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  useEffect(() => { setPicked([]); setQty(1); setNote(""); }, [item?.id]);
  if (!item) return null;

  const toggle = (g: OptionGroup, label: string) => setPicked((cur) => {
    const has = cur.some((p) => p.group === g.name && p.label === label);
    if (has) return cur.filter((p) => !(p.group === g.name && p.label === label));
    const mine = cur.filter((p) => p.group === g.name);
    // single choice: replace; several: refuse beyond the max
    if (g.max <= 1) return [...cur.filter((p) => p.group !== g.name), { group: g.name, label }];
    if (mine.length >= g.max) return cur;
    return [...cur, { group: g.name, label }];
  });
  const missing = item.options.filter((g) => g.required && !picked.some((p) => p.group === g.name));
  const unit = unitPrice(item.price, item.options, picked);
  const maxQty = item.left != null ? Math.max(1, item.left) : 50;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        {item.photo_url && <img src={item.photo_url} alt={item.name} className="-mx-6 -mt-6 mb-2 h-48 w-[calc(100%+3rem)] max-w-none object-cover sm:rounded-t-lg" />}
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{item.description || trUi("Choisissez vos options")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1 text-xs">
          {(item.spicy ?? 0) > 0 && <span className="flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-rose-800">{Array.from({ length: item.spicy ?? 0 }).map((_, i) => <Flame key={i} className="h-3 w-3" />)}<T>{"Pimenté"}</T></span>}
          {item.tags?.map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5"><T>{tagLabel(t)}</T></span>)}
          {item.allergens && item.allergens.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900"><T>{"Allergènes"}</T> : {item.allergens.join(", ")}</span>}
        </div>
        {item.options.map((g) => (
          <fieldset key={g.name} className="rounded-xl border p-3">
            <legend className="px-1 text-sm font-semibold">{g.name} <span className="text-xs font-normal text-muted-foreground">
              {g.required ? trUi("obligatoire") : trUi("facultatif")}{g.max > 1 ? ` · ${trUi("jusqu'à")} ${g.max}` : ""}</span></legend>
            <div className="space-y-1">
              {g.choices.map((c) => {
                const on = picked.some((p) => p.group === g.name && p.label === c.label);
                return (
                  <label key={c.label} className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-sm ${on ? "bg-primary/10" : "hover:bg-muted"}`}>
                    <span className="flex items-center gap-2"><input type={g.max > 1 ? "checkbox" : "radio"} name={`opt-${g.name}`} checked={on} onChange={() => toggle(g, c.label)} />{c.label}</span>
                    {c.price > 0 && <span className="text-xs text-muted-foreground">+{fcfa(c.price)}</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder={trUi("Note pour la cuisine (sans oignon, bien cuit…)")} aria-label={trUi("Note pour la cuisine")} />
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={trUi("Moins")}><Minus className="h-4 w-4" /></Button>
            <span className="w-6 text-center font-semibold" aria-live="polite">{qty}</span>
            <Button size="icon" variant="outline" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} aria-label={trUi("Plus")}><Plus className="h-4 w-4" /></Button>
          </div>
          <Button className="flex-1" disabled={missing.length > 0} onClick={() => { onAdd(picked, qty, note.trim(), unit); onClose(); }}>
            {missing.length ? `${trUi("Choisissez")} : ${missing[0].name}` : `${trUi("Ajouter")} · ${fcfa(unit * qty)}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
