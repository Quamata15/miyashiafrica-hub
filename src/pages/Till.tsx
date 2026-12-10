// Till for the physical shop: tap the items, take the money, give a receipt with a QR code.
// Works without network: sales wait on the phone and are sent when the connection is back.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import PageShell from "@/components/layout/PageShell";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { QrScanner } from "@/components/commerce/CodeScanner";
import { feedback } from "@/lib/display";
import { CloudOff, Minus, Plus, Printer, Search, Trash2 } from "lucide-react";

type Item = { id: string; title: string; price: number; stock: number | null; images: string[] | null };
type Line = { product_id?: string; label: string; qty: number; unit_price: number };
type Pending = { offline_id: string; items: Line[]; payment: string; sold_at: string };
type Summary = { sales: number; total: number; by_method: Record<string, number>; top: { label: string; qty: number; amount: number }[]; online: number };
// Plus d'espèces : chaque vente se paie par QR dans l'app. Les autres libellés restent pour l'historique.
const METHOD_LABELS: Record<string, string> = { app: "QR dans l'app", cash: "Espèces (ancien)", mobile_money: "Mobile money (ancien)", card: "Carte (ancien)", other: "Autre (ancien)" };
const KEY = (u: string) => `miyashi_till_queue_${u}`;
const CATALOGUE = (u: string) => `miyashi_till_items_${u}`;
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return d; } };

export default function Till() {
  const { user } = useAuth();
  const sp = useSpaces();
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [qrPay, setQrPay] = useState<{ total: number; qr: string; lines: Line[] } | null>(null);
  const [free, setFree] = useState({ label: "", price: "" });
  const [queue, setQueue] = useState<Pending[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [receipt, setReceipt] = useState<{ code: string; total: number; qr: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSummary = useCallback(() => { supabase.rpc("pos_summary").then(({ data }) => data && setSummary(data as Summary)); }, []);
  useEffect(() => {
    if (!user) return;
    setItems(read(CATALOGUE(user.id), []));
    setQueue(read(KEY(user.id), []));
    supabase.from("products").select("id, title, price, stock, images").eq("seller_id", user.id).eq("is_active", true).is("deleted_at", null).order("title").limit(500)
      .then(({ data }) => { if (data) { setItems(data as Item[]); try { localStorage.setItem(CATALOGUE(user.id), JSON.stringify(data)); } catch { /* storage full */ } } });
    loadSummary();
  }, [user, loadSummary]);

  const saveQueue = (qq: Pending[]) => { setQueue(qq); if (user) try { localStorage.setItem(KEY(user.id), JSON.stringify(qq)); } catch { /* ignore */ } };
  const sync = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    const qq = read<Pending[]>(KEY(user.id), []);
    if (!qq.length) return;
    const left: Pending[] = [];
    for (const p of qq) {
      const { error } = await supabase.rpc("pos_sale", { p_items: p.items, p_payment: p.payment, p_offline_id: p.offline_id, p_sold_at: p.sold_at });
      if (error && /fetch|network|Failed/i.test(error.message)) left.push(p);
      else if (error) toast.error(`Vente du ${new Date(p.sold_at).toLocaleTimeString("fr-FR")} refusée : ${errMsg(error)}`);
    }
    saveQueue(left);
    if (left.length < qq.length) { toast.success(`${qq.length - left.length} vente(s) hors ligne envoyée(s)`); loadSummary(); }
  }, [user, loadSummary]);
  useEffect(() => { sync(); window.addEventListener("online", sync); return () => window.removeEventListener("online", sync); }, [sync]);

  const add = (it: Item) => setCart((c) => {
    const i = c.findIndex((l) => l.product_id === it.id);
    if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
    return [...c, { product_id: it.id, label: it.title, qty: 1, unit_price: Number(it.price) }];
  });
  // Barcode scan (#42): match a variant SKU of one of my products, else use the code as the search text.
  const onScan = useCallback(async (code: string) => {
    const c = code.trim();
    const { data } = await supabase.from("product_variants").select("product_id").eq("sku", c).limit(1).maybeSingle();
    const hit = data && items.find((i) => i.id === data.product_id);
    if (hit) { add(hit); feedback(true); toast.success(`${hit.title} ajouté`); }
    else { setQ(c); toast.message("Code inconnu : recherche lancée"); }
  }, [items]);
  const total = cart.reduce((s, l) => s + Math.round(l.qty * l.unit_price), 0);
  const shown = useMemo(() => (q ? items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase())) : items).slice(0, 60), [items, q]);

  // Encaissement : le client scanne le QR (montant pré-rempli) et paie depuis son portefeuille.
  // La caisse attend ce paiement puis l'associe à la vente : aucune vente sans paiement reçu dans l'app.
  const pay = async () => {
    if (!cart.length || !user) return;
    if (!navigator.onLine) return toast.error("Pas de réseau : le client doit payer dans l'app. Réessayez dès que le réseau revient.");
    const link = `${window.location.origin}/payer?m=${user.id}&a=${total}`;
    setQrPay({ total, lines: cart, qr: await QRCode.toDataURL(link, { margin: 1, width: 260 }) });
  };
  const finish = useCallback(async (manual = false) => {
    if (!qrPay || busy) return;
    const { data: found, error: fe } = await supabase.rpc("till_find_payment", { p_amount: qrPay.total });
    if (fe) { if (manual) toast.error(errMsg(fe)); return; }
    const hit = found as { ref: string; amount: number; at: string } | null;
    if (!hit) { if (manual) toast.message("Paiement pas encore reçu. Demandez au client de valider sur son téléphone."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("pos_sale", { p_items: qrPay.lines, p_payment: "app", p_offline_id: crypto.randomUUID(), p_payment_ref: hit.ref });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    const r = data as { receipt_code: string; total: number };
    const link = `${window.location.origin}/recu/${r.receipt_code}`;
    setQrPay(null);
    setReceipt({ code: r.receipt_code, total: r.total, qr: await QRCode.toDataURL(link, { margin: 1, width: 220 }) });
    setCart([]); loadSummary(); feedback(true);
  }, [qrPay, busy, loadSummary]);
  useEffect(() => {
    if (!qrPay) return;
    const t = window.setInterval(() => { void finish(); }, 4000);
    return () => window.clearInterval(t);
  }, [qrPay, finish]);

  if (!user || sp.loading) return <PageShell title="Caisse"><div /></PageShell>;
  if (!sp.can("sell")) return <PageShell title="Caisse"><SpaceLocked feature="sell" /></PageShell>;
  return (
    <PageShell wide title="Caisse" description="Vos ventes au comptoir, même sans réseau. Le stock baisse tout seul.">
      {queue.length > 0 && <p className="mb-3 flex items-center gap-2 rounded-lg bg-amber-500/10 p-2 text-sm"><CloudOff className="h-4 w-4" />{queue.length} vente(s) en attente d'envoi <Button size="sm" variant="outline" onClick={sync}>Envoyer</Button></p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px] lg:items-start">
        <Card>
          <CardContent className="space-y-3 p-3">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un article" className="pl-9" /></div>
            <QrScanner onCode={onScan} label="Scanner un code-barres" hint="Le scanner de code-barres n'est pas pris en charge par ce navigateur : tapez le code dans la recherche." />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((it) => (
                <button key={it.id} type="button" onClick={() => add(it)} className="flex flex-col overflow-hidden rounded-xl border bg-card text-left hover:border-primary/60 active:scale-[0.98]">
                  <div className="aspect-[4/3] bg-muted">{it.images?.[0] && <img src={it.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
                  <div className="p-2"><p className="line-clamp-2 text-sm font-medium">{it.title}</p><p className="text-sm font-semibold text-primary">{fcfa(it.price)}</p>{(it.stock ?? 0) <= 3 && <p className="text-xs text-destructive">Stock : {it.stock ?? 0}</p>}</div>
                </button>
              ))}
              {!shown.length && <p className="col-span-full text-sm text-muted-foreground">Aucun article. <Link to="/create?type=product" className="text-primary underline">Ajouter un produit</Link> ou utilisez « Article libre ».</p>}
            </div>
            <form className="flex flex-wrap gap-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); const pr = Number(free.price); if (!free.label.trim() || !(pr >= 0)) return; setCart((c) => [...c, { label: free.label.trim(), qty: 1, unit_price: pr }]); setFree({ label: "", price: "" }); }}>
              <Input className="min-w-0 flex-1" placeholder="Article libre (hors catalogue)" value={free.label} onChange={(e) => setFree({ ...free, label: e.target.value })} />
              <Input className="w-28" type="number" min={0} placeholder="Prix" value={free.price} onChange={(e) => setFree({ ...free, price: e.target.value })} />
              <Button type="submit" variant="outline"><Plus className="h-4 w-4" /></Button>
            </form>
          </CardContent>
        </Card>
        <div className="space-y-4 lg:sticky lg:top-24">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Panier</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {cart.map((l, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{l.label}</span>
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="Moins" onClick={() => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}><Minus className="h-3 w-3" /></Button>
                  <span className="w-6 text-center tabular-nums">{l.qty}</span>
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="Plus" onClick={() => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x)))}><Plus className="h-3 w-3" /></Button>
                  <Input type="number" min={0} className="h-8 w-24 text-right" aria-label="Prix unitaire" value={l.unit_price} onChange={(e) => setCart((c) => c.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} />
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Retirer" onClick={() => setCart((c) => c.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
              {!cart.length && <p className="text-sm text-muted-foreground">Touchez un article pour l'ajouter.</p>}
              <div className="flex items-center justify-between border-t pt-2 text-lg font-bold"><span>Total</span><span>{fcfa(total)}</span></div>
              <p className="text-xs text-muted-foreground">Paiement uniquement dans l'app : le client scanne votre QR et paie depuis son portefeuille. N'acceptez jamais d'espèces.</p>
              <Button className="h-12 w-full text-base" disabled={!cart.length || busy || total <= 0} onClick={pay}>{busy ? "…" : `Encaisser ${fcfa(total)} par QR`}</Button>
            </CardContent>
          </Card>
          {summary && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Aujourd'hui</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>Caisse : <strong>{fcfa(summary.total)}</strong> ({summary.sales} vente{summary.sales > 1 ? "s" : ""})</p>
                <p className="flex flex-wrap gap-1">{Object.entries(summary.by_method).map(([k, v]) => <Badge key={k} variant="outline">{METHOD_LABELS[k] ?? k} : {fcfa(v)}</Badge>)}</p>
                <p>En ligne : <strong>{fcfa(summary.online)}</strong></p>
                {summary.top.length > 0 && <p className="text-muted-foreground">Meilleures ventes : {summary.top.map((t) => `${t.label} (${t.qty})`).join(", ")}</p>}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <Dialog open={!!qrPay} onOpenChange={(o) => !o && setQrPay(null)}>
        <DialogContent className="max-w-xs text-center">
          <DialogHeader><DialogTitle>Paiement dans l'app</DialogTitle></DialogHeader>
          {qrPay && <>
            <p className="text-2xl font-bold">{fcfa(qrPay.total)}</p>
            <img src={qrPay.qr} alt="QR de paiement" className="mx-auto h-52 w-52 rounded-lg border bg-white p-1" />
            <p className="text-xs text-muted-foreground">Le client scanne ce code, vérifie votre nom et le montant, puis paie depuis son portefeuille. La vente s'enregistre dès que l'argent est reçu.</p>
            <p className="animate-pulse text-sm">En attente du paiement…</p>
            <Button variant="outline" disabled={busy} onClick={() => finish(true)}>J'ai reçu le paiement, vérifier</Button>
          </>}
        </DialogContent>
      </Dialog>
      <Dialog open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-xs text-center">
          <DialogHeader><DialogTitle>Vente enregistrée</DialogTitle></DialogHeader>
          {receipt && <>
            <p className="text-2xl font-bold">{fcfa(receipt.total)}</p>
            <img loading="lazy" decoding="async" src={receipt.qr} alt={`QR du reçu ${receipt.code}`} className="mx-auto h-44 w-44" />
            <p className="text-xs text-muted-foreground">Le client scanne le code pour garder son reçu. Code : <span className="font-mono">{receipt.code}</span></p>
            <Button variant="outline" asChild><Link to={`/recu/${receipt.code}`} target="_blank"><Printer className="mr-1 h-4 w-4" />Imprimer le reçu</Link></Button>
          </>}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
