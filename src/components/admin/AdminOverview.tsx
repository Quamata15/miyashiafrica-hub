// Admin home: exact KPIs with trend, 14-day activity, what needs action, platform state, latest activity.
import { useEffect, useState } from "react";
import { useAdminOverview } from "@/components/admin/useAdminOverview";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { aiAssist } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Bike, Bot, CheckCircle2, FileText, Flag, Headphones, Package, RefreshCw,
  ShieldAlert, ShoppingBag, Sparkles, Store, Truck, UserPlus, Users, Wallet, Wrench, Building2,
} from "lucide-react";

type AiStatus = { claude: boolean; keyed: string[]; free_pool: boolean; available: boolean; personal_data: boolean };

const ORDER_STATUS: Record<string, string> = { pending: "En attente", confirmed: "Confirmée", processing: "En préparation", shipped: "Expédiée", delivered: "Livrée", completed: "Terminée", cancelled: "Annulée" };
const pct = (now: number, prev: number) => (prev ? Math.round(((now - prev) / prev) * 100) : now ? 100 : 0);
const short = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")} M` : n >= 10_000 ? `${Math.round(n / 1000)} k` : n.toLocaleString("fr-FR");
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `il y a ${Math.max(1, m)} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`;
};
const tip = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 };

function Kpi({ label, value, icon: Icon, delta, hint, tone }: { label: string; value: string; icon: typeof Users; delta?: number; hint?: string; tone: string }) {
  return (
    <Card className="relative overflow-hidden">
      <div className={`pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full opacity-20 blur-xl ${tone}`} aria-hidden />
      <CardContent className="relative space-y-2 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <span className={`grid h-8 w-8 place-items-center rounded-xl text-white ${tone}`}><Icon className="h-4 w-4" /></span>
        </div>
        <p className="font-display text-2xl font-bold tracking-tight">{value}</p>
        <div className="flex items-center gap-2 text-xs">
          {delta !== undefined && (
            <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${delta >= 0 ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-red-500/10 text-red-600 dark:text-red-400"}`}>
              {delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(delta)} %
            </span>
          )}
          {hint && <span className="text-muted-foreground">{hint}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function AdminOverview({ go, adminName }: { go: (section: string) => void; adminName?: string | null }) {
  const { o, error, reload } = useAdminOverview();
  const [ai, setAi] = useState<AiStatus | null>(null);
  useEffect(() => { aiAssist<AiStatus>("status", {}).then(setAi).catch(() => setAi(null)); }, []);

  if (error) return <Card><CardContent className="p-6 text-sm text-destructive">Vue d'ensemble indisponible : {error}</CardContent></Card>;
  if (!o) return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );

  const queue = [
    { key: "disputes", label: "Litiges ouverts", n: o.queue.disputes, icon: AlertTriangle, section: "disputes", urgent: true },
    { key: "kyc", label: "Pièces d'identité à vérifier", n: o.queue.kyc, icon: FileText, section: "kyc", urgent: true },
    { key: "deliveries_waiting", label: "Courses sans livreur depuis 30 min", n: o.queue.deliveries_waiting, icon: Truck, section: "courses", urgent: true },
    { key: "tickets", label: "Tickets support", n: o.queue.tickets, icon: Headphones, section: "tickets" },
    { key: "reports", label: "Signalements", n: o.queue.reports, icon: Flag, section: "reports" },
    { key: "moderation", label: "Contenus à modérer", n: o.queue.moderation, icon: ShieldAlert, section: "moderation" },
    { key: "partners", label: "Candidatures points relais", n: o.queue.partners, icon: Building2, section: "delivery" },
  ];
  const todo = queue.reduce((s, q) => s + q.n, 0);
  const days = o.daily.map((d) => ({ ...d, label: new Date(d.day).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) }));
  const hour = new Date().getHours();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          <h2 className="font-display text-2xl font-bold">{hour < 18 ? "Bonjour" : "Bonsoir"}{adminName ? `, ${adminName.split(" ")[0]}` : ""} 👋</h2>
          <p className="text-sm text-muted-foreground">{todo ? `${todo} élément${todo > 1 ? "s" : ""} attend${todo > 1 ? "ent" : ""} une action.` : "Rien d'urgent : tout est à jour."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={reload}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Actualiser</Button>
          <Button size="sm" variant="outline" onClick={() => go("content")}>Bannière d'annonce</Button>
          <Button size="sm" onClick={() => go("payments")}><Wallet className="mr-1.5 h-3.5 w-3.5" />Paiements</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Volume des ventes · 30 j" value={fcfa(o.gmv_30d)} icon={Wallet} delta={pct(o.gmv_30d, o.gmv_prev_30d)} hint="vs 30 j précédents" tone="bg-gradient-to-br from-primary to-amber-600" />
        <Kpi label="Commandes · 30 j" value={o.orders_30d.toLocaleString("fr-FR")} icon={ShoppingBag} delta={pct(o.orders_30d, o.orders_prev_30d)} hint="hors annulées" tone="bg-gradient-to-br from-orange-500 to-red-600" />
        <Kpi label="Nouveaux inscrits · 7 j" value={o.users_7d.toLocaleString("fr-FR")} icon={UserPlus} delta={pct(o.users_7d, o.users_prev_7d)} hint="vs semaine précédente" tone="bg-gradient-to-br from-emerald-500 to-teal-600" />
        <Kpi label="Utilisateurs" value={o.users.toLocaleString("fr-FR")} icon={Users} hint={`${o.shops} boutiques`} tone="bg-gradient-to-br from-sky-500 to-indigo-600" />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
        {[
          [Package, "Produits actifs", o.products, "users"], [Wrench, "Services actifs", o.services, "users"], [Store, "Boutiques", o.shops, "users"],
          [Bike, "Livreurs dispo", `${o.drivers_available}/${o.drivers}`, "courses"], [Truck, "Courses en cours", o.deliveries_active, "courses"],
          [Package, "Colis aujourd'hui", o.parcels_today, "courses"], [Sparkles, "Requêtes IA · 24 h", o.ai_24h, "ai"], [Bot, "Assistants actifs", o.assistants_on, "ai"],
        ].map(([Icon, label, value, section]) => {
          const I = Icon as typeof Users;
          return (
            <button key={label as string} type="button" onClick={() => go(section as string)} className="flex items-center gap-2.5 rounded-2xl border bg-card p-3 text-left transition hover:border-primary/40 hover:shadow-card">
              <I className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0"><span className="block font-display text-lg font-bold leading-tight">{typeof value === "number" ? short(value) : value as string}</span><span className="block truncate text-[11px] text-muted-foreground">{label as string}</span></span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base">Ventes des 14 derniers jours</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => go("stats")}>Statistiques →</Button>
          </CardHeader>
          <CardContent className="h-80 pl-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={days} margin={{ left: 8, right: 12 }}>
                <defs>
                  <linearGradient id="gmv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.4} /><stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickLine={false} axisLine={false} />
                <YAxis yAxisId="g" tickFormatter={short} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={48} tickLine={false} axisLine={false} />
                <YAxis yAxisId="o" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={28} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} formatter={(v: number, n) => (n === "Ventes" ? fcfa(v) : v)} />
                <Area yAxisId="g" type="monotone" dataKey="gmv" name="Ventes" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#gmv)" />
                <Area yAxisId="o" type="monotone" dataKey="orders" name="Commandes" stroke="hsl(152 70% 39%)" strokeWidth={2} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">À traiter {todo > 0 && <Badge variant="destructive">{todo}</Badge>}</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            {queue.map((q) => (
              <button key={q.key} type="button" onClick={() => go(q.section)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition hover:bg-muted">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${q.n === 0 ? "bg-emerald-500/10 text-emerald-600" : q.urgent ? "bg-red-500/10 text-red-600" : "bg-amber-500/10 text-amber-600"}`}>
                  {q.n === 0 ? <CheckCircle2 className="h-4 w-4" /> : <q.icon className="h-4 w-4" />}
                </span>
                <span className="flex-1">{q.label}</span>
                <span className={`font-display font-bold ${q.n === 0 ? "text-muted-foreground" : ""}`}>{q.n}</span>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Inscriptions et colis · 14 j</CardTitle></CardHeader>
          <CardContent className="h-52 pl-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" tickLine={false} axisLine={false} interval={1} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={28} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
                <Bar dataKey="signups" name="Inscriptions" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="parcels" name="Colis" fill="hsl(210 60% 50%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">État de la plateforme</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {[
              ["Séquestre (argent bloqué jusqu'à réception)", o.settings.escrow, "payments"],
              ["Mode conforme (paiements régulés)", o.settings.compliance, "payments"],
            ].map(([label, on, section]) => (
              <button key={label as string} type="button" onClick={() => go(section as string)} className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left hover:border-primary/40">
                <span>{label as string}</span><Badge variant={on ? "default" : "outline"}>{on ? "Activé" : "Désactivé"}</Badge>
              </button>
            ))}
            <button type="button" onClick={() => go("ai")} className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left hover:border-primary/40">
              <span>Intelligence artificielle</span>
              {!ai ? <Badge variant="outline">…</Badge>
                : ai.claude ? <Badge className="bg-emerald-600">Claude</Badge>
                  : ai.keyed.length ? <Badge className="bg-emerald-600">Clé {ai.keyed[0]}</Badge>
                    : ai.available ? <Badge variant="secondary" className="bg-amber-500/15 text-amber-700 dark:text-amber-300">Modèles gratuits</Badge>
                      : <Badge variant="destructive">Désactivée</Badge>}
            </button>
            {ai && !ai.claude && !ai.keyed.length && <p className="rounded-xl bg-amber-500/10 p-2.5 text-xs">Sans clé, les assistants dépendent de modèles gratuits publics, souvent saturés. Voir la section IA pour ajouter une clé.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-base">Derniers inscrits</CardTitle><Button size="sm" variant="ghost" onClick={() => go("users")}>Tout voir →</Button></CardHeader>
          <CardContent className="space-y-1">
            {o.recent_users.map((u) => (
              <Link key={u.user_id} to={`/user/${u.user_id}`} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-muted">
                {u.avatar_url ? <img loading="lazy" decoding="async" src={u.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                  : <span className="grid h-8 w-8 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{(u.full_name ?? "?").slice(0, 1).toUpperCase()}</span>}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{u.full_name ?? "Sans nom"}</span>
                <span className="text-xs text-muted-foreground">{ago(u.created_at)}</span>
              </Link>
            ))}
            {!o.recent_users.length && <p className="text-sm text-muted-foreground">Aucun inscrit.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-base">Dernières commandes</CardTitle><Button size="sm" variant="ghost" onClick={() => go("orders")}>Toutes les commandes →</Button></CardHeader>
        <CardContent className="divide-y">
          {o.recent_orders.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="font-mono text-xs text-muted-foreground">#{r.id.slice(0, 8)}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{r.title ?? "Article"}</span>
              <Badge variant="outline">{ORDER_STATUS[r.status] ?? r.status}</Badge>
              <span className="w-24 text-right font-semibold">{fcfa(Number(r.total_price))}</span>
              <span className="w-24 text-right text-xs text-muted-foreground">{ago(r.created_at)}</span>
            </div>
          ))}
          {!o.recent_orders.length && <p className="py-2 text-sm text-muted-foreground">Aucune commande pour l'instant.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
