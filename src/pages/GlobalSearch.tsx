// One search box for the whole platform: products, services, jobs, rentals, shops, talent; searches can be saved with a daily alert.
import { T } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { mrpc } from "@/lib/mobility";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Bell, BellOff, Briefcase, CarFront, Home, Loader2, Package, Search, Store, Trash2, User, Wrench } from "lucide-react";

type R = {
  products: { id: string; title: string; price: number; image: string | null; location: string | null }[];
  services: { id: string; title: string; price: number | null; price_type: string | null; image: string | null }[];
  jobs: { id: string; title: string; company_name: string | null; location: string | null; job_type: string | null }[];
  rentals: { id: string; title: string; city: string; price_per_day: number | null; image: string | null }[];
  shops: { slug: string; name: string; city: string | null; logo_url: string | null }[];
  talent: { user_id: string; title: string; name: string; location: string | null }[];
  transport?: boolean;
  homes?: { id: string; ref: string; title: string; city: string; district: string; price: number; price_period: string; photo: string | null }[];
};
type Saved = { id: string; query: string; kind: string; alert: boolean; created_at: string };

function Row({ to, img, icon, title, sub, right }: { to: string; img?: string | null; icon: React.ReactNode; title: string; sub?: string | null; right?: string | null }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted">
      {img ? <img src={img} alt="" className="h-12 w-12 rounded-md object-cover" loading="lazy" /> : <div className="flex h-12 w-12 items-center justify-center rounded-md bg-muted text-muted-foreground">{icon}</div>}
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{title}</p>{sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}</div>
      {right && <span className="whitespace-nowrap text-sm font-semibold">{right}</span>}
    </Link>
  );
}

export default function GlobalSearch() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [text, setText] = useState(q);
  const [r, setR] = useState<R | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);

  const loadSaved = () => { if (user) supabase.from("saved_searches").select("id, query, kind, alert, created_at").order("created_at", { ascending: false }).then(({ data }) => setSaved((data as Saved[] | null) ?? [])); };
  useEffect(loadSaved, [user]);  

  useEffect(() => {
    setText(q);
    if (q.trim().length < 2) { setR(null); return; }
    setBusy(true);
    Promise.all([mrpc<R>("global_search", { p_q: q, p_limit: 8 }), mrpc<{ items: NonNullable<R["homes"]> }>("re_search", { p: { q, limit: 6, transaction: null } }).catch(() => ({ items: [] }))])
      .then(([g, h]) => setR({ ...g, homes: h.items })).catch((e) => toast.error(errMsg(e))).finally(() => setBusy(false));
  }, [q]);

  const go = (e?: React.FormEvent) => { e?.preventDefault(); const t = text.trim(); setParams(t ? { q: t } : {}); };
  const save = async () => {
    try { await mrpc("save_search", { p_query: q, p_kind: "all", p_alert: true }); toast.success("Recherche enregistrée : vous serez prévenu des nouveautés"); loadSaved(); } catch (e) { toast.error(errMsg(e)); }
  };
  const toggle = async (s: Saved) => { try { await mrpc("save_search", { p_query: s.query, p_kind: s.kind, p_alert: !s.alert }); loadSaved(); } catch (e) { toast.error(errMsg(e)); } };
  const remove = async (s: Saved) => { await supabase.from("saved_searches").delete().eq("id", s.id); loadSaved(); };

  const total = r ? r.products.length + r.services.length + r.jobs.length + r.rentals.length + r.shops.length + r.talent.length + (r.homes?.length ?? 0) : 0;
  const isSaved = saved.some((s) => s.query.toLowerCase() === q.trim().toLowerCase());

  return (
    <PageShell title="Recherche" description="Produits, services, emplois, véhicules, logements, boutiques et talents en une seule recherche.">
      <form onSubmit={go} className="mb-4 flex gap-2" role="search">
        <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="Ex. pagne wax, plombier, Toyota Lomé, développeur…" aria-label="Rechercher sur MIYASHI" className="h-11" />
        <Button type="submit" className="h-11"><Search className="mr-1 h-4 w-4" /><T>Chercher</T></Button>
      </form>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          {busy && <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
          {!busy && r && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">{total} résultat(s) pour « {q} »</p>
                {user && !isSaved && <Button size="sm" variant="outline" onClick={save}><Bell className="mr-1 h-4 w-4" /><T>M'alerter des nouveautés</T></Button>}
              </div>
              {r.transport && (
                <Card className="border-primary/30"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span><CarFront className="mr-1 inline h-4 w-4" /><T>Besoin d'un zem, d'une voiture ou d'une location ?</T></span>
                  <Button size="sm" asChild><Link to="/transport"><T>Transport</T></Link></Button>
                </CardContent></Card>
              )}
              {total === 0 && !r.transport && <Card><CardContent className="p-6 text-center text-sm text-muted-foreground"><T>Rien trouvé. Essayez un mot plus court ou une autre orthographe.</T></CardContent></Card>}
              {([
                ["Produits", r.products.map((x) => <Row key={x.id} to={`/product/${x.id}`} img={x.image} icon={<Package className="h-5 w-5" />} title={x.title} sub={x.location} right={fcfa(x.price)} />)],
                ["Services", r.services.map((x) => <Row key={x.id} to={`/service/${x.id}`} img={x.image} icon={<Wrench className="h-5 w-5" />} title={x.title} right={x.price ? fcfa(x.price) : null} />)],
                ["Emplois et missions", r.jobs.map((x) => <Row key={x.id} to="/freelance?tab=jobs" icon={<Briefcase className="h-5 w-5" />} title={x.title} sub={[x.company_name, x.location].filter(Boolean).join(" · ")} />)],
                ["Véhicules à louer", r.rentals.map((x) => <Row key={x.id} to="/transport?onglet=location" img={x.image} icon={<CarFront className="h-5 w-5" />} title={x.title} sub={x.city} right={x.price_per_day ? `${fcfa(x.price_per_day)} / j` : null} />)],
                ["Immobilier", (r.homes ?? []).map((x) => <Row key={x.id} to={`/immobilier/annonce/${x.ref}`} img={x.photo} icon={<Home className="h-5 w-5" />} title={x.title} sub={`${x.district}, ${x.city}`} right={`${fcfa(x.price)}${x.price_period === "month" ? " / mois" : x.price_period === "night" ? " / nuit" : ""}`} />)],
                ["Boutiques", r.shops.map((x) => <Row key={x.slug} to={`/boutique/${x.slug}`} img={x.logo_url} icon={<Store className="h-5 w-5" />} title={x.name} sub={x.city} />)],
                ["Talents", r.talent.map((x) => <Row key={x.user_id} to={`/user/${x.user_id}`} icon={<User className="h-5 w-5" />} title={`${x.name} · ${x.title}`} sub={x.location} />)],
              ] as const).filter(([, items]) => items.length > 0).map(([label, items]) => (
                <Card key={label}><CardContent className="p-3"><p className="mb-1 px-2 text-sm font-semibold">{label}</p>{items}</CardContent></Card>
              ))}
            </>
          )}
        </div>
        {user && (
          <Card className="h-fit"><CardContent className="space-y-2 p-3">
            <p className="text-sm font-semibold"><T>Mes recherches enregistrées</T></p>
            {saved.length === 0 && <p className="text-xs text-muted-foreground"><T>Enregistrez une recherche pour être prévenu chaque jour des nouveautés.</T></p>}
            {saved.map((s) => (
              <div key={s.id} className="flex items-center gap-1 text-sm">
                <Link to={`/recherche?q=${encodeURIComponent(s.query)}`} className="min-w-0 flex-1 truncate hover:underline">{s.query}</Link>
                <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={s.alert ? "Couper l'alerte" : "Activer l'alerte"} onClick={() => toggle(s)}>{s.alert ? <Bell className="h-3.5 w-3.5 text-primary" /> : <BellOff className="h-3.5 w-3.5" />}</Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Supprimer" onClick={() => remove(s)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
          </CardContent></Card>
        )}
      </div>
    </PageShell>
  );
}
