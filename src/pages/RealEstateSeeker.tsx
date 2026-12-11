// Tenant / buyer / traveller space: contracts to pay or sign, rent due, visits, applications, favourites and alerts.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Bell, CalendarClock, FileSignature, Heart, Home, Loader2, Trash2, Wallet } from "lucide-react";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { APP_STATUS, DEAL_KIND, DEAL_STATUS, rrpc, VISIT_STATUS, type DealStatus, type ListingCard } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import ListingCardView from "@/components/realestate/ListingCardView";
import DealPanel from "@/components/realestate/DealPanel";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";
import { useSync } from "@/lib/sync";

type Space = {
  favorites: ListingCard[]; alerts: { id: string; name: string; criteria: Record<string, unknown>; active: boolean }[];
  visits: { id: string; at: string; mode: string; status: string; proposed_at: string | null; host_note: string | null; listing: ListingCard & { landmark: string | null } }[];
  applications: { id: string; kind: string; status: string; created_at: string; offer_amount: number | null; start_date: string | null; end_date: string | null; host_note: string | null; listing: ListingCard }[];
  deals: { id: string; ref: string; kind: "lease" | "stay" | "sale"; status: DealStatus; start_date: string; end_date: string | null; monthly_rent: number; next_rent_due: string | null;
    deposit_held: number; escrow_held: number; to_pay: number | null; to_sign: boolean; deposit_proposal: { withheld: number; reason: string } | null; listing: ListingCard }[];
  rent_paid_year: number; balance: number | null;
};
const TABS = [["contrats", "Contrats"], ["visites", "Visites"], ["candidatures", "Demandes"], ["favoris", "Favoris"], ["alertes", "Alertes"]] as const;

export default function RealEstateSeeker() {
  const { t: trUi } = useT();
  const [params, setParams] = useSearchParams();
  const tab = params.get("onglet") ?? "contrats";
  const [s, setS] = useState<Space | null>(null);
  const [deal, setDeal] = useState<string | null>(params.get("contrat"));
  const load = useCallback(() => { rrpc<Space>("re_seeker_space").then(setS).catch((e) => toast.error(errMsg(e))); }, []);
  useSync(() => load());
  useEffect(load, [load]);
  const go = (t: string) => { const p = new URLSearchParams(params); p.set("onglet", t); p.delete("contrat"); setParams(p, { replace: true }); };
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { try { await rrpc(fn, args); toast.success(ok); load(); } catch (e) { toast.error(errMsg(e)); } };

  if (!s) return <PageShell title={trUi("Mon espace immobilier")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const todo = s.deals.filter((d) => d.to_pay || d.to_sign || d.deposit_proposal || (d.kind === "lease" && ["active", "ending"].includes(d.status) && d.next_rent_due && new Date(d.next_rent_due) <= new Date(Date.now() + 5 * 864e5)));
  const proposals = s.visits.filter((v) => v.status === "requested" && v.proposed_at);

  return (
    <PageShell wide title={trUi("Mon espace immobilier")} description="Logement, location, achat : tout se suit et se paie dans l'app"
      actions={<Button asChild><Link to="/immobilier"><Home className="mr-1 h-4 w-4" /><T>{"Chercher un bien"}</T></Link></Button>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Portefeuille" value={fcfa(s.balance ?? 0)} link="/wallet" />
        <Stat label="Loyers payés cette année" value={fcfa(s.rent_paid_year)} />
        <Stat label="Contrats" value={String(s.deals.filter((d) => !["completed", "cancelled"].includes(d.status)).length)} />
        <Stat label="Visites à venir" value={String(s.visits.filter((v) => ["requested", "confirmed"].includes(v.status) && new Date(v.at) > new Date()).length)} />
      </div>
      {(todo.length > 0 || proposals.length > 0) && (
        <Card className="mb-4 border-primary/40"><CardContent className="space-y-2 p-4 text-sm">
          <p className="font-semibold"><T>{"À faire"}</T></p>
          {todo.map((d) => <button key={d.id} onClick={() => setDeal(d.id)} className="flex w-full items-center gap-2 rounded-lg bg-muted/60 p-2 text-left hover:bg-muted">
            {d.to_pay ? <Wallet className="h-4 w-4 text-primary" /> : <FileSignature className="h-4 w-4 text-primary" />}
            <span className="flex-1">{d.to_pay ? `Payer ${fcfa(d.to_pay)} pour ${d.listing.title}` : d.to_sign ? `Signer l'état des lieux · ${d.listing.title}` : d.deposit_proposal ? `Répondre pour la caution · ${d.listing.title}` : `Loyer à payer le ${new Date(d.next_rent_due!).toLocaleDateString("fr-FR")} · ${fcfa(d.monthly_rent)}`}</span>
          </button>)}
          {proposals.map((v) => <div key={v.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 p-2">
            <CalendarClock className="h-4 w-4 text-primary" /><span className="flex-1"><T>{"Autre horaire proposé pour"}</T>{" "}{v.listing.title} : {new Date(v.proposed_at!).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
            <Button size="sm" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "accept_proposal" }, "Visite confirmée")}><T>{"Accepter"}</T></Button>
            <Button size="sm" variant="ghost" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "cancel" }, "Visite annulée")}><T>{"Refuser"}</T></Button>
          </div>)}
        </CardContent></Card>
      )}

      <div className="mb-3 flex flex-wrap gap-1" role="tablist">{TABS.map(([k, l]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => go(k)}>{l}</Button>)}</div>

      {tab === "contrats" && (s.deals.length === 0 ? <Empty text="Aucun contrat. Quand un propriétaire accepte votre demande, le contrat apparaît ici pour être payé dans l'app." /> :
        <div className="grid gap-3 md:grid-cols-2">{s.deals.map((d) => (
          <Card key={d.id} className="cursor-pointer hover:shadow-md" onClick={() => setDeal(d.id)}><CardContent className="flex gap-3 p-3 text-sm">
            {d.listing.photo && <img src={d.listing.photo} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{DEAL_KIND[d.kind]} {d.ref}</p>
              <p className="line-clamp-1 font-semibold">{d.listing.title}</p>
              <p className="text-xs">{DEAL_STATUS[d.status]}{d.kind === "lease" && d.next_rent_due && ["active", "ending"].includes(d.status) ? ` · prochain loyer ${new Date(d.next_rent_due).toLocaleDateString("fr-FR")}` : ""}</p>
              {d.deposit_held > 0 && <p className="text-xs text-muted-foreground"><T>{"Caution bloquée :"}</T>{" "}{fcfa(d.deposit_held)}</p>}
            </div>
          </CardContent></Card>))}</div>)}

      {tab === "visites" && (s.visits.length === 0 ? <Empty text="Aucune visite. Demandez une visite depuis une annonce : c'est gratuit." /> :
        <div className="space-y-2">{s.visits.map((v) => (
          <Card key={v.id}><CardContent className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <div className="min-w-0 flex-1">
              <Link to={`/immobilier/annonce/${v.listing.ref}`} className="font-semibold hover:underline">{v.listing.title}</Link>
              <p className="text-xs text-muted-foreground">{new Date(v.at).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" })} · {v.mode === "video" ? trUi("en vidéo") : trUi("sur place")} · {VISIT_STATUS[v.status]}</p>
              {v.status === "confirmed" && v.listing.landmark && <p className="text-xs"><T>{"Rendez-vous :"}</T>{" "}{v.listing.district}, {v.listing.landmark}</p>}
              {v.host_note && <p className="text-xs text-muted-foreground"><T>{"Propriétaire :"}</T>{" "}{v.host_note}</p>}
            </div>
            {v.status === "confirmed" && <Button size="sm" variant="outline" asChild><Link to="/transport"><T>{"Y aller"}</T></Link></Button>}
            {["requested", "confirmed"].includes(v.status) && new Date(v.at) > new Date() && <Button size="sm" variant="ghost" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "cancel" }, "Visite annulée")}><T>{"Annuler"}</T></Button>}
          </CardContent></Card>))}</div>)}

      {tab === "candidatures" && (s.applications.length === 0 ? <Empty text="Aucune demande envoyée." /> :
        <div className="space-y-2">{s.applications.map((a) => (
          <Card key={a.id}><CardContent className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <div className="min-w-0 flex-1">
              <Link to={`/immobilier/annonce/${a.listing.ref}`} className="font-semibold hover:underline">{a.listing.title}</Link>
              <p className="text-xs text-muted-foreground">{a.kind === "buy" ? `Offre ${fcfa(a.offer_amount ?? 0)}` : a.kind === "stay" ? `Séjour ${a.start_date} → ${a.end_date}` : trUi("Candidature locataire")} · {APP_STATUS[a.status]} · {new Date(a.created_at).toLocaleDateString("fr-FR")}</p>
              {a.host_note && <p className="text-xs"><T>{"Réponse :"}</T>{" "}{a.host_note}</p>}
            </div>
            {a.status === "submitted" && <Button size="sm" variant="ghost" onClick={() => run("re_withdraw_application", { p_app: a.id }, "Demande retirée")}><T>{"Retirer"}</T></Button>}
          </CardContent></Card>))}</div>)}

      {tab === "favoris" && (s.favorites.length === 0 ? <Empty text="Aucun favori. Touchez le cœur sur une annonce pour la garder ici." /> :
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{s.favorites.map((l) => <ListingCardView key={l.id} l={l} showStatus
          extra={<Button size="sm" variant="ghost" onClick={() => run("re_toggle_favorite", { p_listing: l.id }, "Retiré des favoris")}><Heart className="mr-1 h-4 w-4 fill-red-500 text-red-500" /><T>{"Retirer"}</T></Button>} />)}</div>)}

      {tab === "alertes" && (s.alerts.length === 0 ? <Empty text="Aucune alerte. Sur la page de recherche, touchez « Créer une alerte » pour être prévenu chaque jour." /> :
        <div className="space-y-2">{s.alerts.map((a) => {
          const q = new URLSearchParams(Object.entries(a.criteria).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : typeof v === "boolean" ? (v ? "1" : "") : String(v)]));
          return <Card key={a.id}><CardContent className="flex items-center gap-3 p-3 text-sm">
            <Bell className="h-4 w-4 text-primary" /><Link to={`/immobilier?${q}`} className="flex-1 font-medium hover:underline">{a.name}</Link>
            <Button size="icon" variant="ghost" aria-label={trUi("Supprimer l'alerte")} onClick={() => run("re_delete_alert", { p_id: a.id }, "Alerte supprimée")}><Trash2 className="h-4 w-4" /></Button>
          </CardContent></Card>;
        })}</div>)}

      <Dialog open={!!deal} onOpenChange={(o) => { if (!o) { setDeal(null); const p = new URLSearchParams(params); p.delete("contrat"); setParams(p, { replace: true }); } }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle><T>{"Contrat"}</T></DialogTitle></DialogHeader>{deal && <DealPanel dealId={deal} onChanged={load} />}</DialogContent>
      </Dialog>
    </PageShell>
  );
}

const Stat = ({ label, value, link }: { label: string; value: string; link?: string }) => (
  <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground"><T>{label}</T></p><p className="font-display text-lg font-bold">{link ? <Link to={link} className="hover:underline">{value}</Link> : value}</p></CardContent></Card>
);
const Empty = ({ text }: { text: string }) => <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground"><T>{text}</T></p>;
