// Menu editor: sections, dishes with photo, price, options (sauce, accompaniment, size), tags, serving days and hours, daily quantity.
import { useState } from "react";
import { toast } from "sonner";
import { Camera, Copy, Eye, EyeOff, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { DAY_NAMES, frpc, TAGS, type OptionGroup } from "@/lib/food";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";

export type MItem = { id: string; category_id: string | null; name: string; description: string | null; photo_url: string | null; price: number; options: OptionGroup[];
  tags: string[]; allergens: string[]; spicy: number; prep_minutes: number | null; available: boolean; available_days: number[] | null; available_from: string | null;
  available_to: string | null; daily_limit: number | null; position: number; on_now: boolean; left_today: number | null };
export type MCategory = { id: string; name: string; position: number };

// Ready-made option groups that fit local menus: one tap adds them, then the owner adjusts the prices.
const PRESETS: OptionGroup[] = [
  { name: "Accompagnement", required: true, max: 1, choices: [{ label: "Attiéké", price: 0 }, { label: "Alloco", price: 0 }, { label: "Riz blanc", price: 0 }, { label: "Frites", price: 0 }, { label: "Akoumé / pâte", price: 0 }, { label: "Igname", price: 0 }] },
  { name: "Sauce", required: false, max: 1, choices: [{ label: "Sauce tomate", price: 0 }, { label: "Sauce arachide", price: 0 }, { label: "Sauce gombo", price: 0 }, { label: "Sauce feuille", price: 0 }] },
  { name: "Piment", required: false, max: 1, choices: [{ label: "Sans piment", price: 0 }, { label: "Un peu", price: 0 }, { label: "Bien pimenté", price: 0 }] },
  { name: "Taille", required: true, max: 1, choices: [{ label: "Petit", price: 0 }, { label: "Moyen", price: 500 }, { label: "Grand", price: 1000 }] },
  { name: "Suppléments", required: false, max: 4, choices: [{ label: "Œuf", price: 200 }, { label: "Avocat", price: 300 }, { label: "Poisson en plus", price: 1000 }, { label: "Viande en plus", price: 1000 }] },
];

export default function MenuEditor({ placeId, categories, items, canEdit, reload }: { placeId: string; categories: MCategory[]; items: MItem[]; canEdit: boolean; reload: () => void }) {
  const { t: trUi } = useT();
  const [edit, setEdit] = useState<Partial<MItem> | null>(null);
  const [newCat, setNewCat] = useState("");
  const run = async (fn: string, args: Record<string, unknown>, ok?: string) => {
    try { await frpc(fn, args); if (ok) toast.success(ok); reload(); return true; } catch (e) { toast.error(errMsg(e)); return false; }
  };

  return (
    <div className="space-y-4">
      {canEdit && <div className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-3">
        <div className="min-w-48 flex-1"><Label htmlFor="new-cat" className="text-xs"><T>{"Nouvelle rubrique"}</T></Label>
          <Input id="new-cat" value={newCat} maxLength={60} onChange={(e) => setNewCat(e.target.value)} placeholder={trUi("Entrées, Grillades, Boissons…")} /></div>
        <Button variant="outline" disabled={!newCat.trim()} onClick={async () => { if (await run("food_save_category", { p_place: placeId, p_name: newCat.trim() })) setNewCat(""); }}><Plus className="mr-1 h-4 w-4" /><T>{"Rubrique"}</T></Button>
        <Button onClick={() => setEdit({ price: 0, options: [], tags: [], allergens: [], spicy: 0, available: true, category_id: categories[0]?.id ?? null })}><Plus className="mr-1 h-4 w-4" /><T>{"Ajouter un plat"}</T></Button>
      </div>}
      {[...categories, { id: null as string | null, name: trUi("Sans rubrique"), position: 999 }].map((c) => {
        const list = items.filter((i) => i.category_id === c.id || (c.id === null && !categories.some((x) => x.id === i.category_id)));
        if (c.id === null && !list.length) return null;
        return (
          <section key={c.id ?? "none"} className="rounded-2xl border bg-card p-3">
            <header className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold">{c.name} <span className="text-xs font-normal text-muted-foreground">({list.length})</span></h3>
              {canEdit && c.id && <div className="flex gap-1">
                <Button size="icon" variant="ghost" aria-label={trUi("Renommer")} onClick={() => { const n = window.prompt(trUi("Nouveau nom"), c.name); if (n) run("food_save_category", { p_place: placeId, p_name: n, p_id: c.id }); }}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={trUi("Supprimer")} onClick={() => window.confirm(trUi("Supprimer la rubrique ? Les plats restent, sans rubrique.")) && run("food_delete_category", { p_id: c.id })}><Trash2 className="h-4 w-4" /></Button></div>}
            </header>
            {list.length === 0 ? <p className="text-xs text-muted-foreground"><T>{"Aucun plat."}</T></p> : <ul className="divide-y">
              {list.map((i) => (
                <li key={i.id} className={`flex items-center gap-3 py-2 text-sm ${i.available ? "" : "opacity-60"}`}>
                  {i.photo_url ? <img src={i.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover" loading="lazy" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted"><Camera className="h-4 w-4 text-muted-foreground" /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{i.name} · {fcfa(i.price)}</p>
                    <p className="text-xs text-muted-foreground">{[i.options.length ? `${i.options.length} ${trUi("groupe(s) d'options")}` : null, i.daily_limit ? `${i.left_today ?? i.daily_limit}/${i.daily_limit} ${trUi("aujourd'hui")}` : null,
                      i.available_from ? `${i.available_from.slice(0, 5)}–${i.available_to?.slice(0, 5)}` : null, i.available_days?.length ? i.available_days.map((d) => trUi(DAY_NAMES[d]).slice(0, 3)).join(" ") : null,
                      !i.available ? trUi("masqué (rupture)") : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Button size="sm" variant={i.available ? "outline" : "default"} onClick={() => run("food_item_status", { p_id: i.id, p_available: !i.available }, trUi(i.available ? "Plat masqué (rupture)" : "Plat de nouveau disponible"))}>
                    {i.available ? <EyeOff className="mr-1 h-4 w-4" /> : <Eye className="mr-1 h-4 w-4" />}<T>{i.available ? "Rupture" : "Dispo"}</T></Button>
                  {canEdit && <>
                    <Button size="icon" variant="ghost" aria-label={trUi("Modifier")} onClick={() => setEdit(i)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={trUi("Dupliquer")} onClick={() => setEdit({ ...i, id: undefined, name: `${i.name} (2)` })}><Copy className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={trUi("Supprimer")} onClick={() => window.confirm(trUi("Supprimer ce plat ?")) && run("food_item_status", { p_id: i.id, p_delete: true }, trUi("Plat supprimé"))}><Trash2 className="h-4 w-4" /></Button></>}
                </li>
              ))}
            </ul>}
          </section>
        );
      })}
      {items.length < 3 && <p className="text-xs text-muted-foreground"><T>{"Ajoutez au moins 3 plats avec leur prix pour publier votre restaurant."}</T></p>}
      {edit && <ItemForm placeId={placeId} categories={categories} item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function ItemForm({ placeId, categories, item, onClose, onSaved }: { placeId: string; categories: MCategory[]; item: Partial<MItem>; onClose: () => void; onSaved: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [f, setF] = useState<Partial<MItem>>(item);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MItem>(k: K, v: MItem[K] | null) => setF((x) => ({ ...x, [k]: v }));
  const groups = f.options ?? [];
  const setGroup = (i: number, g: OptionGroup | null) => set("options", g ? groups.map((x, j) => (j === i ? g : x)) : groups.filter((_, j) => j !== i));

  const upload = async (file: File | undefined) => {
    if (!file || !user) return;
    setBusy(true);
    try { set("photo_url", await uploadFile("product-media", user.id, file)); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await frpc("food_save_item", { p: { place_id: placeId, id: f.id ?? null, category_id: f.category_id ?? null, name: f.name, description: f.description ?? "", photo_url: f.photo_url ?? null,
        price: f.price, options: groups, tags: f.tags ?? [], allergens: f.allergens ?? [], spicy: f.spicy ?? 0, prep_minutes: f.prep_minutes ?? "", available: f.available ?? true,
        available_days: f.available_days ?? [], available_from: f.available_from ?? "", available_to: f.available_to ?? "", daily_limit: f.daily_limit ?? "" } });
      toast.success(trUi("Plat enregistré")); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle><T>{f.id ? "Modifier le plat" : "Nouveau plat"}</T></DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
          <label className="relative flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-muted text-xs text-muted-foreground">
            {f.photo_url ? <img src={f.photo_url} alt="" className="h-full w-full object-cover" /> : <span className="text-center"><Camera className="mx-auto h-5 w-5" /><T>{"Photo"}</T></span>}
            {busy && <Loader2 className="absolute h-5 w-5 animate-spin" />}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label htmlFor="it-name"><T>{"Nom du plat"}</T></Label><Input id="it-name" value={f.name ?? ""} maxLength={80} onChange={(e) => set("name", e.target.value)} placeholder={trUi("Poisson braisé, attiéké")} /></div>
            <div><Label htmlFor="it-price"><T>{"Prix (FCFA)"}</T></Label><Input id="it-price" type="number" min={0} value={f.price ?? 0} onChange={(e) => set("price", Number(e.target.value))} /></div>
            <div><Label htmlFor="it-cat"><T>{"Rubrique"}</T></Label>
              <select id="it-cat" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.category_id ?? ""} onChange={(e) => set("category_id", e.target.value || null)}>
                <option value="">{trUi("Sans rubrique")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          </div>
        </div>
        <div><Label htmlFor="it-desc"><T>{"Description"}</T></Label><Textarea id="it-desc" rows={2} maxLength={500} value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder={trUi("Ingrédients, quantité, comment c'est cuisiné")} /></div>

        <fieldset className="space-y-2 rounded-xl border p-3">
          <legend className="px-1 text-sm font-semibold"><T>{"Options et accompagnements"}</T></legend>
          {groups.map((g, i) => (
            <div key={i} className="space-y-1 rounded-lg bg-muted/50 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-8 flex-1" value={g.name} maxLength={50} onChange={(e) => setGroup(i, { ...g, name: e.target.value })} aria-label={trUi("Nom du groupe")} />
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={g.required} onChange={(e) => setGroup(i, { ...g, required: e.target.checked })} /><T>{"obligatoire"}</T></label>
                <label className="flex items-center gap-1 text-xs"><T>{"choix max"}</T><Input type="number" min={1} max={20} className="h-8 w-14" value={g.max} onChange={(e) => setGroup(i, { ...g, max: Number(e.target.value) || 1 })} /></label>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={trUi("Retirer le groupe")} onClick={() => setGroup(i, null)}><Trash2 className="h-4 w-4" /></Button>
              </div>
              {g.choices.map((c, j) => (
                <div key={j} className="flex gap-2">
                  <Input className="h-8 flex-1" value={c.label} maxLength={50} onChange={(e) => setGroup(i, { ...g, choices: g.choices.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} aria-label={trUi("Choix")} />
                  <Input className="h-8 w-24" type="number" min={0} value={c.price} onChange={(e) => setGroup(i, { ...g, choices: g.choices.map((x, k) => (k === j ? { ...x, price: Number(e.target.value) } : x)) })} aria-label={trUi("Supplément")} />
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={trUi("Retirer")} onClick={() => setGroup(i, { ...g, choices: g.choices.filter((_, k) => k !== j) })}><Trash2 className="h-3 w-3" /></Button>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setGroup(i, { ...g, choices: [...g.choices, { label: "", price: 0 }] })}><Plus className="mr-1 h-3 w-3" /><T>{"Choix"}</T></Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1">
            {PRESETS.filter((p) => !groups.some((g) => g.name === p.name)).map((p) => <Button key={p.name} size="sm" variant="outline" onClick={() => set("options", [...groups, structuredClone(p)])}><Plus className="mr-1 h-3 w-3" />{trUi(p.name)}</Button>)}
            <Button size="sm" variant="outline" onClick={() => set("options", [...groups, { name: trUi("Choix"), required: false, max: 1, choices: [{ label: "", price: 0 }] }])}><Plus className="mr-1 h-3 w-3" /><T>{"Autre groupe"}</T></Button>
          </div>
        </fieldset>

        <div><Label className="text-xs"><T>{"Étiquettes"}</T></Label>
          <div className="mt-1 flex flex-wrap gap-1">{TAGS.map((t) => { const on = (f.tags ?? []).includes(t.value); return (
            <button key={t.value} type="button" aria-pressed={on} onClick={() => set("tags", on ? (f.tags ?? []).filter((x) => x !== t.value) : [...(f.tags ?? []), t.value])}
              className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-primary bg-primary/10 text-primary" : ""}`}><T>{t.label}</T></button>); })}</div></div>
        <div className="grid gap-2 sm:grid-cols-4">
          <div><Label htmlFor="it-spicy" className="text-xs"><T>{"Piment (0-3)"}</T></Label><Input id="it-spicy" type="number" min={0} max={3} value={f.spicy ?? 0} onChange={(e) => set("spicy", Number(e.target.value))} /></div>
          <div><Label htmlFor="it-limit" className="text-xs"><T>{"Quantité par jour"}</T></Label><Input id="it-limit" type="number" min={1} value={f.daily_limit ?? ""} onChange={(e) => set("daily_limit", e.target.value ? Number(e.target.value) : null)} placeholder="∞" /></div>
          <div><Label htmlFor="it-from" className="text-xs"><T>{"Servi de"}</T></Label><Input id="it-from" type="time" value={f.available_from?.slice(0, 5) ?? ""} onChange={(e) => set("available_from", e.target.value || null)} /></div>
          <div><Label htmlFor="it-to" className="text-xs"><T>{"à"}</T></Label><Input id="it-to" type="time" value={f.available_to?.slice(0, 5) ?? ""} onChange={(e) => set("available_to", e.target.value || null)} /></div>
        </div>
        <div><Label className="text-xs"><T>{"Jours (aucun coché = tous les jours)"}</T></Label>
          <div className="mt-1 flex flex-wrap gap-1">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const on = (f.available_days ?? []).includes(d); return (
            <button key={d} type="button" aria-pressed={on} onClick={() => set("available_days", on ? (f.available_days ?? []).filter((x) => x !== d) : [...(f.available_days ?? []), d])}
              className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-primary bg-primary/10 text-primary" : ""}`}>{trUi(DAY_NAMES[d])}</button>); })}</div></div>
        <div><Label htmlFor="it-all" className="text-xs"><T>{"Allergènes (séparés par des virgules)"}</T></Label>
          <Input id="it-all" value={(f.allergens ?? []).join(", ")} onChange={(e) => set("allergens", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder={trUi("arachide, crustacés, lait")} /></div>
        <Button onClick={save} disabled={busy || !f.name || (f.name?.trim().length ?? 0) < 2}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Enregistrer"}</T></Button>
      </DialogContent>
    </Dialog>
  );
}
