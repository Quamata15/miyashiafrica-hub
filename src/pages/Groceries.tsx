// Shopping list: write (or say) what you need, see the cheapest offers around you and the
// market reference price, add the best ones to the cart.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCart } from "@/hooks/useCart";
import { useNearMe } from "@/hooks/useNearMe";
import { fcfa } from "@/lib/prefs";
import PageShell from "@/components/layout/PageShell";
import { VoiceSearchButton } from "@/components/search/SmartSearch";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Check, Plus, ShoppingCart, Trash2 } from "lucide-react";

type ListItem = { label: string; qty: number; checked?: boolean };
type Offer = { product_id: string; title: string; price: number; list_price: number; image: string | null; shop: string | null; shop_slug: string | null; distance_km: number | null };
type Row = { item: string; ref: { price: number; unit: string; city: string } | null; offers: Offer[] };
const LOCAL = "miyashi_shopping_list";

export default function Groceries() {
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { pos } = useNearMe();
  const [items, setItems] = useState<ListItem[]>([]);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (user) supabase.from("shopping_lists").select("items").eq("user_id", user.id).maybeSingle().then(({ data }) => { setItems((data?.items as ListItem[]) ?? []); loaded.current = true; });
    else { try { setItems(JSON.parse(localStorage.getItem(LOCAL) ?? "[]")); } catch { /* none */ } loaded.current = true; }
  }, [user]);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      if (user) supabase.from("shopping_lists").upsert({ user_id: user.id, items, updated_at: new Date().toISOString() }).then(() => undefined);
      else try { localStorage.setItem(LOCAL, JSON.stringify(items)); } catch { /* ignore */ }
    }, 600);
    return () => clearTimeout(t);
  }, [items, user]);

  const add = (raw: string) => {
    const parts = raw.split(/[,;\n]| et /).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    setItems((l) => [...l, ...parts.filter((p) => !l.some((x) => x.label.toLowerCase() === p.toLowerCase())).map((p) => ({ label: p.slice(0, 60), qty: 1 }))].slice(0, 60));
    setText("");
  };
  const compare = async () => {
    const todo = items.filter((i) => !i.checked).map((i) => i.label);
    if (!todo.length) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("compare_basket", { p_items: todo, p_lat: pos?.lat, p_lng: pos?.lng });
    setBusy(false);
    if (error) return toast.error(error.message);
    setRows(data as Row[]);
  };
  const addBest = async () => {
    let n = 0;
    for (const r of rows ?? []) {
      const best = r.offers[0];
      const qty = items.find((i) => i.label === r.item)?.qty ?? 1;
      if (best) { await addToCart(best.product_id, undefined, qty); n++; }
    }
    toast.success(`${n} article(s) ajouté(s) au panier`);
  };
  const total = (rows ?? []).reduce((s, r) => s + (r.offers[0] ? r.offers[0].price * (items.find((i) => i.label === r.item)?.qty ?? 1) : 0), 0);

  return (
    <PageShell wide title="Ma liste de courses" description="Notez ce qu'il vous faut : MIYASHI trouve les prix les plus bas autour de vous.">
      <div className="grid gap-4 lg:grid-cols-[360px_1fr] lg:items-start">
        <Card>
          <CardContent className="space-y-3 p-4">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(text); }}>
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="riz, huile, oignons…" aria-label="Ajouter des articles" />
              <VoiceSearchButton onResult={(t: string) => add(t)} />
              <Button type="submit" size="icon" aria-label="Ajouter"><Plus className="h-4 w-4" /></Button>
            </form>
            <ul className="space-y-1.5">
              {items.map((it, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <button type="button" aria-label={it.checked ? "Décocher" : "Cocher"} onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, checked: !x.checked } : x)))}
                    className={`flex h-5 w-5 items-center justify-center rounded border ${it.checked ? "border-primary bg-primary text-primary-foreground" : ""}`}>{it.checked && <Check className="h-3 w-3" />}</button>
                  <span className={`flex-1 ${it.checked ? "text-muted-foreground line-through" : ""}`}>{it.label}</span>
                  <Input type="number" min={1} className="h-8 w-16" aria-label="Quantité" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} />
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Retirer" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                </li>
              ))}
              {!items.length && <p className="text-sm text-muted-foreground">Votre liste est vide. Écrivez ou dites ce qu'il vous faut.</p>}
            </ul>
            <Button className="w-full" onClick={compare} disabled={busy || !items.some((i) => !i.checked)}>{busy ? "Recherche…" : "Trouver les meilleurs prix"}</Button>
            <p className="text-xs text-muted-foreground">{pos ? "Offres à moins de 25 km de vous." : "Activez la position (page Marketplace) pour voir les offres autour de vous."}</p>
          </CardContent>
        </Card>
        <div className="space-y-3">
          {rows?.map((r) => (
            <Card key={r.item}><CardContent className="p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-semibold capitalize">{r.item}</span>
                {r.ref && <Badge variant="outline">Prix du marché : {fcfa(r.ref.price)} / {r.ref.unit}</Badge>}
                {!r.offers.length && <span className="text-sm text-muted-foreground">Pas encore d'offre — <Link to={`/marketplace?q=${encodeURIComponent(r.item)}`} className="text-primary underline">chercher plus loin</Link></span>}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {r.offers.map((o, k) => (
                  <Link key={o.product_id} to={`/product/${o.product_id}`} className={`flex gap-2 rounded-lg border p-2 text-sm hover:border-primary/50 ${k === 0 ? "border-emerald-500/60" : ""}`}>
                    {o.image && <img src={o.image} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded object-cover" />}
                    <div className="min-w-0">
                      <p className="truncate">{o.title}</p>
                      <p className="font-semibold text-primary">{fcfa(o.price)}{o.price < o.list_price && <span className="ml-1 text-xs text-muted-foreground line-through">{fcfa(o.list_price)}</span>}</p>
                      <p className="truncate text-xs text-muted-foreground">{o.shop}{o.distance_km != null ? ` · ${o.distance_km} km` : ""}{k === 0 ? " · le moins cher" : ""}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </CardContent></Card>
          ))}
          {rows && rows.some((r) => r.offers.length) && (
            <Card><CardContent className="flex flex-wrap items-center gap-3 p-4">
              <span>Panier le moins cher : <strong>{fcfa(total)}</strong></span>
              <Button onClick={addBest}><ShoppingCart className="mr-1 h-4 w-4" />Tout ajouter au panier</Button>
              <span className="text-xs text-muted-foreground">Astuce : sur la fiche d'un produit, « Achat groupé » permet d'obtenir le prix de gros à plusieurs.</span>
            </CardContent></Card>
          )}
          {!rows && <p className="text-sm text-muted-foreground">Les meilleures offres apparaîtront ici.</p>}
        </div>
      </div>
    </PageShell>
  );
}
