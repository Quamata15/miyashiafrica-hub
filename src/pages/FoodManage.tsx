// Restaurant owner and staff space: dashboard, live orders, menu, dishes of the day and weekly plan, bookings, catering, meal passes,
// reviews and settings. What each person sees follows their role (owner, manager, cashier, kitchen, waiter).
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Camera, ChefHat, ExternalLink, Loader2, Monitor, Plus, Star, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { CATERING_STATUS, DAY_NAMES, frpc, KINDS, modeLabel, RES_STATUS, SPECIAL_KIND, STAFF_ROLES, type Special } from "@/lib/food";
import PageShell from "@/components/layout/PageShell";
import MiniBars from "@/components/transport/MiniBars";
import KitchenBoard from "@/components/food/KitchenBoard";
import MenuEditor, { type MCategory, type MItem } from "@/components/food/MenuEditor";
import FoodSettings, { type PlaceRow } from "@/components/food/FoodSettings";
import BulkPrice from "@/components/food/BulkPrice";
import type { PageCfg } from "@/lib/pageThemes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type SpecialRow = Special & { day: string; plan_id: string | null; item_id: string | null; portions: number | null; sold: number };
type Plan = { id: string; weekday: number; name: string; description: string | null; price: number; portions: number | null; active: boolean; photo_url: string | null };
type Space = {
  places: { id: string; name: string; slug: string; status: string; role: string }[] | null; role: string; today: string;
  place: (PlaceRow & { page?: PageCfg | null; is_open: boolean; prep_now: number; busy: boolean; rating: number; reviews_count: number; orders_count: number }) | null;
  categories: MCategory[]; items: MItem[]; specials: SpecialRow[]; plans: Plan[];
  passes: { id: string; name: string; description: string | null; meals: number; price: number; valid_days: number; active: boolean; sold: number; active_holders: number }[];
  staff: { user_id: string; name: string | null; role: string; joined_at: string }[] | null; invites: { code: string; role: string; expires_at: string }[] | null;
  reservations: { id: string; ref: string; at: string; party: number; status: string; deposit: number; deposit_status: string; note: string | null; occasion: string | null; table_label: string | null; name: string | null }[];
  catering: { id: string; ref: string; event_type: string; event_date: string; guests: number; budget: number | null; details: string; event_address: string | null; status: string;
    quote_amount: number | null; quote_note: string | null; paid_amount: number; name: string | null; dispute_reason: string | null }[] | null;
  reviews: { id: string; rating: number; taste: number | null; speed: number | null; comment: string | null; reply: string | null; created_at: string; name: string | null }[];
  followers: number;
};
type Stats = { revenue: number; commission: number; orders: number; cancelled: number; avg_ticket: number; avg_prep_minutes: number | null; by_mode: Record<string, number>;
  by_day: { day: string; revenue: number; orders: number }[]; by_hour: { hour: number; orders: number }[]; top: { name: string; qty: number; revenue: number }[];
  repeat_customers: number; rating: number; reviews_count: number; followers: number };

const PageStudio = lazy(() => import("@/components/studio/PageStudio"));
const FOOD_SECTIONS = [{ key: "specials", label: "Plats du jour" }, { key: "signature", label: "Plats signature" }, { key: "menu", label: "La carte" },
  { key: "passes", label: "Carnets de repas" }, { key: "story", label: "Notre histoire" }, { key: "reviews", label: "Avis des clients" }, { key: "infos", label: "Adresse et horaires" }];
const FOOD_LAYOUTS = [{ key: "liste", label: "Liste avec photos", hint: "Nom, description et petite photo." }, { key: "photos", label: "Grandes photos", hint: "Une carte par plat, la photo en avant." },
  { key: "compact", label: "Carte de bistrot", hint: "Texte seul avec les prix alignés : idéal pour une longue carte." }];

const ALL_TABS: [string, string, string[]][] = [
  ["tableau", "Tableau de bord", ["owner", "manager"]], ["page", "Ma page", ["owner", "manager"]], ["commandes", "Commandes", ["owner", "manager", "cashier", "kitchen", "waiter"]],
  ["carte", "Carte", ["owner", "manager", "kitchen", "cashier"]], ["jour", "Plats du jour", ["owner", "manager", "kitchen"]],
  ["reservations", "Réservations", ["owner", "manager", "cashier", "waiter"]], ["traiteur", "Traiteur", ["owner", "manager"]],
  ["carnets", "Carnets", ["owner", "manager"]], ["avis", "Avis", ["owner", "manager"]], ["reglages", "Réglages", ["owner", "manager"]],
];

export default function FoodManage() {
  const { t: trUi } = useT();
  const [params, setParams] = useSearchParams();
  const [placeId, setPlaceId] = useState<string | null>(params.get("place"));
  const [s, setS] = useState<Space | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => { frpc<Space>("food_manager_space", { p_place: placeId }).then(setS).catch((e) => toast.error(errMsg(e))); }, [placeId]);
  useSync(() => load());
  useEffect(load, [load]);

  if (!s) return <PageShell title={trUi("Mon restaurant")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  if (!s.place || creating) return <CreatePlace onCreated={(id) => { setCreating(false); setPlaceId(id); setParams(new URLSearchParams({ onglet: "carte" }), { replace: true }); }} />;

  const p = s.place;
  const tabs = ALL_TABS.filter(([, , roles]) => roles.includes(s.role));
  const want = params.get("onglet");
  const tab = tabs.some(([k]) => k === want) ? want! : tabs[0][0];
  const go = (t: string) => setParams(new URLSearchParams({ onglet: t, ...(placeId ? { place: placeId } : {}) }), { replace: true });
  const run = async (fn: string, args: Record<string, unknown>, ok?: string) => {
    try { await frpc(fn, args); if (ok) toast.success(ok); load(); return true; } catch (e) { toast.error(errMsg(e)); return false; }
  };
  const pendingRes = s.reservations.filter((r) => r.status === "requested").length;
  const pendingCat = (s.catering ?? []).filter((c) => c.status === "sent").length;

  return (
    <PageShell wide title={p.name} description={`${trUi(STAFF_ROLES[s.role] ?? s.role)} · ${p.status === "published" ? trUi("en ligne") : p.status === "suspended" ? trUi("suspendu") : trUi("brouillon")} · ${p.is_open ? trUi("ouvert") : trUi("fermé")}`}
      actions={<div className="flex flex-wrap gap-2">
        {(s.places?.length ?? 0) > 1 && <select aria-label={trUi("Établissement")} className="h-10 rounded-md border bg-background px-2 text-sm" value={p.id} onChange={(e) => setPlaceId(e.target.value)}>
          {s.places!.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <Button variant="outline" asChild><Link to={`/restaurants/cuisine?place=${p.id}`}><Monitor className="mr-1 h-4 w-4" /><T>{"Écran cuisine"}</T></Link></Button>
        <Button variant="outline" asChild><Link to={`/restaurant/${p.slug}`}><ExternalLink className="mr-1 h-4 w-4" /><T>{"Voir la page"}</T></Link></Button>
        {s.role === "owner" && (s.places?.filter((x) => x.role === "owner").length ?? 0) < 5 && <Button variant="ghost" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" /><T>{"Autre établissement"}</T></Button>}
      </div>}>
      <div className="mb-4 flex gap-1 overflow-x-auto" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => go(k)}
          className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
          <T>{l}</T>{k === "reservations" && pendingRes > 0 && <span className="ml-1 rounded-full bg-amber-700 px-1.5 text-xs text-white">{pendingRes}</span>}
          {k === "traiteur" && pendingCat > 0 && <span className="ml-1 rounded-full bg-amber-700 px-1.5 text-xs text-white">{pendingCat}</span>}</button>)}
      </div>

      {tab === "tableau" && <Dashboard s={s} go={go} />}
      {tab === "commandes" && <KitchenBoard placeId={p.id} />}
      {tab === "page" && <Suspense fallback={<Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}>
        <PageStudio kind="food" initial={p.page} title={p.name} subtitle={[p.district, p.city].filter(Boolean).join(", ")} logo={p.logo_url} cover={p.cover_url}
          layouts={FOOD_LAYOUTS} sections={FOOD_SECTIONS} publicHref={`/restaurant/${p.slug}`}
          featured={{ label: "Plats signature", options: s.items.map((i) => ({ id: i.id, label: i.name, photo: i.photo_url, meta: fcfa(i.price) })) }}
          onSave={(c) => run("food_save_page", { p_place: p.id, p: c }, trUi("Page enregistrée : vos clients la voient déjà"))} />
      </Suspense>}
      {tab === "carte" && ["owner", "manager"].includes(s.role) && s.items.length > 0 && <div className="mb-3"><BulkPrice placeId={p.id} categories={s.categories} items={s.items} reload={load} /></div>}
      {tab === "carte" && <MenuEditor placeId={p.id} categories={s.categories} items={s.items} canEdit={["owner", "manager"].includes(s.role)} reload={load} />}
      {tab === "jour" && <SpecialsTab s={s} reload={load} />}

      {tab === "reservations" && (s.reservations.length === 0 ? <Empty text="Aucune réservation à venir." /> : (
        <div className="grid gap-3 md:grid-cols-2">{s.reservations.map((r) => (
          <article key={r.id} className={`rounded-2xl border bg-card p-3 text-sm ${r.status === "requested" ? "border-amber-400" : ""}`}>
            <p className="flex justify-between"><b>{new Date(r.at).toLocaleString([], { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {r.party} {trUi("pers.")}</b>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs"><T>{RES_STATUS[r.status] ?? r.status}</T></span></p>
            <p className="text-xs text-muted-foreground">{r.name ?? "—"} · {r.ref}{r.occasion ? ` · ${r.occasion}` : ""}{r.deposit > 0 ? ` · ${trUi("acompte")} ${fcfa(r.deposit)} (${trUi(r.deposit_status === "held" ? "gardé" : r.deposit_status)})` : ""}{r.table_label ? ` · ${trUi("table")} ${r.table_label}` : ""}</p>
            {r.note && <p className="mt-1 text-xs italic">« {r.note} »</p>}
            <div className="mt-2 flex flex-wrap gap-1">
              {r.status === "requested" && <Button size="sm" onClick={() => { const t = window.prompt(trUi("Table prévue (facultatif)")) ?? ""; run("food_answer_reservation", { p_id: r.id, p_action: "confirm", p_table: t || null }, trUi("Réservation confirmée")); }}><T>{"Confirmer"}</T></Button>}
              {["requested", "confirmed"].includes(r.status) && <>
                <Button size="sm" variant="outline" onClick={() => run("food_answer_reservation", { p_id: r.id, p_action: "seated", p_table: r.table_label }, trUi("Client installé"))}><T>{"Client arrivé"}</T></Button>
                <Button size="sm" variant="ghost" onClick={() => { const n = window.prompt(trUi("Motif (complet, fermé…)")); if (n !== null) run("food_answer_reservation", { p_id: r.id, p_action: "decline", p_note: n }, trUi("Refusée, acompte remboursé")); }}><T>{"Refuser"}</T></Button>
                {new Date(r.at).getTime() < Date.now() - 30 * 60000 && <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => window.confirm(trUi("Le client n'est pas venu ? L'acompte vous revient.")) && run("food_answer_reservation", { p_id: r.id, p_action: "no_show" }, trUi("Absence notée"))}><T>{"Absent"}</T></Button>}</>}
            </div>
          </article>))}</div>
      ))}

      {tab === "traiteur" && ((s.catering ?? []).length === 0 ? <Empty text="Aucune demande traiteur. Activez le service traiteur dans les réglages pour en recevoir." /> : (
        <div className="grid gap-3 md:grid-cols-2">{s.catering!.map((c) => (
          <article key={c.id} className="rounded-2xl border bg-card p-3 text-sm">
            <p className="flex justify-between gap-2"><b>{c.event_type} · {c.guests} {trUi("invités")} · {new Date(c.event_date).toLocaleDateString()}</b><span className="rounded-full bg-muted px-2 py-0.5 text-xs"><T>{CATERING_STATUS[c.status] ?? c.status}</T></span></p>
            <p className="text-xs text-muted-foreground">{c.name ?? "—"} · {c.ref}{c.budget ? ` · ${trUi("budget")} ${fcfa(c.budget)}` : ""}{c.event_address ? ` · ${c.event_address}` : ""}</p>
            <p className="mt-1 whitespace-pre-line text-xs">{c.details}</p>
            {c.quote_amount && <p className="mt-1 text-xs"><b>{trUi("Votre devis")} : {fcfa(c.quote_amount)}</b></p>}
            {c.dispute_reason && <p className="mt-1 text-xs text-rose-600">{trUi("Litige")} : {c.dispute_reason}</p>}
            {["sent", "quoted"].includes(c.status) && <QuoteForm onSend={(amount, note) => run("food_catering_action", { p_id: c.id, p_action: "quote", p_amount: amount, p_note: note }, trUi("Devis envoyé au client"))}
              onDecline={() => run("food_catering_action", { p_id: c.id, p_action: "decline", p_note: window.prompt(trUi("Motif")) ?? null }, trUi("Demande refusée"))} />}
            {c.status === "paid" && <Button size="sm" variant="ghost" className="mt-2 text-rose-600" onClick={() => window.confirm(trUi("Annuler ? Le client est remboursé en entier.")) && run("food_catering_action", { p_id: c.id, p_action: "cancel" }, trUi("Annulé, client remboursé"))}><T>{"Annuler la prestation"}</T></Button>}
          </article>))}</div>
      ))}

      {tab === "carnets" && <PassesTab placeId={p.id} passes={s.passes} run={run} />}

      {tab === "avis" && (s.reviews.length === 0 ? <Empty text="Pas encore d'avis." /> : (
        <div className="space-y-2">{s.reviews.map((r) => (
          <article key={r.id} className="rounded-2xl border bg-card p-3 text-sm">
            <p className="flex items-center gap-2"><span className="flex">{Array.from({ length: 5 }).map((_, j) => <Star key={j} className={`h-3.5 w-3.5 ${j < r.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />)}</span><b>{r.name ?? "—"}</b>
              <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}{r.taste ? ` · ${trUi("goût")} ${r.taste}/5` : ""}{r.speed ? ` · ${trUi("rapidité")} ${r.speed}/5` : ""}</span></p>
            {r.comment && <p className="mt-1">{r.comment}</p>}
            {r.reply ? <p className="mt-1 rounded-lg bg-muted p-2 text-xs"><b><T>{"Votre réponse"}</T></b> : {r.reply}</p> :
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => { const t = window.prompt(trUi("Votre réponse publique")); if (t) run("food_reply_review", { p_review: r.id, p_reply: t }, trUi("Réponse publiée")); }}><T>{"Répondre"}</T></Button>}
          </article>))}</div>
      ))}

      {tab === "reglages" && <FoodSettings key={p.id} place={p} role={s.role} staff={s.staff} invites={s.invites} reload={load} />}
    </PageShell>
  );
}

const Empty = ({ text }: { text: string }) => <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground"><T>{text}</T></div>;

function Dashboard({ s, go }: { s: Space; go: (t: string) => void }) {
  const { t: trUi } = useT();
  const [days, setDays] = useState(30);
  const [st, setSt] = useState<Stats | null>(null);
  useEffect(() => { frpc<Stats>("food_stats", { p_place: s.place!.id, p_days: days }).then(setSt).catch((e) => toast.error(errMsg(e))); }, [s.place, days]);
  const p = s.place!;
  const todo = [
    p.status !== "published" && { t: "Publiez votre restaurant (réglages)", k: "reglages" },
    s.items.length < 3 && { t: "Ajoutez au moins 3 plats avec leur prix", k: "carte" },
    Object.keys(p.opening_hours ?? {}).length === 0 && { t: "Indiquez vos horaires", k: "reglages" },
    !p.cover_url && { t: "Ajoutez une belle photo de couverture", k: "reglages" },
    s.specials.filter((x) => x.day === s.today).length === 0 && { t: "Publiez le plat du jour : vos abonnés sont prévenus", k: "jour" },
    p.hygiene_status === "none" && s.role === "owner" && { t: "Envoyez votre certificat d'hygiène pour le badge vérifié", k: "reglages" },
  ].filter(Boolean) as { t: string; k: string }[];
  return (
    <div className="space-y-4">
      {todo.length > 0 && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
        <p className="mb-1 font-semibold"><T>{"À faire"}</T></p>
        <ul className="space-y-1">{todo.map((x) => <li key={x.t}><button className="text-left hover:underline" onClick={() => go(x.k)}>→ <T>{x.t}</T></button></li>)}</ul>
      </div>}
      <div className="flex gap-1">{[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} className={`rounded-full border px-3 py-1 text-xs ${days === d ? "border-primary bg-primary/10 text-primary" : ""}`}>{d} {trUi("jours")}</button>)}</div>
      {!st ? <Loader2 className="h-5 w-5 animate-spin" /> : <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Ventes encaissées" value={fcfa(st.revenue)} hint={`${trUi("commission")} ${fcfa(st.commission)}`} />
          <Kpi label="Commandes" value={String(st.orders)} hint={`${st.cancelled} ${trUi("annulée(s)")} · ${trUi("panier moyen")} ${fcfa(st.avg_ticket)}`} />
          <Kpi label="Préparation moyenne" value={st.avg_prep_minutes != null ? `${st.avg_prep_minutes} min` : "—"} hint={Object.entries(st.by_mode).map(([m, n]) => `${trUi(modeLabel(m))} ${n}`).join(" · ")} />
          <Kpi label="Clients fidèles" value={String(st.repeat_customers)} hint={`★ ${st.rating} (${st.reviews_count}) · ${st.followers} ${trUi("abonnés")}`} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border bg-card p-3"><h3 className="mb-2 text-sm font-semibold"><T>{"Ventes par jour"}</T></h3>
            <MiniBars label={trUi("Ventes par jour")} data={st.by_day.map((d) => ({ key: d.day, short: d.day.slice(8), value: Number(d.revenue) }))} /></section>
          <section className="rounded-2xl border bg-card p-3"><h3 className="mb-2 text-sm font-semibold"><T>{"Heures de pointe"}</T></h3>
            <HourBars data={st.by_hour} /></section>
        </div>
        <section className="rounded-2xl border bg-card p-3 text-sm"><h3 className="mb-2 font-semibold"><T>{"Plats les plus vendus"}</T></h3>
          {st.top.length === 0 ? <p className="text-xs text-muted-foreground">—</p> : <ol className="space-y-1">{st.top.map((t, i) => <li key={t.name} className="flex justify-between"><span>{i + 1}. {t.name}</span><span className="text-muted-foreground">{t.qty} · {fcfa(t.revenue)}</span></li>)}</ol>}</section>
      </>}
    </div>
  );
}

function HourBars({ data }: { data: { hour: number; orders: number }[] }) {
  const hours = Array.from({ length: 18 }, (_, i) => i + 6);
  const max = Math.max(1, ...data.map((d) => d.orders));
  return (
    <figure>
      <div className="flex h-28 items-end gap-0.5">{hours.map((h) => { const n = data.find((d) => d.hour === h % 24)?.orders ?? 0;
        return <div key={h} className="flex-1 rounded-t bg-amber-500/80" style={{ height: `${n ? Math.max(4, (n / max) * 100) : 0}%` }} title={`${h % 24}h : ${n}`} />; })}</div>
      <div className="mt-1 flex gap-0.5 text-[10px] text-muted-foreground">{hours.map((h) => <span key={h} className="flex-1 text-center">{h % 3 === 0 ? `${h % 24}h` : ""}</span>)}</div>
      <figcaption className="sr-only">{data.map((d) => `${d.hour}h ${d.orders}`).join(", ")}</figcaption>
    </figure>
  );
}

const Kpi = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="rounded-2xl border bg-card p-3"><p className="text-xs text-muted-foreground"><T>{label}</T></p><p className="font-display text-2xl font-bold">{value}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
);

function QuoteForm({ onSend, onDecline }: { onSend: (amount: number, note: string) => void; onDecline: () => void }) {
  const { t: trUi } = useT();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-muted p-2">
      <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={trUi("Montant du devis (FCFA)")} aria-label={trUi("Montant du devis")} />
      <Textarea rows={3} value={note} maxLength={1500} onChange={(e) => setNote(e.target.value)} placeholder={trUi("Menu proposé, service, vaisselle, ce qui est compris")} aria-label={trUi("Détail du devis")} />
      <div className="flex gap-2"><Button size="sm" disabled={!Number(amount)} onClick={() => onSend(Number(amount), note)}><T>{"Envoyer le devis"}</T></Button><Button size="sm" variant="ghost" onClick={onDecline}><T>{"Refuser"}</T></Button></div>
    </div>
  );
}

function SpecialsTab({ s, reload }: { s: Space; reload: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const p = s.place!;
  const empty = { name: "", price: "", old_price: "", portions: "", kind: "plat_du_jour", day: s.today, item_id: "", description: "", photo_url: "", available_from: "", available_to: "" };
  const [f, setF] = useState(empty);
  const [plan, setPlan] = useState({ weekday: "1", name: "", price: "", portions: "" });
  const [busy, setBusy] = useState(false);
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { try { await frpc(fn, args); toast.success(ok); reload(); return true; } catch (e) { toast.error(errMsg(e)); return false; } };
  const photo = async (file: File | undefined) => {
    if (!file || !user) return;
    setBusy(true); try { setF({ ...f, photo_url: await uploadFile("product-media", user.id, file) }); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const fromItem = (id: string) => { const i = s.items.find((x) => x.id === id); setF({ ...f, item_id: id, name: i?.name ?? f.name, price: f.price || String(i?.price ?? ""), photo_url: f.photo_url || i?.photo_url || "" }); };
  const days = [...new Set(s.specials.map((x) => x.day))].sort();

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <section className="space-y-2 rounded-2xl border bg-card p-3 text-sm">
        <h3 className="font-semibold"><T>{"Publier une offre du jour"}</T></h3>
        <div className="flex gap-1">{(Object.keys(SPECIAL_KIND) as Special["kind"][]).map((k) => <button key={k} onClick={() => setF({ ...f, kind: k })}
          className={`rounded-full px-2 py-0.5 text-xs ${f.kind === k ? SPECIAL_KIND[k].tone : "border"}`}><T>{SPECIAL_KIND[k].label}</T></button>)}</div>
        <p className="text-xs text-muted-foreground"><T>{f.kind === "anti_gaspi" ? "Anti-gaspi : vos invendus de fin de journée à prix réduit, à emporter avant fermeture." : f.kind === "promo" ? "Promo : un plat de la carte à prix réduit aujourd'hui." : "Le plat du jour : vos abonnés reçoivent une notification."}</T></p>
        {s.items.length > 0 && <select className="h-9 w-full rounded-md border bg-background px-2 text-xs" value={f.item_id} onChange={(e) => fromItem(e.target.value)} aria-label={trUi("Plat de la carte")}>
          <option value="">{trUi("Nouveau plat (ou choisir un plat de la carte)")}</option>{s.items.map((i) => <option key={i.id} value={i.id}>{i.name} · {fcfa(i.price)}</option>)}</select>}
        <Input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={trUi("Riz sauce arachide au poulet")} aria-label={trUi("Nom")} />
        <Textarea rows={2} value={f.description} maxLength={400} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={trUi("Description (facultatif)")} aria-label={trUi("Description")} />
        <div className="grid grid-cols-3 gap-2">
          <div><Label className="text-xs" htmlFor="sp-price"><T>{"Prix"}</T></Label><Input id="sp-price" type="number" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="sp-old"><T>{"Ancien prix"}</T></Label><Input id="sp-old" type="number" value={f.old_price} onChange={(e) => setF({ ...f, old_price: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="sp-port"><T>{"Portions"}</T></Label><Input id="sp-port" type="number" value={f.portions} onChange={(e) => setF({ ...f, portions: e.target.value })} placeholder="∞" /></div>
          <div><Label className="text-xs" htmlFor="sp-day"><T>{"Jour"}</T></Label><Input id="sp-day" type="date" value={f.day} min={s.today} onChange={(e) => setF({ ...f, day: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="sp-from"><T>{"De"}</T></Label><Input id="sp-from" type="time" value={f.available_from} onChange={(e) => setF({ ...f, available_from: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="sp-to"><T>{"À"}</T></Label><Input id="sp-to" type="time" value={f.available_to} onChange={(e) => setF({ ...f, available_to: e.target.value })} /></div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs">{f.photo_url ? <img src={f.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <Camera className="h-4 w-4" />}
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <T>{"Photo du plat"}</T>}<input type="file" accept="image/*" className="sr-only" onChange={(e) => photo(e.target.files?.[0])} /></label>
        <Button className="w-full" disabled={!f.name || !Number(f.price)} onClick={async () => {
          if (await run("food_save_special", { p: { place_id: p.id, ...f, photo_url: f.photo_url || null } }, trUi("Offre publiée"))) setF({ ...empty, day: f.day });
        }}><T>{"Publier"}</T></Button>
      </section>

      <div className="space-y-4">
        {days.length === 0 && <Empty text="Aucune offre. Publiez le plat du jour à gauche ou programmez la semaine ci-dessous." />}
        {days.map((d) => (
          <section key={d}><h3 className="mb-1 text-sm font-semibold">{d === s.today ? trUi("Aujourd'hui") : new Date(d).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</h3>
            <div className="grid gap-2 sm:grid-cols-2">{s.specials.filter((x) => x.day === d).map((x) => (
              <div key={x.id} className="flex items-center gap-2 rounded-xl border bg-card p-2 text-sm">
                {x.photo_url && <img src={x.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1"><p className="font-medium"><span className={`mr-1 rounded-full px-1.5 py-0.5 text-[10px] ${SPECIAL_KIND[x.kind].tone}`}><T>{SPECIAL_KIND[x.kind].label}</T></span>{x.name}</p>
                  <p className="text-xs text-muted-foreground">{fcfa(x.price)}{x.old_price ? ` (${trUi("au lieu de")} ${fcfa(x.old_price)})` : ""} · {x.sold} {trUi("vendu(s)")}{x.portions ? ` / ${x.portions}` : ""}{x.plan_id ? ` · ${trUi("programme")}` : ""}</p></div>
                {d >= s.today && <Button size="icon" variant="ghost" aria-label={trUi(x.sold > 0 ? "Arrêter" : "Supprimer")} onClick={() => run("food_delete_special", { p_id: x.id }, trUi(x.sold > 0 ? "Offre arrêtée" : "Offre supprimée"))}><Trash2 className="h-4 w-4" /></Button>}
              </div>))}</div>
          </section>
        ))}

        <section className="rounded-2xl border bg-card p-3 text-sm">
          <h3 className="font-semibold"><T>{"Programme de la semaine"}</T></h3>
          <p className="mb-2 text-xs text-muted-foreground"><T>{"Lundi foutou, mercredi riz gras, vendredi poisson… Chaque matin, les plats du jour sont publiés tout seuls et vos abonnés prévenus."}</T></p>
          <div className="space-y-1">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const l = s.plans.filter((x) => x.weekday === d); return l.length ? (
            <p key={d} className="flex flex-wrap items-center gap-1 text-xs"><b className="w-20">{trUi(DAY_NAMES[d])}</b>{l.map((x) => <span key={x.id} className={`flex items-center gap-1 rounded-full border px-2 py-0.5 ${x.active ? "" : "opacity-50"}`}>
              {x.name} · {fcfa(x.price)}{x.portions ? ` · ${x.portions} ${trUi("portions")}` : ""}
              <button aria-label={trUi("Retirer")} onClick={() => run("food_save_plan", { p: { place_id: p.id, id: x.id, delete: true } }, trUi("Retiré du programme"))}><Trash2 className="h-3 w-3" /></button></span>)}</p>) : null; })}</div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <select className="h-9 rounded-md border bg-background px-2 text-xs" value={plan.weekday} onChange={(e) => setPlan({ ...plan, weekday: e.target.value })} aria-label={trUi("Jour")}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{trUi(DAY_NAMES[d])}</option>)}</select>
            <Input className="h-9 w-48" value={plan.name} maxLength={80} onChange={(e) => setPlan({ ...plan, name: e.target.value })} placeholder={trUi("Foutou sauce graine")} aria-label={trUi("Plat")} />
            <Input className="h-9 w-24" type="number" value={plan.price} onChange={(e) => setPlan({ ...plan, price: e.target.value })} placeholder={trUi("Prix")} aria-label={trUi("Prix")} />
            <Input className="h-9 w-24" type="number" value={plan.portions} onChange={(e) => setPlan({ ...plan, portions: e.target.value })} placeholder={trUi("Portions")} aria-label={trUi("Portions")} />
            <Button size="sm" disabled={!plan.name || !Number(plan.price)} onClick={async () => { if (await run("food_save_plan", { p: { place_id: p.id, ...plan } }, trUi("Ajouté au programme"))) setPlan({ ...plan, name: "", price: "", portions: "" }); }}><Plus className="mr-1 h-4 w-4" /><T>{"Ajouter"}</T></Button>
          </div>
        </section>
      </div>
    </div>
  );
}

function PassesTab({ placeId, passes, run }: { placeId: string; passes: Space["passes"]; run: (fn: string, a: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const { t: trUi } = useT();
  const [f, setF] = useState({ name: "", meals: "10", price: "", valid_days: "30", description: "" });
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <section className="space-y-2 rounded-2xl border bg-card p-3 text-sm">
        <h3 className="font-semibold"><T>{"Nouveau carnet de repas"}</T></h3>
        <p className="text-xs text-muted-foreground"><T>{"Pour les cantines et les habitués (bureaux, étudiants) : X repas payés d'avance, un peu moins cher. L'argent est gardé par MIYASHI et vous est versé repas après repas ; les repas non pris à la fin sont remboursés au client."}</T></p>
        <Input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={trUi("Carnet 10 déjeuners")} aria-label={trUi("Nom")} />
        <div className="grid grid-cols-3 gap-2">
          <div><Label className="text-xs" htmlFor="ps-m"><T>{"Repas"}</T></Label><Input id="ps-m" type="number" min={2} max={90} value={f.meals} onChange={(e) => setF({ ...f, meals: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="ps-p"><T>{"Prix total"}</T></Label><Input id="ps-p" type="number" min={1} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor="ps-d"><T>{"Valable (jours)"}</T></Label><Input id="ps-d" type="number" min={5} max={120} value={f.valid_days} onChange={(e) => setF({ ...f, valid_days: e.target.value })} /></div>
        </div>
        {Number(f.price) > 0 && Number(f.meals) > 0 && <p className="text-xs">{trUi("Soit")} {fcfa(Math.round(Number(f.price) / Number(f.meals)))} {trUi("le repas")}</p>}
        <Textarea rows={2} value={f.description} maxLength={300} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={trUi("Valable sur le plat du jour + boisson")} aria-label={trUi("Description")} />
        <Button className="w-full" disabled={!f.name || !Number(f.price)} onClick={async () => { if (await run("food_save_pass", { p: { place_id: placeId, ...f } }, trUi("Carnet en vente"))) setF({ ...f, name: "", price: "", description: "" }); }}><T>{"Mettre en vente"}</T></Button>
      </section>
      <div className="space-y-2">{passes.length === 0 ? <Empty text="Aucun carnet." /> : passes.map((x) => (
        <div key={x.id} className={`flex items-center justify-between gap-2 rounded-2xl border bg-card p-3 text-sm ${x.active ? "" : "opacity-60"}`}>
          <div><p className="font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.meals} {trUi("repas")} · {fcfa(x.price)} · {x.valid_days} {trUi("jours")} · {x.sold} {trUi("vendu(s)")}, {x.active_holders} {trUi("en cours")}</p></div>
          <Button size="sm" variant="outline" onClick={() => run("food_save_pass", { p: { place_id: placeId, id: x.id, name: x.name, description: x.description ?? "", active: !x.active } }, trUi(x.active ? "Vente arrêtée" : "De nouveau en vente"))}><T>{x.active ? "Arrêter la vente" : "Remettre en vente"}</T></Button>
        </div>))}</div>
    </div>
  );
}

function CreatePlace({ onCreated }: { onCreated: (id: string) => void }) {
  const { t: trUi } = useT();
  const sp = useSpaces();
  const [f, setF] = useState({ name: "", kind: "maquis", city: "", address: "", country: "TG" });
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const create = async () => {
    setBusy(true);
    try { const r = await frpc<{ id: string }>("food_save_place", { p: { ...f, lat: "" } }); toast.success(trUi("Restaurant créé : ajoutez maintenant votre carte")); onCreated(r.id); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const join = async () => {
    try { const r = await frpc<{ place_id: string; name: string }>("food_join", { p_code: code }); toast.success(`${trUi("Bienvenue dans l'équipe de")} ${r.name}`); onCreated(r.place_id); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <PageShell title={trUi("Ouvrir mon restaurant")} description="Restaurant, maquis, fast-food, cantine, pâtisserie ou traiteur : votre carte en ligne en 5 minutes, les commandes payées dans l'app">
      <div className="grid gap-4 md:grid-cols-[1fr_300px]">
        {!sp.loading && !sp.can("cook") ? <SpaceLocked feature="cook" className="mx-0 max-w-none" title={trUi("Pour ouvrir un restaurant, activez l'espace Restaurateur")} /> :
        <section className="space-y-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-2 font-semibold"><ChefHat className="h-5 w-5 text-primary" /><T>{"Votre établissement"}</T></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label htmlFor="np-name"><T>{"Nom"}</T></Label><Input id="np-name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={trUi("Chez Tantie Ama")} /></div>
            <div><Label htmlFor="np-kind"><T>{"Type"}</T></Label>
              <select id="np-kind" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.emoji} {trUi(k.label)}</option>)}</select></div>
            <div><Label htmlFor="np-country"><T>{"Pays"}</T></Label>
              <select id="np-country" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>
                {[["TG", "Togo"], ["BJ", "Bénin"], ["CI", "Côte d'Ivoire"], ["SN", "Sénégal"], ["BF", "Burkina Faso"], ["ML", "Mali"], ["NE", "Niger"], ["GH", "Ghana"], ["NG", "Nigeria"], ["CM", "Cameroun"]].map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
            <div><Label htmlFor="np-city"><T>{"Ville"}</T></Label><Input id="np-city" value={f.city} maxLength={80} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Lomé" /></div>
            <div><Label htmlFor="np-addr"><T>{"Adresse ou quartier"}</T></Label><Input id="np-addr" value={f.address} maxLength={300} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder={trUi("Bè Kpota, près du marché")} /></div>
          </div>
          <Button disabled={busy || f.name.trim().length < 2 || f.city.trim().length < 2 || f.address.trim().length < 3} onClick={create}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Créer et ajouter ma carte"}</T></Button>
          <p className="text-xs text-muted-foreground"><T>{"Gratuit. Commission seulement sur les commandes payées : 5 % (livraison, à emporter), 2 % à table. Paiements toujours dans l'app : pas de monnaie à rendre, pas d'impayés."}</T></p>
        </section>}
        <section className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
          <p className="font-semibold"><T>{"Vous travaillez dans un restaurant ?"}</T></p>
          <p className="text-xs text-muted-foreground"><T>{"Entrez le code d'invitation donné par le propriétaire."}</T></p>
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="AB12CD34" aria-label={trUi("Code d'invitation")} />
          <Button variant="outline" className="w-full" disabled={code.length < 6} onClick={join}><T>{"Rejoindre l'équipe"}</T></Button>
        </section>
      </div>
    </PageShell>
  );
}
