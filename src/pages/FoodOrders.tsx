// Customer side of MIYASHI Restauration: live orders (pick-up code, delivery code, bill to pay in the app), bookings,
// meal passes, catering quotes, stamp cards and followed restaurants.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, MapPin, Star, UtensilsCrossed } from "lucide-react";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { ACTIVE_ORDER, CATERING_STATUS, frpc, modeLabel, ORDER_STATUS, RES_STATUS, type FoodOrder, type PlaceCard } from "@/lib/food";
import PageShell from "@/components/layout/PageShell";
import PlaceCardView from "@/components/food/PlaceCardView";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type MyOrder = FoodOrder & { place: { name: string; slug: string; logo_url: string | null }; reviewed: boolean; delivery_code: string | null; track_token: string | null;
  courier: { status: string; name: string | null; due_at: string | null } | null; due_now: number };
type Space = {
  orders: MyOrder[];
  reservations: { id: string; ref: string; at: string; party: number; status: string; deposit: number; deposit_status: string; credit_left: number; answer_note: string | null; table_label: string | null; occasion: string | null; place: { name: string; slug: string } }[];
  passes: { id: string; name: string; meals_total: number; meals_left: number; meal_value: number; paid: number; expires_at: string; status: string; place: { name: string; slug: string } }[];
  catering: { id: string; ref: string; event_type: string; event_date: string; guests: number; status: string; quote_amount: number | null; quote_note: string | null; paid_amount: number; details: string; place: { name: string; slug: string } }[];
  loyalty: { stamps: number; rewards: number; every: number; value: number; name: string; slug: string }[];
  follows: PlaceCard[];
};
const TABS = [["commandes", "Commandes"], ["reservations", "Réservations"], ["carnets", "Carnets"], ["traiteur", "Traiteur"], ["fidelite", "Fidélité"]] as const;
const STEPS = ["placed", "accepted", "preparing", "ready", "completed"] as const;

export default function FoodOrders() {
  const { t: trUi } = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("onglet") ?? "commandes";
  const focus = params.get("commande");
  const [s, setS] = useState<Space | null>(null);
  const [review, setReview] = useState<MyOrder | null>(null);

  const load = useCallback(() => { frpc<Space>("food_my_space").then(setS).catch((e) => toast.error(errMsg(e))); }, []);
  useSync(() => load());
  useEffect(load, [load]);
  // live while an order is cooking or on its way
  const live = s?.orders.some((o) => ACTIVE_ORDER.includes(o.status) || o.payment_status === "due");
  useEffect(() => { if (!live) return; const t = setInterval(load, 15000); return () => clearInterval(t); }, [live, load]);

  const act = async (fn: string, args: Record<string, unknown>, ok: string, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    try { await frpc(fn, args); toast.success(ok); load(); }
    catch (e) { const m = errMsg(e); if (/solde insuffisant/i.test(m)) toast.error(m, { action: { label: trUi("Recharger"), onClick: () => navigate("/wallet") } }); else toast.error(m); }
  };
  const go = (t: string) => setParams(new URLSearchParams({ onglet: t }), { replace: true });

  if (!s) return <PageShell title={trUi("Mes repas")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const orders = focus ? [...s.orders].sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : 0)) : s.orders;

  return (
    <PageShell wide title={trUi("Mes repas")} description="Commandes, réservations, carnets de repas et devis traiteur, tout payé dans l'app"
      actions={<Button asChild><Link to="/restaurants"><UtensilsCrossed className="mr-1 h-4 w-4" /><T>{"Commander"}</T></Link></Button>}>
      <div className="mb-4 flex gap-1 overflow-x-auto" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => go(k)}
          className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}><T>{l}</T></button>)}
      </div>

      {tab === "commandes" && (orders.length === 0 ? <Empty text="Aucune commande pour l'instant." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {orders.map((o) => {
            const st = ORDER_STATUS[o.status];
            const step = STEPS.indexOf(o.status as (typeof STEPS)[number]);
            const active = ACTIVE_ORDER.includes(o.status);
            return (
              <article key={o.id} className={`rounded-2xl border bg-card p-3 text-sm ${o.id === focus ? "ring-2 ring-primary" : ""}`}>
                <header className="flex items-start justify-between gap-2">
                  <div><Link to={`/restaurant/${o.place.slug}`} className="font-semibold hover:underline">{o.place.name}</Link>
                    <p className="text-xs text-muted-foreground">{o.ref} · {trUi(modeLabel(o.mode))}{o.table_label ? ` · ${trUi("table")} ${o.table_label}` : ""} · {new Date(o.created_at).toLocaleString()}</p></div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}><T>{o.status === "delivering" ? "En route" : st.label}</T></span>
                </header>
                {active && step >= 0 && <ol className="mt-2 flex gap-1" aria-label={trUi("Avancement")}>{STEPS.slice(0, 4).map((x, i) => <li key={x} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-muted"}`} />)}</ol>}
                {o.scheduled_for && <p className="mt-1 text-xs">🕒 {trUi("Pour le")} {new Date(o.scheduled_for).toLocaleString()}</p>}
                {active && o.eta && <p className="mt-1 text-xs">{trUi("Prévu vers")} {new Date(o.eta).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
                <ul className="mt-2 space-y-0.5 text-xs">{o.items.map((l, i) => <li key={i}>{l.qty} × {l.name}{l.options.length ? ` (${l.options.map((x) => x.label).join(", ")})` : ""} · {fcfa(l.unit_price * l.qty)}</li>)}</ul>
                <p className="mt-1 text-xs text-muted-foreground">
                  {o.delivery_fee > 0 && `${trUi("Livraison")} ${fcfa(o.delivery_fee)} · `}
                  {o.reward_discount + o.deposit_discount + o.pass_value > 0 && `${trUi("Réductions")} −${fcfa(o.reward_discount + o.deposit_discount + o.pass_value)} · `}
                  <b className="text-foreground">{o.payment_status === "due" ? `${trUi("À régler")} ${fcfa(o.due_now)}` : o.payment_status === "refunded" ? `${trUi("Remboursé")} ${fcfa(o.total_paid)}` : `${trUi("Payé")} ${fcfa(o.total_paid)}`}</b></p>
                {o.cancel_reason && <p className="mt-1 text-xs text-rose-600">{o.cancel_reason}</p>}

                {o.mode === "emporter" && active && o.pickup_code && (
                  <div className="mt-2 rounded-xl border-2 border-dashed border-primary p-2 text-center">
                    <p className="text-xs text-muted-foreground"><T>{"Code de retrait à montrer au comptoir"}</T></p>
                    <p className="font-mono text-3xl font-bold tracking-[0.3em]">{o.pickup_code}</p>
                  </div>
                )}
                {o.mode === "livraison" && active && (
                  <div className="mt-2 space-y-1 rounded-xl bg-muted p-2 text-xs">
                    {o.courier?.name ? <p>🛵 {o.courier.name} {o.courier.status === "picked_up" ? trUi("arrive avec votre repas") : trUi("va chercher votre repas")}</p> : <p><T>{"Recherche d'un livreur…"}</T></p>}
                    {o.delivery_code && <p><T>{"Code à donner au livreur, seulement quand vous avez le repas en main"}</T> : <b className="font-mono text-base tracking-widest">{o.delivery_code}</b></p>}
                    {o.track_token && <Link to={`/suivi/${o.track_token}`} className="inline-flex items-center gap-1 text-primary hover:underline"><MapPin className="h-3 w-3" /><T>{"Suivre la livraison"}</T></Link>}
                    {o.delivery_address && <p className="text-muted-foreground">{o.delivery_address}</p>}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {o.payment_status === "due" && !["cancelled", "rejected"].includes(o.status) && <Button size="sm" onClick={() => act("food_customer_action", { p_order: o.id, p_action: "pay" }, trUi("Addition réglée, merci !"),
                    `${trUi("Régler l'addition de")} ${fcfa(o.due_now)} ${trUi("depuis votre portefeuille ?")}`)}>💳 {trUi("Régler l'addition")} · {fcfa(o.due_now)}</Button>}
                  {o.status === "placed" && <Button size="sm" variant="outline" onClick={() => act("food_customer_action", { p_order: o.id, p_action: "cancel" }, trUi("Commande annulée, vous êtes remboursé"), trUi("Annuler cette commande ?"))}><T>{"Annuler"}</T></Button>}
                  {o.mode === "sur_place" && o.status === "ready" && o.payment_status === "held" && <Button size="sm" variant="outline" onClick={() => act("food_customer_action", { p_order: o.id, p_action: "received" }, trUi("Merci, bon appétit !"))}><T>{"J'ai été servi"}</T></Button>}
                  {o.mode === "emporter" && o.status === "ready" && <Button size="sm" variant="outline" onClick={() => act("food_customer_action", { p_order: o.id, p_action: "received" }, trUi("Merci, bon appétit !"), trUi("Confirmez-vous avoir récupéré votre commande ? Le restaurant sera payé."))}><T>{"J'ai récupéré ma commande"}</T></Button>}
                  {o.status === "completed" && !o.reviewed && <Button size="sm" variant="outline" onClick={() => setReview(o)}><Star className="mr-1 h-4 w-4" /><T>{"Noter"}</T></Button>}
                  {o.status === "completed" && <Button size="sm" variant="ghost" asChild><Link to={`/restaurant/${o.place.slug}`}><T>{"Recommander"}</T></Link></Button>}
                </div>
              </article>
            );
          })}
        </div>
      ))}

      {tab === "reservations" && (s.reservations.length === 0 ? <Empty text="Aucune réservation." /> : (
        <div className="grid gap-3 md:grid-cols-2">{s.reservations.map((r) => (
          <article key={r.id} className="rounded-2xl border bg-card p-3 text-sm">
            <p className="flex justify-between gap-2"><Link to={`/restaurant/${r.place.slug}`} className="font-semibold hover:underline">{r.place.name}</Link><span className="rounded-full bg-muted px-2 py-0.5 text-xs"><T>{RES_STATUS[r.status] ?? r.status}</T></span></p>
            <p className="text-xs text-muted-foreground">{r.ref} · {new Date(r.at).toLocaleString()} · {r.party} {trUi("pers.")}{r.occasion ? ` · ${r.occasion}` : ""}{r.table_label ? ` · ${trUi("table")} ${r.table_label}` : ""}</p>
            {r.deposit > 0 && <p className="text-xs">{trUi("Acompte")} {fcfa(r.deposit)} · {trUi(r.deposit_status === "held" ? "gardé par MIYASHI" : r.deposit_status === "refunded" ? "remboursé" : "versé au restaurant")}{r.credit_left > 0 ? ` · ${fcfa(r.credit_left)} ${trUi("à déduire de l'addition aujourd'hui")}` : ""}</p>}
            {r.answer_note && <p className="mt-1 text-xs italic">« {r.answer_note} »</p>}
            {["requested", "confirmed"].includes(r.status) && <Button size="sm" variant="outline" className="mt-2" onClick={() => act("food_answer_reservation", { p_id: r.id, p_action: "cancel" }, trUi("Réservation annulée"),
              trUi("Annuler ? L'acompte est remboursé jusqu'à 3 h avant l'heure prévue ; après, il revient au restaurant."))}><T>{"Annuler"}</T></Button>}
          </article>))}</div>
      ))}

      {tab === "carnets" && (s.passes.length === 0 ? <Empty text="Aucun carnet. Les cantines et restaurants qui en proposent les affichent sur leur page." /> : (
        <div className="grid gap-3 md:grid-cols-2">{s.passes.map((x) => (
          <article key={x.id} className="rounded-2xl border bg-card p-3 text-sm">
            <p className="font-semibold">{x.name} · <Link to={`/restaurant/${x.place.slug}`} className="hover:underline">{x.place.name}</Link></p>
            <p className="text-xs text-muted-foreground">{x.meals_left} / {x.meals_total} {trUi("repas restants")} · {fcfa(x.meal_value)} {trUi("le repas")} · {trUi("jusqu'au")} {new Date(x.expires_at).toLocaleDateString()}</p>
            <div className="mt-2 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${(x.meals_left / x.meals_total) * 100}%` }} /></div>
            <p className="mt-1 text-xs"><T>{x.status === "active" ? "Choisissez ce carnet au moment de commander." : x.status === "refunded" ? "Expiré : repas non pris remboursés dans l'app." : "Terminé."}</T></p>
          </article>))}</div>
      ))}

      {tab === "traiteur" && (s.catering.length === 0 ? <Empty text="Aucune demande traiteur." /> : (
        <div className="grid gap-3 md:grid-cols-2">{s.catering.map((c) => (
          <article key={c.id} className="rounded-2xl border bg-card p-3 text-sm">
            <p className="flex justify-between gap-2"><span className="font-semibold">{c.event_type} · {c.guests} {trUi("invités")}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs"><T>{CATERING_STATUS[c.status] ?? c.status}</T></span></p>
            <p className="text-xs text-muted-foreground">{c.ref} · <Link to={`/restaurant/${c.place.slug}`} className="hover:underline">{c.place.name}</Link> · {new Date(c.event_date).toLocaleDateString()}</p>
            {c.quote_amount && <p className="mt-1"><b>{trUi("Devis")} : {fcfa(c.quote_amount)}</b>{c.quote_note && <span className="block whitespace-pre-line text-xs text-muted-foreground">{c.quote_note}</span>}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {c.status === "quoted" && <>
                <Button size="sm" onClick={() => act("food_catering_action", { p_id: c.id, p_action: "pay" }, trUi("Payé : l'argent est gardé jusqu'après l'événement"), `${trUi("Payer")} ${fcfa(c.quote_amount)} ${trUi("depuis votre portefeuille ?")}`)}><T>{"Accepter et payer"}</T></Button>
                <Button size="sm" variant="outline" onClick={() => act("food_catering_action", { p_id: c.id, p_action: "decline" }, trUi("Devis refusé"))}><T>{"Refuser"}</T></Button></>}
              {c.status === "sent" && <Button size="sm" variant="outline" onClick={() => act("food_catering_action", { p_id: c.id, p_action: "decline" }, trUi("Demande annulée"))}><T>{"Annuler la demande"}</T></Button>}
              {c.status === "paid" && <>
                <Button size="sm" onClick={() => act("food_catering_action", { p_id: c.id, p_action: "done" }, trUi("Merci ! Le traiteur est payé."), trUi("L'événement s'est bien passé ? Le traiteur sera payé."))}><T>{"Tout s'est bien passé"}</T></Button>
                <Button size="sm" variant="outline" onClick={() => act("food_catering_action", { p_id: c.id, p_action: "cancel" }, trUi("Annulé et remboursé"), trUi("Annuler ? Possible jusqu'à 7 jours avant l'événement, remboursement complet."))}><T>{"Annuler"}</T></Button>
                <Button size="sm" variant="ghost" onClick={() => { const why = window.prompt(trUi("Expliquez le problème (l'équipe MIYASHI arbitre)")); if (why) act("food_catering_action", { p_id: c.id, p_action: "dispute", p_note: why }, trUi("Litige ouvert")); }}><T>{"Litige"}</T></Button></>}
            </div>
          </article>))}</div>
      ))}

      {tab === "fidelite" && <div className="space-y-6">
        {s.loyalty.length === 0 ? <Empty text="Pas encore de carte de fidélité. Chaque repas terminé dans un restaurant qui en propose ajoute un tampon." /> :
          <div className="grid gap-3 md:grid-cols-2">{s.loyalty.map((l) => (
            <Link key={l.slug} to={`/restaurant/${l.slug}`} className="rounded-2xl border bg-card p-3 text-sm hover:shadow-md">
              <p className="font-semibold">{l.name}</p>
              <div className="mt-2 flex flex-wrap gap-1">{Array.from({ length: l.every }).map((_, i) => <span key={i} className={`h-6 w-6 rounded-full border-2 ${i < l.stamps ? "border-primary bg-primary" : "border-muted-foreground/30"}`} />)}</div>
              <p className="mt-1 text-xs text-muted-foreground">{l.every} {trUi("repas")} = {fcfa(l.value)} {trUi("offerts")}{l.rewards > 0 ? ` · ${l.rewards} ${trUi("récompense(s) à utiliser")}` : ""}</p>
            </Link>))}</div>}
        {s.follows.length > 0 && <section><h2 className="mb-2 font-display text-lg font-bold"><T>{"Restaurants suivis"}</T></h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{s.follows.map((p) => <PlaceCardView key={p.id} p={p} />)}</div></section>}
      </div>}

      {review && <ReviewDialog o={review} onClose={() => setReview(null)} onDone={load} />}
    </PageShell>
  );
}

const Empty = ({ text }: { text: string }) => <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground"><T>{text}</T></div>;

function ReviewDialog({ o, onClose, onDone }: { o: MyOrder; onClose: () => void; onDone: () => void }) {
  const { t: trUi } = useT();
  const [rating, setRating] = useState(5);
  const [taste, setTaste] = useState(5);
  const [speed, setSpeed] = useState(5);
  const [comment, setComment] = useState("");
  const send = async () => {
    try { await frpc("food_review", { p_order: o.id, p_rating: rating, p_comment: comment || null, p_taste: taste, p_speed: speed }); toast.success(trUi("Merci pour votre avis")); onDone(); onClose(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const Stars = ({ v, set, label }: { v: number; set: (n: number) => void; label: string }) => (
    <div className="flex items-center justify-between"><span className="text-sm">{label}</span><span className="flex" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={v === n} aria-label={`${n}/5`} onClick={() => set(n)}><Star className={`h-6 w-6 ${n <= v ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} /></button>)}</span></div>
  );
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{trUi("Noter")} {o.place.name}</DialogTitle></DialogHeader>
        <Stars v={rating} set={setRating} label={trUi("Note générale")} />
        <Stars v={taste} set={setTaste} label={trUi("Goût")} />
        <Stars v={speed} set={setSpeed} label={trUi("Rapidité")} />
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} placeholder={trUi("Votre avis (facultatif)")} aria-label={trUi("Votre avis")} />
        <Button onClick={send}><T>{"Publier"}</T></Button>
      </DialogContent>
    </Dialog>
  );
}
