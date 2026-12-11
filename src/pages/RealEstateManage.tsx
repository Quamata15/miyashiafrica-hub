// Owner / real estate agency space: listings and their numbers, visits to confirm, applications and offers to answer,
// contracts (escrow, rent, reports, deposit), income, and the agency (profile, agents, invite codes).
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, Building2, CalendarClock, Copy, Eye, Loader2, MessageCircle, PlusCircle, Sparkles, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { SpaceLocked } from "@/components/spaces/SpaceAccess";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { APP_STATUS, DEAL_KIND, DEAL_STATUS, DOC_TYPES, LISTING_STATUS, rrpc, VISIT_STATUS, type DealStatus, type ListingCard } from "@/lib/realestate";
import PageShell from "@/components/layout/PageShell";
import MiniBars from "@/components/transport/MiniBars";
import DealPanel from "@/components/realestate/DealPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { T, useT } from "@/lib/i18n";
import type { PageCfg } from "@/lib/pageThemes";
import { useSync } from "@/lib/sync";

const PageStudio = lazy(() => import("@/components/studio/PageStudio"));
const RE_SECTIONS = [{ key: "featured", label: "Biens vedettes" }, { key: "listings", label: "Toutes nos annonces" }, { key: "story", label: "Notre histoire" },
  { key: "services", label: "Nos services" }, { key: "team", label: "L'équipe" }];
const RE_LAYOUTS = [{ key: "grille", label: "Grille", hint: "Trois biens par ligne, photo en avant." }, { key: "liste", label: "Liste détaillée", hint: "Un bien par ligne avec ses chiffres." },
  { key: "vitrine", label: "Vitrine", hint: "Le premier bien en grand, comme une devanture." }];

type MyListing = ListingCard & { views: number; contacts: number; expires_at: string | null; review_note: string | null; boosted_until: string | null; agent_id: string | null;
  agent_name: string | null; favorites: number; visits: number; applications: number; documents: { type: string; status: string; note: string | null }[] };
type Agency = { id: string; name: string; slug: string; status: string; city: string; country: string; address: string | null; description: string | null; opening_hours: string | null;
  license_number: string | null; services: string[]; logo_url: string | null; cover_url: string | null; review_note: string | null; is_owner: boolean; my_role: string; page?: PageCfg | null;
  members: { id: string; name: string | null; role: string; joined_at: string; listings: number }[] | null; invites: { code: string; role: string; expires_at: string }[] | null };
type Space = {
  listings: MyListing[];
  visits: { id: string; at: string; mode: string; status: string; proposed_at: string | null; note: string | null; visitor_name: string | null; listing_ref: string; listing_title: string }[];
  applications: { id: string; kind: string; status: string; created_at: string; message: string | null; offer_amount: number | null; start_date: string | null; end_date: string | null;
    occupants: number | null; profession: string | null; applicant_name: string | null; applicant_verified: boolean; applicant_deals: number; listing_ref: string; listing_title: string; price: number }[];
  deals: { id: string; ref: string; kind: "lease" | "stay" | "sale"; status: DealStatus; start_date: string; end_date: string | null; monthly_rent: number; next_rent_due: string | null; late: boolean;
    escrow_held: number; deposit_held: number; tenant_name: string | null; notice_end_date: string | null; listing_ref: string; listing_title: string; move_in: string | null; move_out: string | null }[];
  income_months: { month: string; amount: number }[];
  stats: { published: number; views: number; contacts: number; late_rents: number; escrow_waiting: number };
  agency: Agency | null; verified: boolean; balance: number | null;
};
const TABS = [["annonces", "Annonces"], ["visites", "Visites"], ["candidatures", "Demandes"], ["contrats", "Contrats"], ["agence", "Agence"], ["page", "Ma vitrine"]] as const;
const SERVICES: Record<string, string> = { location: "Location", vente: "Vente", gestion_locative: "Gestion locative", syndic: "Syndic", terrains: "Terrains", construction: "Construction",
  estimation: "Estimation", courte_duree: "Courte durée", bureaux: "Bureaux et commerces" };

export default function RealEstateManage() {
  const { t: trUi } = useT();
  const [params, setParams] = useSearchParams();
  const tab = params.get("onglet") ?? "annonces";
  const [s, setS] = useState<Space | null>(null);
  const [deal, setDeal] = useState<string | null>(null);
  const sp = useSpaces();
  const load = useCallback(() => { rrpc<Space>("re_owner_space").then(setS).catch((e) => toast.error(errMsg(e))); }, []);
  useSync(() => load());
  useEffect(load, [load]);
  const go = (t: string) => setParams(new URLSearchParams({ onglet: t }), { replace: true });
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try { const r = await rrpc<Record<string, unknown>>(fn, args); toast.success(ok); load(); return r; } catch (e) { toast.error(errMsg(e)); return null; }
  };

  if (!s) return <PageShell title={trUi("Gestion immobilière")}><div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></PageShell>;
  const pendingVisits = s.visits.filter((v) => v.status === "requested").length;
  const canRe = sp.loading || sp.can("realestate");
  // Without the Immobilier space there is nothing to manage: browsing stays open, offering is not.
  if (!canRe && !s.agency && s.listings.length === 0 && s.deals.length === 0)
    return <PageShell title={trUi("Gestion immobilière")}><SpaceLocked feature="realestate" title={trUi("Pour proposer un bien ou rejoindre une agence, activez l'espace Immobilier")} /></PageShell>;

  return (
    <PageShell wide title={s.agency ? `${s.agency.name}` : "Mes biens immobiliers"} description="Annonces, visites, locataires, loyers et cautions : tout est payé et suivi dans l'app"
      actions={canRe ? <Button asChild><Link to="/immobilier/publier"><PlusCircle className="mr-1 h-4 w-4" /><T>{"Nouvelle annonce"}</T></Link></Button> : undefined}>
      {!s.verified && !s.agency && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100"><T>{"Vérifiez votre identité pour publier sans attente et afficher le badge « Propriétaire vérifié »."}</T>{" "}<Link className="underline" to="/settings?onglet=verification"><T>{"Vérifier mon identité"}</T></Link></p>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="En ligne" value={s.stats.published} />
        <Stat label="Vues" value={s.stats.views} />
        <Stat label="Messages" value={s.stats.contacts} />
        <Stat label="Visites à confirmer" value={pendingVisits} alert={pendingVisits > 0} />
        <Stat label="Loyers en retard" value={s.stats.late_rents} alert={s.stats.late_rents > 0} />
        <Stat label="En séquestre" value={fcfa(s.stats.escrow_waiting)} />
      </div>
      <Card className="mb-4"><CardContent className="p-4">
        <p className="mb-2 text-sm font-semibold"><T>{"Revenus encaissés sur 6 mois (commission déduite) · portefeuille"}</T>{" "}{fcfa(s.balance ?? 0)}</p>
        <MiniBars label="Revenus immobiliers par mois" data={s.income_months.map((m) => ({ key: m.month, short: new Date(m.month + "-01").toLocaleDateString("fr-FR", { month: "short" }), value: m.amount }))} />
      </CardContent></Card>

      <div className="mb-3 flex flex-wrap gap-1" role="tablist">{TABS.map(([k, l]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => go(k)}>{l}
        {k === "visites" && pendingVisits > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{pendingVisits}</span>}
        {k === "candidatures" && s.applications.length > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{s.applications.length}</span>}</Button>)}</div>

      {tab === "annonces" && (s.listings.length === 0 ? <Empty text="Aucune annonce. Publiez votre premier bien : c'est gratuit." /> :
        <div className="space-y-3">{s.listings.map((l) => <ListingRow key={l.id} l={l} agency={s.agency} run={run} />)}</div>)}

      {tab === "visites" && (s.visits.length === 0 ? <Empty text="Aucune visite demandée." /> :
        <div className="space-y-2">{s.visits.map((v) => <VisitRow key={v.id} v={v} run={run} />)}</div>)}

      {tab === "candidatures" && (s.applications.length === 0 ? <Empty text="Aucune demande en attente." /> :
        <div className="space-y-2">{s.applications.map((a) => (
          <Card key={a.id}><CardContent className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{a.applicant_name ?? trUi("Client")} {a.applicant_verified && <BadgeCheck className="inline h-4 w-4 text-emerald-600" />}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">{a.applicant_deals > 0 ? `${a.applicant_deals} contrat(s) mené(s) à bien sur MIYASHI` : trUi("nouveau sur MIYASHI")}</span></p>
                <p className="text-xs text-muted-foreground">{a.listing_ref} · {a.listing_title} · {APP_STATUS[a.status]} {" "}<T>{"le"}</T>{" "}{new Date(a.created_at).toLocaleDateString("fr-FR")}</p>
              </div>
              <p className="font-semibold">{a.kind === "buy" ? `Offre : ${fcfa(a.offer_amount ?? 0)} (prix ${fcfa(a.price)})` : a.kind === "stay" ? `${a.start_date} → ${a.end_date}` : `Entrée ${a.start_date ?? "dès que possible"}`}</p>
            </div>
            <p className="text-xs">{[a.profession, a.occupants ? `${a.occupants} personne(s)` : null].filter(Boolean).join(" · ")}</p>
            {a.message && <p className="rounded-lg bg-muted/60 p-2 text-xs">{a.message}</p>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => run("re_answer_application", { p_app: a.id, p_accept: true }, "Acceptée : le client paie dans l'app pour confirmer")}><T>{"Accepter"}</T></Button>
              <Button size="sm" variant="outline" onClick={() => run("re_answer_application", { p_app: a.id, p_accept: false, p_note: "Le bien n'est plus disponible pour ces conditions" }, "Demande déclinée")}><T>{"Décliner"}</T></Button>
              <Button size="sm" variant="ghost" asChild><Link to="/messages"><MessageCircle className="mr-1 h-4 w-4" /><T>{"Discuter"}</T></Link></Button>
            </div>
          </CardContent></Card>))}</div>)}

      {tab === "contrats" && (s.deals.length === 0 ? <Empty text="Aucun contrat pour le moment." /> :
        <div className="grid gap-3 md:grid-cols-2">{s.deals.map((d) => (
          <Card key={d.id} className="cursor-pointer hover:shadow-md" onClick={() => setDeal(d.id)}><CardContent className="space-y-1 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{DEAL_KIND[d.kind]} {d.ref} · {d.listing_ref}</p>
              <span className={`rounded-full px-2 py-0.5 text-xs ${d.late ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" : "bg-muted"}`}>{d.late ? trUi("Loyer en retard") : DEAL_STATUS[d.status]}</span></div>
            <p className="line-clamp-1 font-semibold">{d.listing_title}</p>
            <p className="text-xs">{d.tenant_name ?? trUi("Client")} · {d.kind === "lease" ? `${fcfa(d.monthly_rent)} / mois` : d.kind === "stay" ? `${d.start_date} → ${d.end_date}` : trUi("vente")}</p>
            <p className="text-xs text-muted-foreground">{[d.escrow_held > 0 && `${fcfa(d.escrow_held)} en séquestre`, d.deposit_held > 0 && `caution ${fcfa(d.deposit_held)}`,
              d.move_in && `entrée : ${d.move_in === "signed" ? "signée" : d.move_in === "contested" ? "contestée" : "à signer"}`, d.notice_end_date && `fin ${d.notice_end_date}`].filter(Boolean).join(" · ")}</p>
          </CardContent></Card>))}</div>)}

      {tab === "agence" && <AgencyTab agency={s.agency} listings={s.listings} run={run} reload={load} />}
      {tab === "page" && (!s.agency ? <Empty text="Créez d'abord votre agence ou vitrine (onglet Agence) : vous pourrez ensuite la personnaliser ici." />
        : !(s.agency.is_owner || s.agency.my_role === "manager") ? <Empty text="Seuls le propriétaire et les responsables de l'agence modifient la vitrine." />
        : <Suspense fallback={<Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}>
          <PageStudio kind="re" initial={s.agency.page} title={s.agency.name} subtitle={s.agency.city} logo={s.agency.logo_url} cover={s.agency.cover_url}
            layouts={RE_LAYOUTS} sections={RE_SECTIONS} publicHref={s.agency.status === "approved" ? `/immobilier/agence/${s.agency.slug}` : null}
            featured={{ label: "Biens vedettes", options: s.listings.filter((l) => l.agency?.slug === s.agency!.slug).map((l) => ({ id: l.id, label: l.title, photo: l.photo, meta: fcfa(l.price) })) }}
            onSave={async (c) => !!(await run("re_save_page", { p: c }, trUi("Vitrine enregistrée")))} />
        </Suspense>)}

      <Dialog open={!!deal} onOpenChange={(o) => !o && setDeal(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle><T>{"Contrat"}</T></DialogTitle></DialogHeader>{deal && <DealPanel dealId={deal} onChanged={load} />}</DialogContent>
      </Dialog>
    </PageShell>
  );
}

type Run = (fn: string, args: Record<string, unknown>, ok: string) => Promise<Record<string, unknown> | null>;

function ListingRow({ l, agency, run }: { l: MyListing; agency: Agency | null; run: Run }) {
  const { t: trUi } = useT();
  const st = LISTING_STATUS[l.status];
  const [weeks, setWeeks] = useState(1);
  const expiring = l.status === "published" && l.expires_at && new Date(l.expires_at) < new Date(Date.now() + 7 * 864e5);
  return (
    <Card><CardContent className="flex flex-col gap-3 p-3 text-sm sm:flex-row">
      <Link to={`/immobilier/annonce/${l.ref}`} className="shrink-0">{l.photo ? <img src={l.photo} alt="" className="h-24 w-full rounded-lg object-cover sm:w-36" /> : <div className="h-24 w-36 rounded-lg bg-muted" />}</Link>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st?.tone}`}><T>{st?.label}</T></span><span className="text-xs text-muted-foreground">{l.ref}</span>
          {l.boosted && <span className="flex items-center gap-1 text-xs text-amber-600"><Sparkles className="h-3 w-3" /><T>{"à la une jusqu'au"}</T>{" "}{new Date(l.boosted_until!).toLocaleDateString("fr-FR")}</span>}
          {l.agent_name && agency && <span className="text-xs text-muted-foreground"><T>{"Agent :"}</T>{" "}{l.agent_name}</span>}</div>
        <Link to={`/immobilier/annonce/${l.ref}`} className="line-clamp-1 font-semibold hover:underline">{l.title}</Link>
        <p className="text-xs text-muted-foreground">{fcfa(l.price)} · {l.district}, {l.city}</p>
        <p className="flex flex-wrap gap-3 text-xs"><span className="flex items-center gap-1"><Eye className="h-3 w-3" />{l.views}</span><span>{l.contacts} {" "}<T>{"messages"}</T></span><span>{l.favorites} {" "}<T>{"favoris"}</T></span><span>{l.visits} {" "}<T>{"visites"}</T></span><span>{l.applications} {" "}<T>{"demandes"}</T></span></p>
        {l.review_note && ["rejected", "pending", "paused"].includes(l.status) && <p className="text-xs text-amber-700"><T>{"Note MIYASHI :"}</T>{" "}{l.review_note}</p>}
        {l.documents.length > 0 && <p className="text-xs text-muted-foreground"><T>{"Documents :"}</T>{" "}{l.documents.map((d) => `${DOC_TYPES[d.type] ?? d.type} (${d.status === "approved" ? "vérifié" : d.status === "rejected" ? "refusé" : "en cours"})`).join(", ")}</p>}
        {expiring && <p className="flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="h-3 w-3" /><T>{"Expire le"}</T>{" "}{new Date(l.expires_at!).toLocaleDateString("fr-FR")}</p>}
      </div>
      <div className="flex flex-wrap content-start gap-1 sm:w-56 sm:justify-end">
        <Button size="sm" variant="outline" asChild><Link to={`/immobilier/publier?id=${l.id}`}><T>{"Modifier"}</T></Link></Button>
        {l.status === "published" && <Button size="sm" variant="outline" onClick={() => run("re_set_listing_status", { p_listing: l.id, p_status: "paused" }, "Annonce en pause")}><T>{"Pause"}</T></Button>}
        {["paused", "rented"].includes(l.status) && <Button size="sm" variant="outline" onClick={() => run("re_set_listing_status", { p_listing: l.id, p_status: "published" }, "Annonce remise en ligne")}><T>{"Remettre en ligne"}</T></Button>}
        {(l.status === "expired" || expiring) && <Button size="sm" onClick={() => run("re_renew_listing", { p_listing: l.id }, "Annonce renouvelée pour 90 jours")}><T>{"Renouveler"}</T></Button>}
        {l.status === "published" && l.transaction !== "sale" && <Button size="sm" variant="ghost" onClick={() => run("re_set_listing_status", { p_listing: l.id, p_status: "rented" }, "Marquée louée")}><T>{"Louée"}</T></Button>}
        {l.status === "published" && l.transaction === "sale" && <Button size="sm" variant="ghost" onClick={() => run("re_set_listing_status", { p_listing: l.id, p_status: "sold" }, "Marquée vendue")}><T>{"Vendue"}</T></Button>}
        {l.status === "published" && <div className="flex items-center gap-1">
          <select aria-label={trUi("Semaines")} className="h-8 rounded-md border bg-background px-1 text-xs" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 4, 8].map((w) => <option key={w} value={w}>{w} {trUi("sem.")}</option>)}</select>
          <Button size="sm" variant="ghost" onClick={() => run("re_boost_listing", { p_listing: l.id, p_weeks: weeks }, "Annonce mise en avant")}><Sparkles className="mr-1 h-3 w-3" /><T>{"Mettre à la une"}</T></Button></div>}
        {agency?.members && agency.members.length > 0 && l.agent_id !== undefined && (
          <select aria-label={trUi("Agent")} className="h-8 rounded-md border bg-background px-1 text-xs" value={l.agent_id ?? ""} onChange={(e) => run("re_assign_agent", { p_listing: l.id, p_agent: e.target.value }, "Annonce confiée")}>
            <option value="" disabled>{trUi("Confier à…")}</option>{agency.members.map((m) => <option key={m.id} value={m.id}>{m.name ?? trUi("Agent")}</option>)}
          </select>)}
        {!["archived"].includes(l.status) && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => run("re_set_listing_status", { p_listing: l.id, p_status: "archived" }, "Annonce archivée")}><T>{"Archiver"}</T></Button>}
      </div>
    </CardContent></Card>
  );
}

function VisitRow({ v, run }: { v: Space["visits"][number]; run: Run }) {
  const { t: trUi } = useT();
  const [prop, setProp] = useState(false), [at, setAt] = useState("");
  const past = new Date(v.at) <= new Date(Date.now() + 36e5);
  return (
    <Card><CardContent className="space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock className="h-4 w-4 text-primary" />
        <p className="flex-1"><b>{new Date(v.at).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" })}</b> · {v.mode === "video" ? trUi("vidéo") : trUi("sur place")} · {v.visitor_name ?? trUi("Visiteur")} · {v.listing_ref}
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">{VISIT_STATUS[v.status]}{v.proposed_at ? trUi(" · horaire proposé") : ""}</span></p>
      </div>
      {v.note && <p className="text-xs text-muted-foreground">« {v.note} »</p>}
      <div className="flex flex-wrap gap-2">
        {v.status === "requested" && <><Button size="sm" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "confirm" }, "Visite confirmée")}><T>{"Confirmer"}</T></Button>
          <Button size="sm" variant="outline" onClick={() => setProp((x) => !x)}><T>{"Proposer un autre horaire"}</T></Button></>}
        {["requested", "confirmed"].includes(v.status) && <Button size="sm" variant="ghost" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "decline", p_note: "Indisponible" }, "Visite refusée")}><T>{"Refuser"}</T></Button>}
        {v.status === "confirmed" && past && <><Button size="sm" variant="outline" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "done" }, "Visite effectuée")}><T>{"Visite faite"}</T></Button>
          <Button size="sm" variant="ghost" onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "no_show" }, "Visiteur absent noté")}><T>{"Absent"}</T></Button></>}
      </div>
      {prop && <div className="flex flex-wrap gap-2"><Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="w-56" />
        <Button size="sm" disabled={!at} onClick={() => run("re_answer_visit", { p_visit: v.id, p_action: "propose", p_at: new Date(at).toISOString() }, "Horaire proposé au visiteur").then(() => setProp(false))}><T>{"Envoyer"}</T></Button></div>}
    </CardContent></Card>
  );
}

function AgencyTab({ agency, listings, run, reload }: { agency: Agency | null; listings: MyListing[]; run: Run; reload: () => void }) {
  const { t: trUi } = useT();
  const sp = useSpaces();
  const { user } = useAuth();
  const [code, setCode] = useState("");
  const [f, setF] = useState({ name: agency?.name ?? "", city: agency?.city ?? "", country: agency?.country ?? "TG", address: agency?.address ?? "", description: agency?.description ?? "",
    opening_hours: agency?.opening_hours ?? "", license_number: agency?.license_number ?? "", services: agency?.services ?? [], logo_url: agency?.logo_url ?? "", cover_url: agency?.cover_url ?? "" });
  const [busy, setBusy] = useState(false);
  const img = async (k: "logo_url" | "cover_url", file?: File) => {
    if (!file || !user) return;
    try { const u = await uploadFile("product-media", user.id, file); setF((o) => ({ ...o, [k]: u })); } catch (e) { toast.error(errMsg(e)); }
  };
  const save = async () => { setBusy(true); await run("re_save_agency", { p: f }, agency ? "Agence mise à jour" : "Agence créée : l'équipe MIYASHI la vérifie"); setBusy(false); };
  const link = (c: string) => `${window.location.origin}/immobilier/gestion?onglet=agence&code=${c}`;
  const urlCode = new URLSearchParams(window.location.search).get("code");
  const member = agency && !agency.is_owner;

  return (
    <div className="space-y-4">
      {!agency && (sp.loading || sp.can("realestate")) && <Card><CardContent className="flex flex-wrap items-end gap-2 p-4 text-sm">
        <div className="flex-1"><p className="font-semibold"><Users className="mr-1 inline h-4 w-4" /><T>{"Vous êtes agent ? Rejoignez votre agence"}</T></p><p className="text-xs text-muted-foreground"><T>{"Entrez le code donné par le responsable de l'agence."}</T></p></div>
        <Input value={code || urlCode || ""} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={trUi("CODE")} className="w-32" />
        <Button onClick={() => run("re_join_agency", { p_code: code || urlCode }, "Bienvenue dans l'agence").then(reload)}><T>{"Rejoindre"}</T></Button>
      </CardContent></Card>}

      {member ? <Card><CardContent className="space-y-2 p-4 text-sm">
        <p><T>{"Vous êtes"}</T>{" "}<b>{agency.my_role === "manager" ? trUi("responsable") : trUi("agent")}</b> {" "}<T>{"chez"}</T>{" "}<b>{agency.name}</b><T>{". Vos annonces publiées au nom de l'agence apparaissent sur sa page."}</T></p>
        <div className="flex gap-2"><Button size="sm" variant="outline" asChild><Link to={`/immobilier/agence/${agency.slug}`}><T>{"Page de l'agence"}</T></Link></Button>
          <Button size="sm" variant="ghost" onClick={() => run("re_remove_member", { p_user: null }, "Vous avez quitté l'agence")}><T>{"Quitter l'agence"}</T></Button></div>
      </CardContent></Card> : !agency && !sp.loading && !sp.can("realestate") ? <SpaceLocked feature="realestate" className="mx-0 max-w-none" title={trUi("Pour créer ou rejoindre une agence, activez l'espace Immobilier")} /> : (
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" />{agency ? trUi("Profil de l'agence") : trUi("Créer mon agence immobilière")}
          {agency && <span className={`rounded-full px-2 py-0.5 text-xs ${agency.status === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{agency.status === "approved" ? trUi("Validée") : agency.status === "pending" ? trUi("En vérification") : agency.status === "rejected" ? trUi("Refusée") : trUi("Suspendue")}</span>}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            {agency?.review_note && agency.status !== "approved" && <p className="text-xs text-amber-700 sm:col-span-2"><T>{"Note MIYASHI :"}</T>{" "}{agency.review_note}</p>}
            <div><Label className="text-xs"><T>{"Nom"}</T></Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div><Label className="text-xs"><T>{"N° RCCM / agrément"}</T></Label><Input value={f.license_number} onChange={(e) => setF({ ...f, license_number: e.target.value })} /></div>
            <div><Label className="text-xs"><T>{"Ville"}</T></Label><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
            <div><Label className="text-xs"><T>{"Adresse (quartier, repère)"}</T></Label><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
            <div><Label className="text-xs"><T>{"Horaires"}</T></Label><Input value={f.opening_hours} onChange={(e) => setF({ ...f, opening_hours: e.target.value })} placeholder={trUi("Lun-Sam 8h-18h")} /></div>
            <div className="flex gap-2"><div><Label className="text-xs"><T>{"Logo"}</T></Label><Input type="file" accept="image/*" onChange={(e) => img("logo_url", e.target.files?.[0])} /></div>
              <div><Label className="text-xs"><T>{"Bannière"}</T></Label><Input type="file" accept="image/*" onChange={(e) => img("cover_url", e.target.files?.[0])} /></div></div>
            <div className="sm:col-span-2"><Label className="text-xs"><T>{"Présentation"}</T></Label><Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <div className="flex flex-wrap gap-1 sm:col-span-2">{Object.entries(SERVICES).map(([k, l]) => <button key={k} type="button" onClick={() => setF({ ...f, services: f.services.includes(k) ? f.services.filter((x) => x !== k) : [...f.services, k] })}
              className={`rounded-full border px-3 py-1 text-xs ${f.services.includes(k) ? "border-primary bg-primary/10 text-primary" : ""}`}>{l}</button>)}</div>
            <div className="flex flex-wrap gap-2 sm:col-span-2"><Button disabled={busy} onClick={save}>{agency ? trUi("Enregistrer") : trUi("Créer l'agence")}</Button>
              {agency?.status === "approved" && <Button variant="outline" asChild><Link to={`/immobilier/agence/${agency.slug}`}><T>{"Voir la page publique"}</T></Link></Button>}</div>
            <p className="text-xs text-muted-foreground sm:col-span-2"><T>{"Les numéros et liens sont masqués. Changer le nom ou le numéro d'agrément relance la vérification."}</T></p>
          </CardContent></Card>)}

      {agency?.is_owner && agency.status === "approved" && <Card><CardHeader className="pb-2"><CardTitle className="text-base"><T>{"Agents ("}</T>{agency.members?.length ?? 0})</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={async () => { const r = await run("re_agency_invite", { p_role: "agent" }, "Code d'invitation créé"); if (r?.code) { navigator.clipboard?.writeText(link(String(r.code))); toast.message("Lien copié"); } }}><UserPlus className="mr-1 h-4 w-4" /><T>{"Inviter un agent"}</T></Button>
          <Button size="sm" variant="outline" onClick={() => run("re_agency_invite", { p_role: "manager" }, "Code responsable créé")}><T>{"Inviter un responsable"}</T></Button>
        </div>
        {agency.invites?.map((i) => <p key={i.code} className="flex items-center gap-2 text-xs"><code className="rounded bg-muted px-2 py-0.5">{i.code}</code>{i.role === "manager" ? trUi("responsable") : trUi("agent")} {" "}<T>{"· expire le"}</T>{" "}{new Date(i.expires_at).toLocaleDateString("fr-FR")}
          <button aria-label={trUi("Copier le lien")} onClick={() => { navigator.clipboard?.writeText(link(i.code)); toast.success("Lien copié"); }}><Copy className="h-3 w-3" /></button></p>)}
        <ul className="divide-y rounded-xl border">{agency.members?.map((m) => <li key={m.id} className="flex flex-wrap items-center gap-2 p-2">
          <span className="flex-1">{m.name ?? trUi("Agent")} · {m.role === "manager" ? trUi("responsable") : trUi("agent")} · {m.listings} {" "}<T>{"annonce(s) · depuis"}</T>{" "}{new Date(m.joined_at).toLocaleDateString("fr-FR")}</span>
          <Button size="sm" variant="ghost" onClick={() => run("re_remove_member", { p_user: m.id }, "Agent retiré : ses annonces reviennent à l'agence")}><T>{"Retirer"}</T></Button></li>)}</ul>
        <p className="text-xs text-muted-foreground">{listings.filter((l) => l.agency).length} {" "}<T>{"annonce(s) de l'agence. Les paiements des biens de l'agence arrivent sur le portefeuille du responsable de l'agence."}</T></p>
      </CardContent></Card>}
    </div>
  );
}

const Stat = ({ label, value, alert }: { label: string; value: string | number; alert?: boolean }) => (
  <Card className={alert ? "border-red-300" : ""}><CardContent className="p-3"><p className="text-xs text-muted-foreground"><T>{label}</T></p><p className={`font-display text-lg font-bold ${alert ? "text-red-600" : ""}`}>{value}</p></CardContent></Card>
);
const Empty = ({ text }: { text: string }) => <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground"><T>{text}</T></p>;
