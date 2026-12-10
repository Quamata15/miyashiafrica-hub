// Lot 16 · plusieurs entrepôts (le stock du produit = somme des entrepôts), étiquettes prix avec QR,
// et délai de retour accepté par la boutique.
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { esc, printHtml } from "@/lib/exporting";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Printer, Warehouse, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";

type P = { id: string; title: string; price: number; stock: number | null; sku?: string | null };
type W = Tables<"warehouses">;

function useProducts(sellerId: string) {
  const [products, setProducts] = useState<P[]>([]);
  const load = useCallback(() => {
    supabase.from("products").select("id, title, price, stock").eq("seller_id", sellerId).is("deleted_at", null).order("title").limit(300)
      .then(({ data }) => setProducts((data as P[]) ?? []));
  }, [sellerId]);
  useEffect(() => { load(); }, [load]);
  return { products, reload: load };
}

export function Warehouses({ sellerId, isOwner }: { sellerId: string; isOwner: boolean }) {
  const { products, reload } = useProducts(sellerId);
  const [whs, setWhs] = useState<W[]>([]);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const load = useCallback(async () => {
    const { data } = await supabase.from("warehouses").select("*").eq("owner_id", sellerId).order("is_primary", { ascending: false }).order("created_at");
    setWhs(data ?? []);
    const ids = (data ?? []).map((w) => w.id);
    if (!ids.length) return setStock({});
    const { data: st } = await supabase.from("warehouse_stock").select("*").in("warehouse_id", ids);
    setStock(Object.fromEntries((st ?? []).map((r) => [`${r.warehouse_id}:${r.product_id}`, r.qty])));
  }, [sellerId]);
  useEffect(() => { load(); }, [load]);

  if (!isOwner) return <p className="text-sm text-muted-foreground">Les entrepôts sont gérés par le propriétaire de la boutique.</p>;

  const add = async () => {
    if (name.trim().length < 2) return;
    const { error } = await supabase.from("warehouses").insert({ owner_id: sellerId, name: name.trim(), city: city.trim() || null, is_primary: whs.length === 0 });
    if (error) return toast.error(errMsg(error));
    setName(""); setCity(""); load();
  };
  const setPrimary = async (w: W) => {
    await supabase.from("warehouses").update({ is_primary: false }).eq("owner_id", sellerId).eq("is_primary", true);
    const { error } = await supabase.from("warehouses").update({ is_primary: true }).eq("id", w.id);
    if (error) toast.error(errMsg(error)); load();
  };
  const remove = async (w: W) => {
    if (!confirm(`Supprimer « ${w.name} » ? Son stock sera retiré du total des produits.`)) return;
    const { error } = await supabase.from("warehouses").delete().eq("id", w.id);
    if (error) return toast.error(errMsg(error));
    load(); reload();
  };
  const saveQty = async (w: W, p: P, v: string) => {
    const qty = Math.max(0, Math.floor(Number(v) || 0));
    const key = `${w.id}:${p.id}`;
    if (stock[key] === qty) return;
    const { error } = await supabase.from("warehouse_stock").upsert({ warehouse_id: w.id, product_id: p.id, qty });
    if (error) return toast.error(errMsg(error));
    setStock({ ...stock, [key]: qty }); reload();
  };

  return (
    <Card><CardContent className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Warehouse className="h-4 w-4" />Entrepôts et dépôts</h3>
      <p className="text-sm text-muted-foreground">Le stock affiché aux clients est la somme de vos entrepôts. Une vente est prise dans l'entrepôt le mieux fourni ; un retour revient dans l'entrepôt principal.</p>
      <div className="flex flex-wrap gap-2">
        <Input className="w-48" placeholder="Nom (ex. Dépôt Adidogomé)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom de l'entrepôt" />
        <Input className="w-36" placeholder="Ville" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Ville" />
        <Button onClick={add} disabled={name.trim().length < 2}>Ajouter</Button>
      </div>
      {!!whs.length && (
        <>
          <div className="flex flex-wrap gap-2">
            {whs.map((w) => (
              <span key={w.id} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm">
                {w.name}{w.city ? ` · ${w.city}` : ""}
                {w.is_primary ? <Badge className="ml-1">Principal</Badge> : <button type="button" className="ml-1 text-xs text-primary underline" onClick={() => setPrimary(w)}>principal</button>}
                <button type="button" aria-label={`Supprimer ${w.name}`} onClick={() => remove(w)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></button>
              </span>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left"><th className="py-1 pr-2">Produit</th>{whs.map((w) => <th key={w.id} className="px-1">{w.name}</th>)}<th className="px-1">Total</th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b">
                    <td className="max-w-[14rem] truncate py-1 pr-2">{p.title}</td>
                    {whs.map((w) => (
                      <td key={w.id} className="px-1">
                        <Input type="number" min={0} inputMode="numeric" className="h-8 w-20" defaultValue={stock[`${w.id}:${p.id}`] ?? ""} placeholder="0"
                          aria-label={`${p.title} · ${w.name}`} onBlur={(e) => saveQty(w, p, e.target.value)} />
                      </td>
                    ))}
                    <td className="px-1 font-medium">{p.stock ?? "∞"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </CardContent></Card>
  );
}

export function PriceLabels({ sellerId }: { sellerId: string }) {
  const { products } = useProducts(sellerId);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const print = async () => {
    const list = products.filter((p) => picked.includes(p.id));
    if (!list.length) return toast.error("Choisissez au moins un article.");
    setBusy(true);
    const cells = await Promise.all(list.map(async (p) => {
      const qr = await QRCode.toDataURL(`${window.location.origin}/product/${p.id}`, { margin: 0, width: 160 });
      return `<div class="lbl"><img src="${qr}" alt=""><div><p class="t">${esc(p.title)}</p><p class="p">${esc(fcfa(p.price))}</p><p class="s">Scannez · payez dans l'app MIYASHI</p></div></div>`;
    }));
    setBusy(false);
    const ok = printHtml("Étiquettes prix", `<style>.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}.lbl{display:flex;gap:8px;align-items:center;border:1px dashed #999;border-radius:6px;padding:6px;break-inside:avoid}
.lbl img{width:26mm;height:26mm}.t{font-weight:600;margin:0;font-size:12px}.p{font-size:18px;font-weight:800;margin:2px 0;color:#b45309}.s{font-size:9px;color:#666;margin:0}</style>
<h1>Étiquettes prix</h1><div class="grid">${cells.join("")}</div>`);
    if (!ok) toast.error("Autorisez les fenêtres pour imprimer.");
  };
  return (
    <Card><CardContent className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Printer className="h-4 w-4" />Étiquettes prix avec QR</h3>
      <p className="text-sm text-muted-foreground">À coller en boutique : le client scanne, voit la fiche et paie dans l'app. 3 étiquettes par ligne sur une page A4.</p>
      <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
        {products.map((p) => {
          const on = picked.includes(p.id);
          return <button key={p.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])}
            className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary/10" : ""}`}>{p.title} · {fcfa(p.price)}</button>;
        })}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setPicked(picked.length === products.length ? [] : products.map((p) => p.id))}>{picked.length === products.length ? "Aucun" : "Tout choisir"}</Button>
        <Button size="sm" onClick={print} disabled={busy || !picked.length}>{busy ? "…" : `Imprimer ${picked.length || ""} étiquette${picked.length > 1 ? "s" : ""}`}</Button>
      </div>
    </CardContent></Card>
  );
}

export function ReturnPolicy({ shop, onSaved }: { shop: Tables<"shops">; onSaved: (s: Tables<"shops">) => void }) {
  const [days, setDays] = useState(shop.return_days ?? 7);
  const save = async (d: number) => {
    setDays(d);
    const { data, error } = await supabase.from("shops").update({ return_days: d }).eq("id", shop.id).select("*").single();
    if (error) return toast.error(errMsg(error));
    onSaved(data); toast.success("Politique de retour enregistrée.");
  };
  return (
    <Card><CardContent className="space-y-2 p-4">
      <h3 className="font-semibold">Retours acceptés</h3>
      <p className="text-sm text-muted-foreground">Article défectueux, différent de l'annonce ou erroné : retour toujours possible 7 jours. Ce réglage concerne les clients qui changent d'avis.</p>
      <div className="flex flex-wrap gap-2">
        {[0, 3, 7, 14, 30].map((d) => <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => save(d)}>{d === 0 ? "Pas de retour" : `${d} jours`}</Button>)}
      </div>
    </CardContent></Card>
  );
}
