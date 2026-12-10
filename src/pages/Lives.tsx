// Lot 16 · ventes en direct : les vendeurs programment un direct (Facebook, TikTok, YouTube, Instagram)
// et y épinglent leurs articles ; l'achat se fait dans l'app.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import PageShell, { EmptyState } from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Radio, CalendarPlus, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { T, useT } from "@/lib/i18n";

type Live = Tables<"live_sessions">;
type P = { id: string; title: string; price: number; images: string[] | null };

const status = (l: Live) => {
  const start = new Date(l.starts_at).getTime(), end = start + l.duration_min * 60000, now = Date.now();
  if (l.cancelled) return "cancelled";
  return now < start ? "soon" : now <= end ? "live" : "done";
};

function ScheduleForm({ onDone }: { onDone: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [duration, setDuration] = useState(60);
  const [url, setUrl] = useState("");
  const [desc, setDesc] = useState("");
  const [mine, setMine] = useState<P[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user) return;
    supabase.from("products").select("id, title, price, images").eq("seller_id", user.id).eq("is_active", true).is("deleted_at", null)
      .order("created_at", { ascending: false }).limit(60).then(({ data }) => setMine((data as P[]) ?? []));
  }, [user]);
  const save = async () => {
    if (!title.trim() || !when) return toast.error("Titre et date requis.");
    setBusy(true);
    const { error } = await supabase.rpc("schedule_live", {
      p_title: title, p_starts_at: new Date(when).toISOString(), p_duration: duration, p_stream_url: url || undefined, p_products: picked, p_description: desc || undefined,
    });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Direct programmé : vos abonnés sont prévenus.");
    setTitle(""); setWhen(""); setUrl(""); setDesc(""); setPicked([]);
    onDone();
  };
  return (
    <Card className="mb-4"><CardContent className="space-y-3 p-4">
      <h2 className="flex items-center gap-2 font-semibold"><CalendarPlus className="h-4 w-4" /><T>{"Programmer un direct"}</T></h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder={trUi("Titre (ex. Déstockage pagnes wax)")} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} aria-label={trUi("Titre du direct")} />
        <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={trUi("Date et heure")} />
        <Input placeholder={trUi("Lien du direct (Facebook, TikTok, YouTube, Instagram)")} value={url} onChange={(e) => setUrl(e.target.value)} aria-label={trUi("Lien du direct")} />
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="h-10 rounded-md border border-input bg-background px-3" aria-label={trUi("Durée")}>
          {[30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} {trUi("minutes")}</option>)}
        </select>
      </div>
      <Textarea rows={2} maxLength={1000} placeholder={trUi("Ce que vous allez montrer (facultatif)")} value={desc} onChange={(e) => setDesc(e.target.value)} />
      {!!mine.length && (
        <div>
          <p className="mb-1 text-sm font-medium"><T>{"Articles présentés ("}</T>{picked.length}/30)</p>
          <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {mine.map((p) => {
              const on = picked.includes(p.id);
              return <button key={p.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : picked.length < 30 ? [...picked, p.id] : picked)}
                className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary/10" : ""}`}>{p.title}</button>;
            })}
          </div>
        </div>
      )}
      <Button onClick={save} disabled={busy}>{busy ? "…" : trUi("Programmer")}</Button>
    </CardContent></Card>
  );
}

export default function Lives() {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const sp = useSpaces();
  const [lives, setLives] = useState<Live[] | null>(null);
  const [products, setProducts] = useState<Record<string, P>>({});
  const [shops, setShops] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data } = await supabase.from("live_sessions").select("*").gte("starts_at", new Date(Date.now() - 6 * 3600e3).toISOString())
      .order("starts_at").limit(60);
    const rows = (data ?? []).filter((l) => !l.cancelled || l.seller_id === user?.id);
    setLives(rows);
    const ids = [...new Set(rows.flatMap((l) => l.product_ids))];
    if (ids.length) {
      const { data: ps } = await supabase.from("products").select("id, title, price, images").in("id", ids.slice(0, 200));
      setProducts(Object.fromEntries(((ps as P[]) ?? []).map((p) => [p.id, p])));
    }
    const sellers = [...new Set(rows.map((l) => l.seller_id))];
    if (sellers.length) {
      const { data: sh } = await supabase.from("shops").select("owner_id, name").in("owner_id", sellers);
      setShops(Object.fromEntries((sh ?? []).map((s) => [s.owner_id, s.name])));
    }
  }, [user?.id]);
  useEffect(() => { load(); }, [load]);

  const cancel = async (id: string) => {
    const { error } = await supabase.rpc("cancel_live", { p_id: id });
    if (error) return toast.error(errMsg(error));
    toast.success("Direct annulé."); load();
  };

  return (
    <PageShell title={trUi("Ventes en direct")} description="Regardez les vendeurs présenter leurs articles en vidéo, puis achetez dans l'app.">
      {user && sp.can("sell") && <ScheduleForm onDone={load} />}
      {lives && !lives.length && <EmptyState icon={<Radio className="h-6 w-6" />} title={trUi("Aucun direct prévu")}><T>{"Suivez vos boutiques préférées : vous serez prévenu de leur prochain direct."}</T></EmptyState>}
      <div className="space-y-3">
        {lives?.map((l) => {
          const st = status(l);
          return (
            <Card key={l.id} className={st === "live" ? "border-red-500/60" : ""}><CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{l.title}</p>
                  <p className="text-sm text-muted-foreground">{shops[l.seller_id] ?? trUi("Boutique")} · {new Date(l.starts_at).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {l.duration_min} {" "}<T>{"min"}</T></p>
                </div>
                {st === "live" ? <Badge className="bg-red-600 text-white"><T>{"● En direct"}</T></Badge> : st === "soon" ? <Badge variant="outline"><T>{"Bientôt"}</T></Badge> : st === "cancelled" ? <Badge variant="secondary"><T>{"Annulé"}</T></Badge> : <Badge variant="secondary"><T>{"Terminé"}</T></Badge>}
              </div>
              {l.description && <p className="text-sm">{l.description}</p>}
              {!!l.product_ids.length && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {l.product_ids.map((id) => products[id] && (
                    <Link key={id} to={`/product/${id}`} className="w-28 shrink-0 rounded-lg border p-1 text-xs hover:border-primary/50">
                      {products[id].images?.[0] && <img src={products[id].images![0]} alt="" loading="lazy" className="mb-1 h-20 w-full rounded object-cover" />}
                      <span className="line-clamp-1">{products[id].title}</span>
                      <span className="font-semibold">{fcfa(products[id].price)}</span>
                    </Link>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {l.stream_url && st !== "cancelled" && <Button asChild size="sm" variant={st === "live" ? "default" : "outline"}><a href={l.stream_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1 h-4 w-4" />{st === "live" ? trUi("Regarder le direct") : trUi("Lien du direct")}</a></Button>}
                <Button asChild size="sm" variant="ghost"><Link to={`/user/${l.seller_id}`}><T>{"Voir la boutique"}</T></Link></Button>
                {l.seller_id === user?.id && st === "soon" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => cancel(l.id)}><T>{"Annuler"}</T></Button>}
              </div>
              <p className="text-xs text-muted-foreground"><T>{"Achetez uniquement dans l'app MIYASHI : jamais de paiement en espèces ni par transfert direct au vendeur."}</T></p>
            </CardContent></Card>
          );
        })}
      </div>
    </PageShell>
  );
}
