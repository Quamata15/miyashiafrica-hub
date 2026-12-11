// MIYASHI admin console: grouped side navigation, quick search (Ctrl+K), overview and every admin section.
// Deep links keep working: /admin?onglet=<section>.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, sessionAal } from "@/hooks/useAuth";
import { openAssistant } from "@/lib/assistant";
import SEOHead from "@/components/SEOHead";
import { BrandMark } from "@/components/brand/BrandMark";
import { MfaSettings, useHasMfa, MFA_CHECK_EVENT } from "@/components/security/Mfa";
import { useAdminOverview } from "@/components/admin/useAdminOverview";
import { ConsoleBlocked, consoleOpen, useConsoleStatus } from "@/components/admin/ConsoleGate";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import type { Tables } from "@/integrations/supabase/types";
import {
  AlertTriangle, BadgeCheck, BarChart3, CalendarDays, ChevronsLeft, ChevronsRight, ExternalLink, Flag, Gavel, Headphones, LayoutDashboard,
  LayoutTemplate, Loader2, Lock, MapPin, Megaphone, Menu, Scale, Search, Server, Shield, ShieldAlert, ShoppingBag, Sparkles, Star, ToggleRight,
  TrendingUp, Truck, Users, Wallet, CarFront, Building2, Ticket, Banknote, UserCheck, UsersRound, Languages, UtensilsCrossed, KeyRound } from "lucide-react";

const AdminOverview = lazy(() => import("@/components/admin/AdminOverview"));
const AdminAnalytics = lazy(() => import("@/components/admin/AdminAnalytics"));
const AdminAI = lazy(() => import("@/components/admin/AdminAI"));
const AdminUserManagement = lazy(() => import("@/components/admin/AdminUserManagement"));
const AdminKYCPanel = lazy(() => import("@/components/admin/AdminKYCPanel"));
const AdminReportsPanel = lazy(() => import("@/components/admin/AdminReportsPanel"));
const AdminSecurityPanel = lazy(() => import("@/components/admin/AdminSecurityPanel"));
const AdminFeaturedNews = lazy(() => import("@/components/admin/AdminFeaturedNews"));
const AdminTrust = lazy(() => import("@/components/admin/AdminTrust"));
const AdminDaily = lazy(() => import("@/components/admin/AdminDaily"));
const AdminPayments = lazy(() => import("@/components/admin/AdminPayments"));
const AdminSeo = lazy(() => import("@/components/admin/AdminSeo"));
const AdminOpsAlerts = lazy(() => import("@/components/admin/AdminOpsAlerts"));
const AdminTransport = lazy(() => import("@/components/admin/AdminTransport"));
const AdminRealEstate = lazy(() => import("@/components/admin/AdminRealEstate"));
const AdminFood = lazy(() => import("@/components/admin/AdminFood"));
const AdminConsoleSecurity = lazy(() => import("@/components/admin/AdminConsoleSecurity"));
// signed-out visitors and accounts without a team see the ordinary 404 page: the console does not reveal itself
const NotFound = lazy(() => import("@/pages/NotFound"));
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, key: K) => lazy(() => load().then((m) => ({ default: m[key] })));
const platform = () => import("@/components/admin/AdminPlatform");
const ops = () => import("@/components/admin/AdminOperations");
const AdminRevenue = named(platform, "AdminRevenue");
const AdminModeration = named(platform, "AdminModeration");
const AdminDelivery = named(platform, "AdminDelivery");
const AdminContent = named(platform, "AdminContent");
const AdminFlagsAudit = named(platform, "AdminFlagsAudit");
const AdminLegal = named(platform, "AdminLegal");
const AdminOps = named(platform, "AdminOps");
const AdminOrders = named(ops, "AdminOrders");
const AdminDisputes = named(ops, "AdminDisputes");
const AdminCourses = named(ops, "AdminCourses");
const AdminTickets = named(ops, "AdminTickets");
const business = () => import("@/components/admin/AdminBusiness");
const AdminCompanies = named(business, "AdminCompanies");
const AdminPromos = named(business, "AdminPromos");
const AdminDisputesAll = lazy(() => business().then((m) => ({ default: m.AdminDisputesAll })));
const staff = () => import("@/components/admin/AdminStaff");
const AdminWithdrawals = named(staff, "AdminWithdrawals");
const AdminApprovals = named(staff, "AdminApprovals");
const AdminTeam = named(staff, "AdminTeam");
const AuditChainCheck = named(staff, "AuditChainCheck");
const VulnReportsAdmin = named(staff, "VulnReportsAdmin");
const IncidentsAdmin = named(staff, "IncidentsAdmin");
const AdminTranslations = named(staff, "AdminTranslations");

// Sections that need data loaded by the page.
function UsersSection() {
  const [rows, setRows] = useState<Tables<"profiles">[]>([]);
  const load = useCallback(() => { supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(500).then(({ data }) => setRows(data ?? [])); }, []);
  useEffect(load, [load]);
  return <AdminUserManagement users={rows} onRefresh={load} />;
}
function KycSection() {
  const [rows, setRows] = useState<Tables<"kyc_documents">[]>([]);
  const load = useCallback(() => { supabase.from("kyc_documents").select("*").order("submitted_at", { ascending: false }).then(({ data }) => setRows(data ?? [])); }, []);
  useEffect(load, [load]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <AdminKYCPanel docs={rows as any} onRefresh={load} />;
}
function ReportsSection() {
  const [rows, setRows] = useState<Tables<"reports">[]>([]);
  const load = useCallback(() => { supabase.from("reports").select("*").order("created_at", { ascending: false }).then(({ data }) => setRows(data ?? [])); }, []);
  useEffect(load, [load]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <AdminReportsPanel reports={rows as any} onRefresh={load} />;
}

type QueueKey = "kyc" | "disputes" | "reports" | "moderation" | "tickets" | "partners" | "deliveries_waiting" | "ops_alerts";
type Team = "support" | "moderator" | "finance";
// teams: staff teams allowed besides admins (none = admins only).
type Section = { id: string; label: string; icon: typeof Users; hint: string; badge?: QueueKey; teams?: Team[]; primaryOnly?: boolean; render: (go: (s: string) => void, name?: string | null) => ReactNode };
const GROUPS: { label: string; items: Section[] }[] = [
  { label: "Pilotage", items: [
    { id: "overview", label: "Vue d'ensemble", icon: LayoutDashboard, hint: "Chiffres clés, activité et actions en attente", render: (go, name) => <AdminOverview go={go} adminName={name} /> },
    { id: "stats", label: "Statistiques", icon: BarChart3, hint: "Ventes, commandes, catégories et meilleurs produits", render: () => <AdminAnalytics /> },
    { id: "revenue", teams: ["finance"], label: "Revenus", icon: TrendingUp, hint: "Commissions, boosts, séquestre et soldes des portefeuilles", render: () => <AdminRevenue /> },
  ] },
  { label: "Opérations", items: [
    { id: "orders", teams: ["support"], label: "Commandes", icon: ShoppingBag, hint: "Toutes les commandes, par statut", render: () => <AdminOrders /> },
    { id: "courses", label: "Courses et colis", icon: Truck, hint: "Livraisons en cours, retards, colis expédiés", badge: "deliveries_waiting", render: () => <AdminCourses /> },
    { id: "transport", label: "Transport", icon: CarFront, hint: "Zems, taxis, locations : véhicules à vérifier, litiges, prix", render: () => <AdminTransport /> },
    { id: "immobilier", teams: ["moderator", "support"], label: "Immobilier", icon: Building2, hint: "Annonces à vérifier, documents, agences, litiges de caution", render: () => <AdminRealEstate /> },
    { id: "restauration", teams: ["moderator", "support"], label: "Restauration", icon: UtensilsCrossed, hint: "Certificats d'hygiène, restaurants signalés, litiges traiteur", render: () => <AdminFood /> },
    { id: "delivery", label: "Zones et points relais", icon: MapPin, hint: "Tarifs au km par véhicule, zones, points relais, douane", badge: "partners", render: () => <AdminDelivery /> },
    { id: "retraits", teams: ["finance"], label: "Retraits", icon: Banknote, hint: "Retraits Mobile Money à payer, avec alertes de risque", render: () => <><AdminOpsAlerts showRestores={false} /><AdminWithdrawals /></> },
    { id: "approbations", teams: ["finance"], label: "Approbations", icon: UserCheck, hint: "Actions sensibles qui attendent l'accord d'une deuxième personne", render: () => <AdminApprovals /> },
    { id: "payments", label: "Paiements", icon: Wallet, hint: "Séquestre, mode conforme, commissions, prestataires de paiement", render: () => <AdminPayments /> },
    { id: "entreprises", label: "Comptes entreprises", icon: Building2, hint: "Entreprises à valider, plafonds, factures en retard", render: () => <AdminCompanies /> },
    { id: "promos", label: "Codes promo et fidélité", icon: Ticket, hint: "Codes transport payés par MIYASHI, budget fidélité", render: () => <AdminPromos /> },
    { id: "daily", label: "Quotidien et formules", icon: CalendarDays, hint: "Factures, agents terrain, prix du marché, formules", render: () => <AdminDaily /> },
  ] },
  { label: "Utilisateurs et confiance", items: [
    { id: "users", label: "Utilisateurs", icon: Users, hint: "Comptes, rôles, suspensions", render: () => <UsersSection /> },
    { id: "kyc", teams: ["moderator"], label: "Identité (KYC)", icon: BadgeCheck, hint: "Pièces d'identité à vérifier", badge: "kyc", render: () => <KycSection /> },
    { id: "litiges", teams: ["support"], label: "Tous les litiges", icon: Scale, hint: "Commandes, services et transport ensemble, alerte après 48 h", render: (go) => <AdminDisputesAll go={go} /> },
    { id: "disputes", teams: ["support"], label: "Litiges", icon: Scale, hint: "Réclamations à trancher, remboursements", badge: "disputes", render: () => <AdminDisputes /> },
    { id: "tickets", teams: ["support"], label: "Support", icon: Headphones, hint: "Demandes envoyées depuis le formulaire de contact", badge: "tickets", render: () => <AdminTickets /> },
    { id: "reports", teams: ["moderator"], label: "Signalements", icon: Flag, hint: "Annonces et comptes signalés", badge: "reports", render: () => <ReportsSection /> },
    { id: "moderation", teams: ["moderator"], label: "Modération", icon: ShieldAlert, hint: "Contenus bloqués automatiquement", badge: "moderation", render: () => <AdminModeration /> },
    { id: "trust", teams: ["moderator"], label: "Sanctions et fraude", icon: Gavel, hint: "Sanctions, scores de risque, newsletter", render: () => <AdminTrust /> },
  ] },
  { label: "Contenu et IA", items: [
    { id: "content", label: "Contenu du site", icon: LayoutTemplate, hint: "Bandeau d'annonce, accueil, bannières", render: () => <AdminContent /> },
    { id: "seo", label: "Référencement et publicité", icon: Megaphone, hint: "Google, Meta, flux produits, Search Console, pages par ville", render: () => <AdminSeo /> },
    { id: "featured", label: "Vedettes et actus", icon: Star, hint: "Mises en avant et actualités", render: () => <AdminFeaturedNews /> },
    { id: "langues", label: "Langues locales", icon: Languages, hint: "Traductions Éwé, Fon, Wolof, Haoussa, Yoruba à relire", render: () => <AdminTranslations /> },
    { id: "ai", label: "Intelligence artificielle", icon: Sparkles, hint: "Moteur d'IA, assistants, utilisation", render: () => <AdminAI /> },
  ] },
  { label: "Système", items: [
    { id: "flags", label: "Fonctions et audit", icon: ToggleRight, hint: "Activer ou couper une fonction, journal des actions", render: () => <><AuditChainCheck /><AdminFlagsAudit /></> },
    { id: "equipe", label: "Équipe", icon: UsersRound, hint: "Support, modération, finance : qui peut faire quoi", render: () => <AdminTeam /> },
    { id: "console", primaryOnly: true, label: "Accès console", icon: KeyRound, hint: "Appareils validés, réseau privé, comptes bloqués, journal de la console", render: () => <AdminConsoleSecurity /> },
    { id: "security", label: "Sécurité", icon: Lock, hint: "Alertes, accès et conseils de sécurité", render: () => <><VulnReportsAdmin /><AdminSecurityPanel /></> },
    { id: "legal", label: "Juridique", icon: Shield, hint: "Pages légales et demandes sur les données", render: () => <AdminLegal /> },
    { id: "ops", label: "Exploitation", icon: Server, hint: "Alertes automatiques, état des services, sauvegardes, rapprochements, erreurs", badge: "ops_alerts", render: () => <><AdminOpsAlerts /><IncidentsAdmin /><AdminOps /></> },
  ] },
];
const SECTIONS = GROUPS.flatMap((g) => g.items.map((s) => ({ ...s, group: g.label })));
// "primary" is added to the teams of the primary admin (the only one who manages console access)
const allowed = (s: Section, teams: string[]) => s.primaryOnly ? teams.includes("primary") : teams.includes("admin") || (s.teams ?? []).some((t) => teams.includes(t));
const groupsFor = (teams: string[]) => GROUPS.map((g) => ({ ...g, items: g.items.filter((s) => allowed(s, teams)) })).filter((g) => g.items.length);

function Nav({ groups, current, go, queue, collapsed = false }: { groups: typeof GROUPS; current: string; go: (s: string) => void; queue?: Record<QueueKey, number>; collapsed?: boolean }) {
  return (
    <nav aria-label="Sections de l'administration" className="space-y-5">
      {groups.map((g) => (
        <div key={g.label}>
          {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((s) => {
              const n = s.badge ? queue?.[s.badge] ?? 0 : 0;
              const active = current === s.id;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => go(s.id)} aria-current={active ? "page" : undefined} title={collapsed ? s.label : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${active ? "bg-primary/15 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"} ${collapsed ? "justify-center" : ""}`}>
                    {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-primary" aria-hidden />}
                    <s.icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`} />
                    {!collapsed && <span className="flex-1 truncate text-left">{s.label}</span>}
                    {n > 0 && <span className={`grid min-w-5 place-items-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white ${collapsed ? "absolute right-1 top-0.5" : ""}`}>{n}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default function AdminDashboard() {
  const { user, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const hasMfa = useHasMfa();
  // Team rights are granted by the database only once the 2FA code is verified (aal2).
  const aal = sessionAal(session);
  const [teams, setTeams] = useState<string[] | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [section, setSection] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("onglet") ?? q.get("section") ?? "overview";
    return SECTIONS.some((s) => s.id === p) ? p : "overview";
  });
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem("admin-nav-collapsed") === "1"; } catch { return false; } });

  // console gate: approved device, allowed network, fewer than 5 failures (decided by the database)
  const { status: gate, refresh: refreshGate } = useConsoleStatus(authLoading ? undefined : user?.id, aal);
  const open = !!gate && gate.console && aal === "aal2" && consoleOpen(gate);
  const primary = !!gate?.is_primary;
  useEffect(() => {
    if (!user || !open) return;
    Promise.all([supabase.rpc("verify_admin_access"), supabase.rpc("my_staff_teams")]).then(([a, t]) => {
      const list = (t.data as string[] | null) ?? [];
      const all = a.data === true && !a.error ? [...new Set(["admin", ...list])] : list;
      setTeams(all.includes("admin") && primary ? [...all, "primary"] : all);
    });
    supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle().then(({ data }) => setName(data?.full_name ?? null));
  }, [user, aal, open, primary]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((v) => !v); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const go = useCallback((id: string) => {
    setSection(id); setMenu(false); setSearch(false);
    const url = new URL(window.location.href);
    if (id === "overview") url.searchParams.delete("onglet"); else url.searchParams.set("onglet", id);
    window.history.replaceState(null, "", url);
    document.getElementById("admin-main")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, []);
  const toggleCollapsed = () => setCollapsed((c) => { try { localStorage.setItem("admin-nav-collapsed", c ? "0" : "1"); } catch { /* private mode */ } return !c; });

  const { o } = useAdminOverview();
  const queue = o?.queue as Record<QueueKey, number> | undefined;
  const todo = queue ? Object.values(queue).reduce((a, b) => a + b, 0) : 0;
  const groups = useMemo(() => groupsFor(teams ?? []), [teams]);
  const visible = useMemo(() => groups.flatMap((g) => g.items.map((s) => ({ ...s, group: g.label }))), [groups]);
  const isAdmin = !!teams?.includes("admin");
  const current = useMemo(() => visible.find((s) => s.id === section) ?? visible[0] ?? SECTIONS[0], [section, visible]);
  useEffect(() => { if (teams && visible.length && !visible.some((s) => s.id === section)) setSection(visible[0].id); }, [teams, visible, section]);

  const spinner = <div className="grid min-h-screen place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (authLoading || (user && gate === undefined)) return spinner;
  if (!user || !gate?.console) return <Suspense fallback={spinner}><NotFound /></Suspense>;
  // A team member whose session is not yet verified: ask for the code instead of a console full of refusals.
  if (aal !== "aal2") {
    return (
      <div className="grid min-h-screen place-items-center bg-background p-4">
        <Card className="w-full max-w-md"><CardContent className="space-y-4 p-6 sm:p-8">
          <div className="text-center">
            <Lock className="mx-auto mb-3 h-12 w-12 text-primary" />
            <h1 className="mb-1 font-display text-2xl font-bold">Vérification en deux étapes</h1>
            <p className="text-sm text-muted-foreground">{hasMfa === false
              ? "La console d'administration exige la double authentification. Activez-la ci-dessous, puis entrez le code de votre application."
              : "Entrez le code à 6 chiffres de votre application d'authentification pour ouvrir la console d'administration."}</p>
          </div>
          {hasMfa === false ? <MfaSettings /> : (
            <Button className="w-full" onClick={() => window.dispatchEvent(new Event(MFA_CHECK_EVENT))}>Entrer mon code</Button>
          )}
          <Button variant="ghost" asChild className="w-full"><Link to="/">Retour au site</Link></Button>
        </CardContent></Card>
      </div>
    );
  }
  if (!consoleOpen(gate)) return <ConsoleBlocked status={gate} refresh={refreshGate} />;
  if (teams === null) return spinner;
  if (!visible.length) return <Suspense fallback={spinner}><NotFound /></Suspense>;

  const brand = (
    <Link to="/" className="flex items-center gap-2.5 px-3" aria-label="Retour au site MIYASHI">
      <BrandMark className="h-9 w-9 shrink-0" />
      {!collapsed && <span className="min-w-0"><span className="block font-display text-base font-extrabold leading-tight tracking-wide">MIYASHI</span><span className="block text-[11px] text-muted-foreground">Console d'administration</span></span>}
    </Link>
  );

  return (
    <div className="min-h-screen bg-background">
      <SEOHead title={`${current.label} · Administration`} description="Console d'administration MIYASHI" />
      {/* Desktop side navigation */}
      <aside className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r bg-card/70 backdrop-blur-xl transition-[width] lg:flex ${collapsed ? "w-[76px]" : "w-64"}`}>
        <div className="flex h-16 items-center border-b">{brand}</div>
        <div className="flex-1 overflow-y-auto px-2 py-4"><Nav groups={groups} current={section} go={go} queue={queue} collapsed={collapsed} /></div>
        <div className="border-t p-2">
          <button type="button" onClick={toggleCollapsed} className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" />Réduire le menu</>}
          </button>
        </div>
      </aside>

      {/* Mobile navigation */}
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="w-72 overflow-y-auto p-0">
          <SheetTitle className="sr-only">Menu de l'administration</SheetTitle>
          <div className="flex h-16 items-center border-b">{brand}</div>
          <div className="px-2 py-4"><Nav groups={groups} current={section} go={go} queue={queue} /></div>
        </SheetContent>
      </Sheet>

      <div className={`transition-[padding] ${collapsed ? "lg:pl-[76px]" : "lg:pl-64"}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-3 backdrop-blur-xl sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenu(true)} aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></Button>
          <div className="min-w-0 flex-1">
            <p className="hidden text-[11px] text-muted-foreground sm:block">Administration · {current.group}</p>
            <h1 className="truncate font-display text-lg font-bold leading-tight">{current.label}</h1>
          </div>
          <button type="button" onClick={() => setSearch(true)} className="hidden h-9 w-56 items-center gap-2 rounded-xl border bg-muted/40 px-3 text-sm text-muted-foreground hover:border-primary/40 md:flex">
            <Search className="h-4 w-4" /><span className="flex-1 text-left">Rechercher…</span><kbd className="rounded border bg-background px-1.5 text-[10px]">Ctrl K</kbd>
          </button>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSearch(true)} aria-label="Rechercher une section"><Search className="h-5 w-5" /></Button>
          {isAdmin && todo > 0 && (
            <Button variant="outline" size="sm" className="hidden gap-1.5 sm:inline-flex" onClick={() => go("overview")}>
              <AlertTriangle className="h-3.5 w-3.5 text-red-500" />{todo} à traiter
            </Button>
          )}
          <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex"><Link to="/"><ExternalLink className="mr-1.5 h-3.5 w-3.5" />Voir le site</Link></Button>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-amber-600 text-sm font-bold text-primary-foreground" title={name ?? "Administrateur"}>{(name ?? "A").slice(0, 1).toUpperCase()}</span>
        </header>

        <main id="admin-main" className="mx-auto w-full max-w-[1400px] space-y-4 px-3 py-5 sm:px-6">
          {hasMfa === false && (section !== "overview" || !isAdmin) && (
            <button type="button" onClick={() => (isAdmin ? go("overview") : navigate("/securite"))} className="flex w-full items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/[0.06] px-3 py-2 text-left text-sm">
              <Lock className="h-4 w-4 shrink-0 text-destructive" /><span className="flex-1">{isAdmin ? "Double authentification désactivée sur ce compte administrateur." : "Activez la double authentification : sans elle, vos actions d'équipe sont refusées."}</span><span className="font-semibold text-primary">Activer →</span>
            </button>
          )}
          {hasMfa === false && isAdmin && section === "overview" && (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/[0.06] p-5">
              <p className="mb-1 font-semibold">Sécurisez ce compte administrateur</p>
              <p className="mb-4 text-sm text-muted-foreground">Ce compte peut déplacer de l'argent et voir des pièces d'identité. Activez la double authentification maintenant, et changez le mot de passe s'il a été partagé.</p>
              <MfaSettings />
            </div>
          )}
          {section !== "overview" && <p className="text-sm text-muted-foreground">{current.hint}</p>}
          <Suspense fallback={<div className="grid h-64 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
            <div key={section} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200">{current.render(go, name)}</div>
          </Suspense>
        </main>
      </div>

      <CommandDialog open={search} onOpenChange={setSearch}>
        <CommandInput placeholder="Aller à une section, une action…" />
        <CommandList>
          <CommandEmpty>Aucun résultat.</CommandEmpty>
          {groups.map((g) => (
            <CommandGroup key={g.label} heading={g.label}>
              {g.items.map((s) => {
                const n = s.badge ? queue?.[s.badge] ?? 0 : 0;
                return (
                  <CommandItem key={s.id} value={`${s.label} ${s.hint}`} onSelect={() => go(s.id)}>
                    <s.icon className="mr-2 h-4 w-4" /><span className="flex-1">{s.label}</span>
                    {n > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{n}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ))}
          <CommandSeparator />
          <CommandGroup heading="Actions">
            <CommandItem value="essayer assistant miyashi ia" onSelect={() => { setSearch(false); openAssistant(); }}><Sparkles className="mr-2 h-4 w-4" />Essayer l'assistant MIYASHI</CommandItem>
            <CommandItem value="voir le site accueil" onSelect={() => navigate("/")}><ExternalLink className="mr-2 h-4 w-4" />Voir le site</CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
