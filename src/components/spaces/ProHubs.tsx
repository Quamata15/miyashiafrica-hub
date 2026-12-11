// Overviews of the driver, restaurateur and real estate spaces: the numbers that matter today,
// a "pouls" of things to do now (computed from the data, most urgent first), shortcuts, and the spaces
// that combine well with this one.
import { Link } from "react-router-dom";
import { Activity, ArrowRight, Banknote, Building2, CalendarCheck, CalendarClock, CarFront, ChefHat, ClipboardList, Eye, Flame, Home, KeyRound,
  MessageSquare, Navigation, Palette, Plus, Sparkles, Star, Users, UtensilsCrossed, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSpaces, ROLE_LABEL, type ProRole } from "@/hooks/useSpaces";
import { SYNERGIES } from "./compat";
import { GuideProgressCard } from "./SpaceGuide";
import { Empty, Section, Stat, StatGrid, fcfa, useRpc } from "./kit";
import MiniBars from "@/components/transport/MiniBars";

type Pulse = { tone: "danger" | "warning" | "ok" | "info"; text: string; href?: string; cta?: string };
const TONE = { danger: "border-destructive/40 bg-destructive/[0.06]", warning: "border-amber-500/40 bg-amber-500/[0.06]", ok: "border-emerald-500/40 bg-emerald-500/[0.06]", info: "border-primary/30 bg-primary/[0.05]" };
const DOT = { danger: "bg-destructive", warning: "bg-amber-500", ok: "bg-emerald-500", info: "bg-primary" };

/** Things to do now, most urgent first. Nothing urgent: one reassuring line. */
function PulseCard({ items, calm }: { items: Pulse[]; calm: string }) {
  const order = { danger: 0, warning: 1, info: 2, ok: 3 };
  const list = [...items].sort((a, b) => order[a.tone] - order[b.tone]).slice(0, 5);
  return (
    <Section title={<span className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" />Le pouls du jour</span>} description="Calculé à partir de votre activité, du plus urgent au plus utile.">
      {list.length === 0 ? <p className="text-sm text-muted-foreground">{calm}</p> : (
        <ul className="space-y-2">
          {list.map((p, i) => (
            <li key={i} className={cn("flex items-center gap-3 rounded-xl border p-3", TONE[p.tone])}>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", DOT[p.tone])} aria-hidden />
              <p className="flex-1 text-sm">{p.text}</p>
              {p.href && <Button size="sm" variant="ghost" asChild><Link to={p.href}>{p.cta ?? "Voir"}<ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Shortcuts({ items }: { items: { label: string; href: string; icon: React.ElementType; primary?: boolean }[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((s) => (
        <Link key={s.href + s.label} to={s.href}
          className={cn("group flex flex-col items-start gap-2 rounded-2xl border p-3 text-sm font-medium transition-colors",
            s.primary ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "border-foreground/[0.07] bg-card/80 hover:border-primary/40")}>
          <s.icon className={cn("h-5 w-5", s.primary ? "" : "text-primary")} />
          <span className="leading-tight">{s.label}</span>
        </Link>
      ))}
    </div>
  );
}

/** Spaces that pay off with this one, among those the user can still add. */
function DuoCard({ role }: { role: ProRole }) {
  const sp = useSpaces();
  if (sp.loading) return null;
  const ideas = SYNERGIES.filter((s) => s.a === role || s.b === role).map((s) => ({ other: (s.a === role ? s.b : s.a) as ProRole, pitch: s.pitch }));
  const held = ideas.filter((i) => sp.roles.includes(i.other));
  const open = ideas.filter((i) => !sp.roles.includes(i.other) && sp.option(i.other)?.available !== false);
  if (held.length === 0 && open.length === 0) return null;
  const full = sp.used >= sp.limit;
  return (
    <Section title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-amber-500" />Duos gagnants</span>}
      description={`Jusqu'à ${sp.limit} espaces sur un même compte. Vous en utilisez ${sp.used}.`}
      action={!full && open.length > 0 ? <Button size="sm" variant="outline" asChild><Link to="/dashboard?gerer=1"><Plus className="mr-1 h-4 w-4" />Ajouter un espace</Link></Button> : undefined}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {[...held.map((i) => ({ ...i, on: true })), ...open.map((i) => ({ ...i, on: false }))].slice(0, 4).map((i) => (
          <li key={i.other} className={cn("rounded-xl border p-3 text-sm", i.on ? "border-emerald-500/40 bg-emerald-500/[0.05]" : "border-foreground/[0.07]")}>
            <p className="font-semibold">{ROLE_LABEL[i.other]} {i.on && <span className="ml-1 text-xs font-normal text-emerald-600 dark:text-emerald-400">déjà actif</span>}</p>
            <p className="text-muted-foreground">{i.pitch}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------- Conducteur ----------
type DriverSpace = {
  earnings: { today: number; week: number; month: number }; by_day: { day: string; amount: number }[];
  stats: { trips_total: number; trips_month: number; cancelled_by_me: number; rating: number | null; ratings: number; km_month: number };
  online: boolean; open_requests: number; active_trip: string | null; balance: number | null;
  vehicles: { id: string; name: string; status: string; is_available: boolean; docs: { ok?: boolean; missing?: string[] } | null; from_agency: boolean }[];
  hot_areas: { area: string; requests: number }[]; agency: { name: string; share_pct: number } | null;
};

export function ConducteurHub({ onTab }: { onTab: (tab: string) => void }) {
  const { data: s, loading } = useRpc<DriverSpace>("mobility_driver_space");
  const pulse: Pulse[] = [];
  if (s) {
    if (s.active_trip) pulse.push({ tone: "danger", text: "Une course est en cours : terminez-la pour être payé.", href: "/transport/chauffeur", cta: "Ouvrir" });
    if (s.vehicles.length === 0) pulse.push({ tone: "warning", text: "Aucun véhicule enregistré : ajoutez-en un pour recevoir des courses.", href: "/transport/conduire", cta: "Ajouter" });
    const pending = s.vehicles.filter((v) => v.status === "pending").length;
    if (pending) pulse.push({ tone: "info", text: `${pending} véhicule${pending > 1 ? "s" : ""} en cours de validation par l'équipe.` });
    if ((s.balance ?? 0) < 500) pulse.push({ tone: "warning", text: "Moins de 500 F sur le portefeuille : la commission des courses ne pourra pas être prélevée.", href: "/wallet", cta: "Recharger" });
    if (!s.online && s.vehicles.some((v) => v.status === "approved")) pulse.push({ tone: "info", text: s.open_requests ? `${s.open_requests} demande${s.open_requests > 1 ? "s" : ""} ouverte${s.open_requests > 1 ? "s" : ""} : passez en ligne pour les voir.` : "Vous êtes hors ligne.", href: "/transport/chauffeur", cta: "Passer en ligne" });
    if (s.hot_areas[0]) pulse.push({ tone: "ok", text: `Zone la plus demandée ces dernières 24 h : ${s.hot_areas[0].area} (${s.hot_areas[0].requests} demandes).` });
    if (s.stats.cancelled_by_me >= 3) pulse.push({ tone: "warning", text: `${s.stats.cancelled_by_me} courses annulées par vous en 30 jours : votre visibilité baisse.` });
  }
  const week = s?.by_day.slice(-7) ?? [];
  return (
    <div className="space-y-4">
      <GuideProgressCard space="conducteur" onTab={onTab} />
      <Shortcuts items={[
        { label: s?.online ? "Je suis en ligne" : "Passer en ligne", href: "/transport/chauffeur", icon: Navigation, primary: true },
        { label: "Mes véhicules", href: "/transport/conduire", icon: CarFront },
        { label: "Agence de location", href: "/transport/entreprise", icon: Building2 },
        { label: "Portefeuille", href: "/wallet", icon: Wallet },
        { label: "Messages", href: "/messages", icon: MessageSquare },
        { label: "Transport", href: "/transport", icon: KeyRound },
      ]} />
      <StatGrid loading={loading}>
        <Stat label="Gains aujourd'hui" value={fcfa(s?.earnings.today ?? 0)} icon={Banknote} />
        <Stat label="Cette semaine" value={fcfa(s?.earnings.week ?? 0)} hint={`Ce mois : ${fcfa(s?.earnings.month ?? 0)}`} icon={Wallet} tone="accent" />
        <Stat label="Courses ce mois" value={s?.stats.trips_month ?? 0} hint={`${s?.stats.km_month ?? 0} km parcourus`} icon={Navigation} tone="warning" />
        <Stat label="Note" value={s?.stats.rating ? `${s.stats.rating}/5` : "—"} hint={`${s?.stats.ratings ?? 0} avis`} icon={Star} tone="warning" />
      </StatGrid>
      <PulseCard items={pulse} calm="Tout est en ordre. Bonne route !" />
      {week.some((d) => d.amount > 0) && (
        <Section title="Gains des 7 derniers jours">
          <MiniBars label="Gains par jour" data={week.map((d) => ({ key: d.day, short: new Date(d.day).toLocaleDateString("fr-FR", { weekday: "short" }), value: d.amount }))} />
        </Section>
      )}
      {s?.agency && <p className="text-sm text-muted-foreground">Vous conduisez pour <strong>{s.agency.name}</strong> et gardez {s.agency.share_pct} % de chaque course.</p>}
      <DuoCard role="chauffeur" />
    </div>
  );
}

// ---------- Restaurateur ----------
type FoodSpace = {
  role: string; places: { id: string; name: string; slug: string; status: string }[] | null;
  place: { id: string; name: string; slug: string; status: string; is_open: boolean; busy: boolean; rating: number; reviews_count: number; logo_url: string | null; cover_url: string | null; page: Record<string, unknown> | null; paused?: boolean } | null;
  items: { id: string; photo_url: string | null; available: boolean }[]; specials: unknown[];
  reservations: { status: string; at: string }[]; reviews: { reply: string | null }[]; followers: number;
};
type FoodStats = { revenue: number; orders: number; avg_ticket: number; avg_prep_minutes: number | null; by_hour: { hour: number; orders: number }[]; top: { name: string; qty: number }[]; repeat_customers: number };

export function RestaurateurHub({ onTab }: { onTab: (tab: string) => void }) {
  const { data: s, loading } = useRpc<FoodSpace>("food_manager_space", { p_place: null });
  const p = s?.place ?? null;
  const { data: st } = useRpc<FoodStats>("food_stats", { p_place: p?.id ?? null, p_days: 7 }, !!p);
  if (!loading && !p) {
    return (
      <div className="space-y-4">
        <GuideProgressCard space="restaurateur" onTab={onTab} />
        <Empty icon={UtensilsCrossed} title="Créez votre restaurant" text="Maquis, restaurant, fast-food, traiteur ou cuisine de quartier : votre page, votre carte et vos prix en quelques minutes."
          action={<Button asChild><Link to="/restaurants/gestion"><Plus className="mr-1 h-4 w-4" />Créer mon restaurant</Link></Button>} />
        <DuoCard role="restaurateur" />
      </div>
    );
  }
  const q = p ? `&place=${p.id}` : "";
  const pulse: Pulse[] = [];
  if (s && p) {
    const todayRes = s.reservations.filter((r) => r.status === "requested").length;
    if (todayRes) pulse.push({ tone: "danger", text: `${todayRes} réservation${todayRes > 1 ? "s" : ""} à confirmer.`, href: `/restaurants/gestion?onglet=reservations${q}`, cta: "Répondre" });
    if (p.status !== "published") pulse.push({ tone: "warning", text: "Votre page n'est pas encore en ligne.", href: `/restaurants/gestion?onglet=reglages${q}`, cta: "Publier" });
    if (!p.page || !("theme" in p.page)) pulse.push({ tone: "info", text: "Donnez du caractère à votre page : thème wax, kente ou bogolan, slogan et plats signature.", href: `/restaurants/gestion?onglet=page${q}`, cta: "Personnaliser" });
    const noPhoto = s.items.filter((i) => !i.photo_url).length;
    if (s.items.length < 5) pulse.push({ tone: "warning", text: `Seulement ${s.items.length} plat${s.items.length > 1 ? "s" : ""} sur la carte : visez au moins 5.`, href: `/restaurants/gestion?onglet=carte${q}`, cta: "Ajouter" });
    else if (noPhoto) pulse.push({ tone: "info", text: `${noPhoto} plat${noPhoto > 1 ? "s" : ""} sans photo : un plat en photo se commande beaucoup plus.`, href: `/restaurants/gestion?onglet=carte${q}`, cta: "Ajouter" });
    const unanswered = s.reviews.filter((r) => !r.reply).length;
    if (unanswered) pulse.push({ tone: "info", text: `${unanswered} avis sans réponse.`, href: `/restaurants/gestion?onglet=avis${q}`, cta: "Répondre" });
    if (s.specials.length === 0) pulse.push({ tone: "info", text: "Pas de plat du jour : vos abonnés sont prévenus chaque matin quand vous en publiez un.", href: `/restaurants/gestion?onglet=jour${q}`, cta: "Publier" });
    const peak = st?.by_hour?.reduce((a, b) => (b.orders > a.orders ? b : a), { hour: -1, orders: 0 });
    if (peak && peak.hour >= 0 && peak.orders > 0) pulse.push({ tone: "ok", text: `Heure de pointe de la semaine : ${peak.hour} h. Préparez la mise en place une heure avant.` });
    if (st?.top?.[0]) pulse.push({ tone: "ok", text: `Plat star de la semaine : ${st.top[0].name} (${st.top[0].qty} vendus). Mettez-le en signature sur votre page.` });
  }
  return (
    <div className="space-y-4">
      <GuideProgressCard space="restaurateur" onTab={onTab} />
      {p && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", p.is_open ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{p.is_open ? "Ouvert maintenant" : "Fermé"}</span>
          {p.busy && <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-600">Forte affluence</span>}
          <strong>{p.name}</strong>
          {p.status === "published" && <Link to={`/restaurant/${p.slug}`} className="text-primary underline-offset-4 hover:underline">Voir ma page publique</Link>}
        </div>
      )}
      <Shortcuts items={[
        { label: "Commandes en direct", href: `/restaurants/gestion?onglet=commandes${q}`, icon: ClipboardList, primary: true },
        { label: "Ma page", href: `/restaurants/gestion?onglet=page${q}`, icon: Palette },
        { label: "Carte et prix", href: `/restaurants/gestion?onglet=carte${q}`, icon: UtensilsCrossed },
        { label: "Écran cuisine", href: "/restaurants/cuisine", icon: ChefHat },
        { label: "Réservations", href: `/restaurants/gestion?onglet=reservations${q}`, icon: CalendarCheck },
        { label: "Plats du jour", href: `/restaurants/gestion?onglet=jour${q}`, icon: Flame },
      ]} />
      <StatGrid loading={loading}>
        <Stat label="Ventes (7 j)" value={fcfa(st?.revenue ?? 0)} hint={st?.avg_ticket ? `Panier moyen ${fcfa(st.avg_ticket)}` : undefined} icon={Banknote} />
        <Stat label="Commandes (7 j)" value={st?.orders ?? 0} hint={st?.avg_prep_minutes ? `Préparation ${Math.round(st.avg_prep_minutes)} min` : undefined} icon={ClipboardList} tone="accent" />
        <Stat label="Note" value={p?.rating ? `${p.rating}/5` : "—"} hint={`${p?.reviews_count ?? 0} avis`} icon={Star} tone="warning" />
        <Stat label="Abonnés" value={s?.followers ?? 0} hint={st?.repeat_customers ? `${st.repeat_customers} clients revenus` : undefined} icon={Users} tone="muted" />
      </StatGrid>
      <PulseCard items={pulse} calm="Tout est prêt. Bon service !" />
      <DuoCard role="restaurateur" />
    </div>
  );
}

// ---------- Immobilier ----------
type ReSpace = {
  listings: { id: string; status: string; expires_at: string | null }[];
  visits: { status: string; at: string }[]; applications: { status: string }[];
  deals: { status: string; late: boolean; monthly_rent: number }[];
  income_months: { month: string; amount: number }[];
  stats: { published: number; views: number; contacts: number; late_rents: number; escrow_waiting: number };
  agency: { name: string; slug: string; status?: string; page?: Record<string, unknown> | null } | null; verified: boolean; balance: number | null;
};

export function ImmobilierHub({ onTab }: { onTab: (tab: string) => void }) {
  const { data: s, loading } = useRpc<ReSpace>("re_owner_space");
  const pulse: Pulse[] = [];
  if (s) {
    if (s.stats.late_rents) pulse.push({ tone: "danger", text: `${s.stats.late_rents} loyer${s.stats.late_rents > 1 ? "s" : ""} en retard : le locataire est relancé automatiquement.`, href: "/immobilier/gestion?onglet=contrats", cta: "Voir" });
    const visits = s.visits.filter((v) => v.status === "requested").length;
    if (visits) pulse.push({ tone: "warning", text: `${visits} visite${visits > 1 ? "s" : ""} à confirmer.`, href: "/immobilier/gestion?onglet=visites", cta: "Confirmer" });
    const apps = s.applications.filter((a) => a.status === "submitted").length;
    if (apps) pulse.push({ tone: "warning", text: `${apps} demande${apps > 1 ? "s" : ""} de location ou offre${apps > 1 ? "s" : ""} d'achat à étudier.`, href: "/immobilier/gestion?onglet=candidatures", cta: "Étudier" });
    const soon = s.listings.filter((l) => l.status === "published" && l.expires_at && new Date(l.expires_at) < new Date(Date.now() + 7 * 864e5)).length;
    if (soon) pulse.push({ tone: "info", text: `${soon} annonce${soon > 1 ? "s" : ""} expire${soon > 1 ? "nt" : ""} dans moins de 7 jours.`, href: "/immobilier/gestion?onglet=annonces", cta: "Renouveler" });
    if (s.listings.length === 0) pulse.push({ tone: "info", text: "Publiez votre premier bien : photos, prix, charges, caution et avance en mois.", href: "/immobilier/publier", cta: "Publier" });
    if (!s.verified) pulse.push({ tone: "info", text: "Identité non vérifiée : vos annonces passent en relecture avant publication.", href: "/settings", cta: "Vérifier" });
    if (s.agency && (!s.agency.page || !("theme" in s.agency.page))) pulse.push({ tone: "info", text: "Votre vitrine d'agence attend sa touche : thème, slogan et biens mis en avant.", href: "/immobilier/gestion?onglet=page", cta: "Personnaliser" });
    if (s.stats.escrow_waiting) pulse.push({ tone: "ok", text: `${fcfa(s.stats.escrow_waiting)} bloqués dans l'app, versés à l'entrée dans les lieux.` });
    if (s.stats.views > 0 && s.stats.contacts === 0 && s.listings.length) pulse.push({ tone: "info", text: "Beaucoup de vues mais pas de message : ajoutez des photos ou une visite vidéo." });
  }
  const rent = s?.deals.filter((d) => ["active", "ending"].includes(d.status)).reduce((a, d) => a + (d.monthly_rent || 0), 0) ?? 0;
  return (
    <div className="space-y-4">
      <GuideProgressCard space="immobilier" onTab={onTab} />
      <Shortcuts items={[
        { label: "Publier un bien", href: "/immobilier/publier", icon: Plus, primary: true },
        { label: "Mes biens", href: "/immobilier/gestion?onglet=annonces", icon: Home },
        { label: "Visites", href: "/immobilier/gestion?onglet=visites", icon: CalendarClock },
        { label: "Contrats et loyers", href: "/immobilier/gestion?onglet=contrats", icon: KeyRound },
        { label: "Ma vitrine", href: "/immobilier/gestion?onglet=page", icon: Palette },
        { label: s?.agency ? "Voir ma vitrine" : "Créer mon agence", href: s?.agency ? `/immobilier/agence/${s.agency.slug}` : "/immobilier/gestion?onglet=agence", icon: Building2 },
      ]} />
      <StatGrid loading={loading}>
        <Stat label="Biens en ligne" value={s?.stats.published ?? 0} hint={`${s?.listings.length ?? 0} au total`} icon={Home} />
        <Stat label="Vues" value={s?.stats.views ?? 0} hint={`${s?.stats.contacts ?? 0} messages`} icon={Eye} tone="accent" />
        <Stat label="Loyers mensuels" value={fcfa(rent)} hint={s?.stats.late_rents ? `${s.stats.late_rents} en retard` : "Tous à jour"} icon={Banknote} tone={s?.stats.late_rents ? "danger" : "warning"} />
        <Stat label="Portefeuille" value={fcfa(s?.balance ?? 0)} icon={Wallet} tone="muted" />
      </StatGrid>
      <PulseCard items={pulse} calm="Rien d'urgent : vos biens et vos locataires sont à jour." />
      {s && s.income_months.some((m) => m.amount > 0) && (
        <Section title="Revenus encaissés" description="Loyers, séjours et ventes payés dans l'app, par mois.">
          <MiniBars label="Revenus par mois" data={s.income_months.map((m) => ({ key: m.month, short: new Date(`${m.month}-01`).toLocaleDateString("fr-FR", { month: "short" }), value: m.amount }))} />
        </Section>
      )}
      <DuoCard role="immobilier" />
    </div>
  );
}
