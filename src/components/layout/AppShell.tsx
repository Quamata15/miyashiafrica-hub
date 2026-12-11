// The signed-in app console: the same frame as the admin console, for every user, on every screen.
// Computer: grouped side menu that can shrink to icons. Tablet: icon rail. Phone: top bar, slide-in menu, bottom bar.
// Quick search everywhere with Ctrl K (or the magnifier on phones).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell, BookOpen, Briefcase, ChevronsLeft, ChevronsRight, ChevronsUpDown, Heart, HelpCircle, Home, LayoutDashboard, LogOut, Menu, MessageSquare,
  Newspaper, Package, PackageSearch, Plus, Scale, Search, Settings, Shield, ShoppingBag, Store, Truck, UserRound, Wallet, CarFront, Building2, FileText, ShieldCheck, UtensilsCrossed,
  LayoutGrid, Layers, ChevronDown, MoreHorizontal, Receipt } from "lucide-react";
import { SECTORS } from "@/lib/market";
import { hasProSpace, publishActions } from "@/lib/publish";
import { useReminders } from "@/lib/reminders";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useNotifications } from "@/hooks/useNotifications";
import { useSpaces } from "@/hooks/useSpaces";
import { availableSpaces, defaultSpace, spaceOf } from "@/components/spaces/registry";
import { SPACE_PHOTO } from "@/components/spaces/photos";
import type { SpaceKey } from "@/components/spaces/guides";
import { photoUrl } from "@/lib/photos";
import { prefetch, prefetchWhenIdle } from "@/lib/prefetch";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/brand/BrandMark";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { LanguageSwitch, useT } from "@/lib/i18n";
import CartDrawer from "@/components/cart/CartDrawer";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { ShellContext } from "./shell-context";

const STORE_KEY = "miyashi_space";
const NAV_KEY = "app-nav-collapsed";
const MORE_KEY = "app-nav-more";

type Item = { id: string; label: string; href: string; icon: React.ElementType<{ className?: string }>; badge?: number; active: boolean };
type Group = { label: string; items: Item[]; more?: boolean };
type Mode = "full" | "auto" | "icons";

/** Extra page names for the top bar, for pages that are not in the menu. */
const TITLES: [string, string][] = [
  ["/marche", "Le marché"], ["/create", "Publier"], ["/product/", "Produit"], ["/service/", "Service"], ["/savings", "Épargne"], ["/retours", "Retours"], ["/abonnements", "Mes abonnements"], ["/direct", "Ventes en direct"], ["/academie", "Académie et défis"], ["/offers", "Offres reçues"], ["/addresses", "Mes adresses"],
  ["/shop/manage", "Ma boutique"], ["/bookings", "Rendez-vous"], ["/quotes", "Devis"], ["/tickets", "Mes demandes"], ["/ticket/", "Suivi de demande"], ["/paiements", "Factures et paiements"],
  ["/ma-marque", "Ma marque"], ["/boost", "Booster"], ["/campaigns", "Campagnes"], ["/agent", "Agent terrain"], ["/alerts", "Alertes de recherche"], ["/user/", "Profil public"],
  ["/b/", "Boutique"], ["/boutique/", "Boutique"], ["/compare", "Comparer"], ["/formules", "Formules"], ["/assistants", "Assistants IA"], ["/courses", "Courses"],
  ["/faq", "Questions fréquentes"], ["/contact", "Contact"], ["/support", "Support"], ["/status", "État du service"], ["/provider-space", "Espace prestataire"],
  ["/driver-dashboard", "Espace livreur"], ["/driver-registration", "Devenir livreur"], ["/select-driver", "Choisir un livreur"], ["/pickup-partner", "Point relais"],
  ["/devenir-point-relais", "Devenir point relais"], ["/order-success", "Commande confirmée"], ["/marche/", "Marché local"], ["/terms", "Conditions"], ["/confidentialite", "Confidentialité"],
  ["/privacy", "Confidentialité"], ["/install", "Installer l'application"], ["/newsletter", "Newsletter"], ["/rejoindre/", "Invitation"],
];

export default function UserShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const sp = useSpaces();
  const { t } = useT();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();
  const { pathname, search: query } = useLocation();
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const [menu, setMenu] = useState(false);
  const [finder, setFinder] = useState(false);
  const [term, setTerm] = useState("");
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(NAV_KEY) === "1"; } catch { return false; } });
  const [me, setMe] = useState<{ full_name: string | null; avatar_url: string | null } | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const guest = !!(user as { is_anonymous?: boolean } | null)?.is_anonymous;
  const [more, setMore] = useState(() => { try { return localStorage.getItem(MORE_KEY) === "1"; } catch { return false; } });
  const toggleMore = () => setMore((m) => { try { localStorage.setItem(MORE_KEY, m ? "0" : "1"); } catch { /* private mode */ } return !m; });
  const reminders = useReminders();

  // Name, photo and unread messages.
  useEffect(() => {
    if (!user) return;
    const loadMe = () => supabase.from("profiles").select("full_name, avatar_url").eq("user_id", user.id).maybeSingle().then(({ data }) => setMe(data));
    loadMe();
    window.addEventListener("miyashi:profile-updated", loadMe);
    return () => window.removeEventListener("miyashi:profile-updated", loadMe);
  }, [user]);
  useEffect(() => {
    if (!user) return;
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("receiver_id", user.id).eq("is_read", false).then(({ count }) => setUnreadMessages(count ?? 0));
  }, [user, pathname]);

  // Ctrl K / Cmd K opens the quick search; the most used pages load in the background.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFinder((v) => !v); } };
    window.addEventListener("keydown", k);
    prefetchWhenIdle(["/dashboard", "/marketplace", "/messages", "/wallet", "/product/"]);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // The « Menu » button of the phone bottom bar opens the slide-in menu.
  useEffect(() => {
    const open = () => setMenu(true);
    window.addEventListener("miyashi:open-menu", open);
    return () => window.removeEventListener("miyashi:open-menu", open);
  }, []);
  // A new page starts at the top with the menus closed.
  useEffect(() => { setMenu(false); setFinder(false); }, [pathname]);

  const roles = useMemo(() => (sp.loading ? [] : (sp.roles as string[])), [sp.loading, sp.roles]);
  const isStaff = sp.isAdmin || sp.adminRole || roles.some((r) => r === "support" || r === "moderator" || r === "finance");
  const spaces = useMemo(() => availableSpaces(roles, sp.isAdmin), [roles, sp.isAdmin]);
  const stored = (() => { try { return localStorage.getItem(STORE_KEY); } catch { return null; } })();
  const wanted = (pathname === "/dashboard" && params.get("espace")) || stored;
  const space = (spaces.find((s) => s.key === wanted)?.key ?? defaultSpace(roles)) as SpaceKey;
  const def = spaceOf(space)!;
  const tab = pathname === "/dashboard" ? params.get("onglet") ?? "vue" : null;

  const switchSpace = useCallback((k: SpaceKey) => {
    try { localStorage.setItem(STORE_KEY, k); } catch { /* storage unavailable */ }
    navigate(`/dashboard?espace=${k}&onglet=vue`);
  }, [navigate]);

  // A tab that opens its own page is active on that page with the same "onglet".
  const hrefActive = (href: string) => { const [path, q] = href.split("?"); return pathname === path && (new URLSearchParams(q).get("onglet") ?? "") === (params.get("onglet") ?? ""); };
  const is = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  // Simple accounts (no space) see the market and their purchases; space holders also get their space.
  // Everything else waits under « Plus », so the menu stays short on a phone.
  const pro = hasProSpace(roles) || sp.isAdmin;
  const actions = publishActions(roles);
  const buyerTab = (key: string) => (space === "acheteur" || !pro) && tab === key;
  const rawGroups: Group[] = [
    { label: "Le marché", items: [
      { id: "market", label: "Tout le marché", href: "/marche", icon: LayoutGrid, active: is("/marche") },
      ...SECTORS.map((s) => ({ id: `sector-${s.key}`, label: s.label, href: s.href, icon: s.icon, active: s.match.test(pathname) })),
    ] },
    ...(pro && space !== "acheteur" ? [{ label: `Espace ${def.label}`, items: def.tabs.map((t) => ({ id: `tab-${t.key}`, label: t.label, href: t.href ?? `/dashboard?espace=${space}&onglet=${t.key}`, icon: t.icon,
      active: t.href ? hrefActive(t.href) : tab === t.key })) }] : []),
    { label: "Mes achats", items: [
      { id: "buy-home", label: "Mes commandes", href: "/dashboard?espace=acheteur&onglet=commandes", icon: Package, active: buyerTab("commandes") || buyerTab("vue") },
      { id: "buy-track", label: "Suivi des livraisons", href: "/dashboard?espace=acheteur&onglet=suivi", icon: Truck, active: buyerTab("suivi") },
      { id: "messages", label: "Messages", href: "/messages", icon: MessageSquare, badge: unreadMessages, active: is("/messages") },
      { id: "notifications", label: "Notifications", href: `/dashboard?espace=${space}&onglet=notifications`, icon: Bell, badge: unreadCount + reminders.length, active: tab === "notifications" },
      { id: "wallet", label: "Portefeuille", href: "/wallet", icon: Wallet, active: is("/wallet") },
      { id: "favorites", label: "Favoris", href: "/favorites", icon: Heart, active: is("/favorites") },
    ] },
    { label: "Plus", more: true, items: [
      { id: "invoices", label: "Devis et factures reçus", href: "/dashboard?espace=acheteur&onglet=factures", icon: Receipt, active: buyerTab("factures") },
      { id: "parcels", label: "Mes colis", href: "/expeditions", icon: PackageSearch, active: false },
      { id: "trips", label: "Mes trajets", href: "/transport/mes-trajets", icon: CarFront, active: false },
      { id: "statements", label: "Relevés (PDF, CSV)", href: "/releves", icon: FileText, active: is("/releves") },
      { id: "disputes", label: "Litiges", href: "/disputes", icon: Scale, active: is("/disputes") },
      { id: "search", label: "Recherche", href: "/recherche", icon: Search, active: is("/recherche") },
      { id: "feed", label: "Actus", href: "/feed", icon: Newspaper, active: is("/feed") },
      { id: "company", label: "Compte entreprise", href: "/entreprise", icon: Building2, active: is("/entreprise") },
      { id: "spaces", label: pro ? "Gérer mes espaces" : "Vendre ou proposer (ajouter un espace)", href: "/dashboard?gerer=1", icon: Layers, active: false },
      { id: "profile", label: "Mon profil", href: "/profile", icon: UserRound, active: is("/profile") },
      { id: "settings", label: "Paramètres", href: "/settings", icon: Settings, active: is("/settings") },
      { id: "security", label: "Sécurité du compte", href: "/securite", icon: ShieldCheck, active: is("/securite") },
      { id: "help", label: "Centre d'aide", href: "/help", icon: HelpCircle, active: is("/help") },
    ] },
    ...(isStaff ? [{ label: "Équipe MIYASHI", items: [{ id: "admin", label: "Administration", href: "/admin", icon: Shield, active: false }] }] : []),
  ];
  // labels follow the chosen language (French text is the key of its English translation)
  const groups: Group[] = rawGroups.map((g) => ({ ...g, label: t(g.label), items: g.items.map((x) => ({ ...x, label: t(x.label) })) }));
  const flat = groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));
  const current = flat.find((i) => i.active);
  const title = current?.label ?? TITLES.find(([p]) => (p.endsWith("/") ? pathname.startsWith(p) : is(p)))?.[1] ?? "MIYASHI";
  const crumb = current?.group ?? "MIYASHI";
  const firstName = me?.full_name?.split(" ")[0] ?? (guest ? "Invité" : "Moi");
  const initial = (me?.full_name ?? (guest ? "I" : "M")).slice(0, 1).toUpperCase();
  const wide = !collapsed;
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem(NAV_KEY, c ? "0" : "1"); } catch { /* private mode */ } return !c; });
  const out = async () => { await signOut(); navigate("/"); };

  const avatar = (size = "h-9 w-9") => me?.avatar_url
    ? <img src={me.avatar_url} alt="" className={cn(size, "shrink-0 rounded-full object-cover ring-2 ring-primary/30")} />
    : <span className={cn(size, "grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-amber-600 text-sm font-bold text-primary-foreground")}>{initial}</span>;

  const brand = (mode: Mode) => (
    <Link to="/" className={cn("flex items-center gap-2.5 px-3", mode === "auto" && "justify-center lg:justify-start", mode === "icons" && "justify-center")} aria-label="MIYASHI, accueil">
      <BrandMark className="h-9 w-9 shrink-0" />
      <span className={label(mode)}>
        <span className="block font-display text-base font-extrabold leading-tight tracking-wide">MIYASHI</span>
        <span className="block text-[11px] text-muted-foreground">Le marché d'Afrique de l'Ouest</span>
      </span>
    </Link>
  );

  const spacePicker = (mode: Mode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" title={mode !== "full" ? `Espace ${def.label}` : undefined}
          className={cn("group flex w-full items-center gap-3 rounded-2xl border border-foreground/10 bg-gradient-to-br from-primary/10 via-transparent to-accent/10 p-2 text-left transition hover:border-primary/40",
            mode === "auto" && "justify-center lg:justify-start", mode === "icons" && "justify-center")}>
          <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl">
            <img src={photoUrl(SPACE_PHOTO[space], 96, 96)} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-0 grid place-items-center bg-black/30 text-white"><def.icon className="h-4 w-4" /></span>
          </span>
          <span className={cn("min-w-0 flex-1", label(mode))}>
            <span className="block text-[11px] text-muted-foreground">Mon espace</span>
            <span className="block truncate text-sm font-semibold">{def.label}</span>
          </span>
          <ChevronsUpDown className={cn("h-4 w-4 shrink-0 text-muted-foreground", label(mode))} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Changer d'espace</DropdownMenuLabel>
        {spaces.map((s) => (
          <DropdownMenuItem key={s.key} onSelect={() => switchSpace(s.key as SpaceKey)} className={cn("gap-2", s.key === space && "bg-primary/10 font-semibold")}>
            <s.icon className="h-4 w-4 text-primary" /><span className="flex-1">{s.label}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/dashboard?gerer=1")} className="gap-2"><Plus className="h-4 w-4" />Ajouter un espace</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const nav = (mode: Mode) => (
    <nav aria-label="Menu principal" className="space-y-4">
      {groups.map((g) => {
        const open = !g.more || more || g.items.some((i) => i.active);
        return (
        <div key={g.label}>
          {g.more ? (
            <button type="button" onClick={toggleMore} aria-expanded={open} title={mode !== "full" ? g.label : undefined}
              className={cn("mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:bg-muted hover:text-foreground",
                mode === "auto" && "justify-center lg:justify-start", mode === "icons" && "justify-center")}>
              <MoreHorizontal className={cn("h-4 w-4 shrink-0", mode === "full" ? "hidden" : mode === "auto" ? "lg:hidden" : "")} />
              <span className={cn("flex-1 text-left", label(mode))}>{g.label}</span>
              <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-180", label(mode))} />
            </button>
          ) : (
            <p className={cn("mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground", label(mode))}>{g.label}</p>
          )}
          {mode !== "full" && !g.more && <span className={cn("mx-3 mb-2 block h-px bg-border", mode === "auto" && "lg:hidden")} aria-hidden />}
          {open && <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.id}>
                <Link to={i.href} onMouseEnter={() => prefetch(i.href)} onFocus={() => prefetch(i.href)} aria-current={i.active ? "page" : undefined}
                  title={mode !== "full" ? i.label : undefined} aria-label={mode !== "full" ? i.label : undefined}
                  className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                    i.active ? "bg-primary/15 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    mode === "auto" && "justify-center lg:justify-start", mode === "icons" && "justify-center", mode === "full" && "py-2.5 text-[15px]")}>
                  {i.active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-primary" aria-hidden />}
                  <i.icon className={cn("h-[18px] w-[18px] shrink-0", i.active && "text-primary")} />
                  <span className={cn("flex-1 truncate", label(mode))}>{i.label}</span>
                  {!!i.badge && (
                    <span className={cn("grid min-w-5 place-items-center rounded-full bg-secondary px-1.5 text-[10px] font-bold text-secondary-foreground",
                      mode === "icons" && "absolute right-1 top-0.5", mode === "auto" && "absolute right-1 top-0.5 lg:static")}>{i.badge > 99 ? "99+" : i.badge}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>}
        </div>
        );
      })}
    </nav>
  );

  return (
    <ShellContext.Provider value={true}>
      <div className="app-shell min-h-screen bg-gradient-warm">
        {/* Side menu: icon rail on tablets, full menu on computers */}
        <aside className={cn("no-print fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-foreground/[0.08] bg-card/85 backdrop-blur-xl transition-[width] duration-200 md:flex",
          wide ? "w-[76px] lg:w-64" : "w-[76px]")}>
          <span className="h-1 shrink-0 pattern-kente" aria-hidden />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 pattern-bogolan opacity-40 [mask-image:linear-gradient(to_top,black,transparent)]" aria-hidden />
          <div className="relative flex h-16 shrink-0 items-center border-b border-foreground/[0.08]">{brand(wide ? "auto" : "icons")}</div>
          {pro && <div className="relative shrink-0 px-2 pt-3">{spacePicker(wide ? "auto" : "icons")}</div>}
          <div className="relative min-h-0 flex-1 overflow-y-auto px-2 py-4 scrollbar-none">{nav(wide ? "auto" : "icons")}</div>
          <div className="relative shrink-0 space-y-1 border-t border-foreground/[0.08] p-2">
            <div className={cn("flex items-center gap-2.5 rounded-xl p-1.5", wide ? "justify-center lg:justify-start" : "justify-center")}>
              <Link to="/profile" title="Mon profil" className="shrink-0">{avatar()}</Link>
              <span className={cn("min-w-0 flex-1", label(wide ? "auto" : "icons"))}>
                <span className="block truncate text-sm font-semibold">{me?.full_name ?? firstName}</span>
                <span className="block text-[11px] text-muted-foreground">{pro ? def.label : "Compte personnel"}</span>
              </span>
              <button type="button" onClick={out} title="Se déconnecter" aria-label="Se déconnecter"
                className={cn("rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground", wide ? "hidden lg:block" : "hidden")}><LogOut className="h-4 w-4" /></button>
            </div>
            <button type="button" onClick={toggle} className="hidden w-full items-center justify-center gap-2 rounded-xl px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground lg:flex">
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" />Réduire le menu</>}
            </button>
          </div>
        </aside>

        {/* Phone menu */}
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent side="left" className="flex w-[86vw] max-w-xs flex-col gap-0 p-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <span className="h-1 shrink-0 pattern-kente" aria-hidden />
            <div className="flex h-16 shrink-0 items-center border-b">{brand("full")}</div>
            {pro && <div className="shrink-0 px-3 pt-3">{spacePicker("full")}</div>}
            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-4">{nav("full")}</div>
            <div className="flex shrink-0 items-center gap-2 border-t p-3">
              {avatar()}<span className="min-w-0 flex-1 truncate text-sm font-semibold">{me?.full_name ?? firstName}</span>
              <LanguageSwitch /><ThemeToggle />
              <Button variant="ghost" size="icon" onClick={out} aria-label="Se déconnecter"><LogOut className="h-4 w-4" /></Button>
            </div>
          </SheetContent>
        </Sheet>

        <div className={cn("transition-[padding] duration-200", wide ? "md:pl-[76px] lg:pl-64" : "md:pl-[76px]")}>
          <header className="no-print sticky top-0 z-30 border-b border-foreground/[0.08] bg-background/80 backdrop-blur-xl">
            <span className="block h-0.5 pattern-kente md:hidden" aria-hidden />
            <div className="flex h-14 items-center gap-1.5 px-2 sm:h-16 sm:gap-2 sm:px-6">
              <Button variant="ghost" size="icon" className="shrink-0 md:hidden" onClick={() => setMenu(true)} aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></Button>
              <div className="ml-1 min-w-0 flex-1">
                <p className="hidden truncate text-[11px] text-muted-foreground sm:block">{crumb}</p>
                <p className="truncate font-display text-base font-bold leading-tight sm:text-lg">{title}</p>
              </div>
              <button type="button" onClick={() => setFinder(true)}
                className="hidden h-10 w-64 items-center gap-2 rounded-xl border border-foreground/10 bg-muted/40 px-3 text-sm text-muted-foreground transition hover:border-primary/40 lg:flex xl:w-80">
                <Search className="h-4 w-4" /><span className="flex-1 truncate text-left">Rechercher un produit, une page…</span><kbd className="rounded border bg-background px-1.5 text-[10px]">Ctrl K</kbd>
              </button>
              <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" onClick={() => setFinder(true)} aria-label="Rechercher"><Search className="h-5 w-5" /></Button>
              {actions.length === 1 && (
                <Button size="sm" className="hidden h-10 shrink-0 gap-1.5 rounded-xl sm:inline-flex" asChild>
                  <Link to={actions[0].href} onMouseEnter={() => prefetch(actions[0].href)}><Plus className="h-4 w-4" />Publier</Link>
                </Button>
              )}
              {actions.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" className="hidden h-10 shrink-0 gap-1.5 rounded-xl sm:inline-flex"><Plus className="h-4 w-4" />Publier</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>Publier</DropdownMenuLabel>
                    {actions.map((a) => (
                      <DropdownMenuItem key={a.role} onSelect={() => navigate(a.href)} className="gap-2"><span aria-hidden>{a.emoji}</span>{a.label}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <CartDrawer />
              <Button variant="ghost" size="icon" className="relative shrink-0" asChild>
                <Link to={`/dashboard?espace=${space}&onglet=notifications`} aria-label={`Notifications${unreadCount + reminders.length ? ` (${unreadCount + reminders.length} non lues)` : ""}`}>
                  <Bell className="h-5 w-5" />
                  {unreadCount + reminders.length > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-secondary px-1 text-[9px] font-bold text-secondary-foreground">{unreadCount + reminders.length > 9 ? "9+" : unreadCount + reminders.length}</span>}
                </Link>
              </Button>
              <div className="hidden items-center sm:flex"><ThemeToggle /></div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="ml-0.5 shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Mon compte">{avatar()}</button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal">
                    <span className="block truncate font-semibold">{me?.full_name ?? firstName}</span>
                    <span className="block text-xs text-muted-foreground">{pro ? `Espace ${def.label}` : "Compte personnel"}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => navigate("/marche")} className="gap-2"><LayoutGrid className="h-4 w-4" />Le marché</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => navigate("/dashboard")} className="gap-2"><LayoutDashboard className="h-4 w-4" />{pro ? "Mon espace" : "Mes achats"}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => navigate("/profile")} className="gap-2"><UserRound className="h-4 w-4" />Mon profil</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => navigate("/wallet")} className="gap-2"><Wallet className="h-4 w-4" />Portefeuille</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => navigate("/settings")} className="gap-2"><Settings className="h-4 w-4" />Paramètres</DropdownMenuItem>
                  {isStaff && <DropdownMenuItem onSelect={() => navigate("/admin")} className="gap-2"><Shield className="h-4 w-4" />Administration</DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={out} className="gap-2 text-destructive focus:text-destructive"><LogOut className="h-4 w-4" />Se déconnecter</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="app-main" className="mx-auto w-full max-w-[1400px] px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
            <div key={pathname} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200">{children}</div>
          </main>
          <footer className="no-print mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-6 text-xs text-muted-foreground sm:px-6">
            <span className="h-1 w-10 rounded-full pattern-kente" aria-hidden />
            <span>© {new Date().getFullYear()} MIYASHI</span>
            <Link to="/terms" className="hover:text-foreground">Conditions</Link>
            <Link to="/confidentialite" className="hover:text-foreground">Confidentialité</Link>
            <Link to="/help" className="hover:text-foreground">Aide</Link>
            <Link to="/contact" className="hover:text-foreground">Contact</Link>
            <Link to="/status" className="hover:text-foreground">État du service</Link>
          </footer>
        </div>

        <CommandDialog open={finder} onOpenChange={(o) => { setFinder(o); if (!o) setTerm(""); }}>
          <CommandInput placeholder="Chercher un produit, un service, une page…" value={term} onValueChange={setTerm} />
          <CommandList>
            <CommandEmpty>Aucune page trouvée. Appuyez sur Entrée pour chercher sur le marché.</CommandEmpty>
            {term.trim().length > 1 && (
              <CommandGroup heading="Sur le marché">
                <CommandItem value={`__all ${term}`} onSelect={() => navigate(`/recherche?q=${encodeURIComponent(term.trim())}`)}><Search className="mr-2 h-4 w-4" />Partout : « {term.trim()} »</CommandItem>
                <CommandItem value={`__market ${term}`} onSelect={() => navigate(`/marketplace?q=${encodeURIComponent(term.trim())}`)}><ShoppingBag className="mr-2 h-4 w-4" />Produits : « {term.trim()} »</CommandItem>
                <CommandItem value={`__services ${term}`} onSelect={() => navigate(`/services?q=${encodeURIComponent(term.trim())}`)}><Store className="mr-2 h-4 w-4" />Services : « {term.trim()} »</CommandItem>
              </CommandGroup>
            )}
            {groups.map((g) => (
              <CommandGroup key={g.label} heading={g.label}>
                {g.items.map((i) => (
                  <CommandItem key={i.id} value={`${g.label} ${i.label}`} onSelect={() => navigate(i.href)}>
                    <i.icon className="mr-2 h-4 w-4" /><span className="flex-1">{i.label}</span>
                    {!!i.badge && <span className="rounded-full bg-secondary px-1.5 text-[10px] font-bold text-secondary-foreground">{i.badge}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            <CommandSeparator />
            {pro && (
              <CommandGroup heading="Changer d'espace">
                {spaces.map((s) => (
                  <CommandItem key={s.key} value={`espace ${s.label}`} onSelect={() => switchSpace(s.key as SpaceKey)}><s.icon className="mr-2 h-4 w-4" />{s.key === "acheteur" ? s.label : `Espace ${s.label}`}</CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandGroup heading="Raccourcis">
              {actions.map((a) => (
                <CommandItem key={a.role} value={`publier ${a.label} ${a.hint}`} onSelect={() => navigate(a.href)}><Plus className="mr-2 h-4 w-4" />Publier {a.label.toLowerCase()}</CommandItem>
              ))}
              <CommandItem value="envoyer colis expedier" onSelect={() => navigate("/expedier")}><Package className="mr-2 h-4 w-4" />Envoyer un colis</CommandItem>
              <CommandItem value="transport zem taxi moto voiture location chauffeur" onSelect={() => navigate("/transport")}><CarFront className="mr-2 h-4 w-4" />Trouver un zem, un taxi ou une location</CommandItem>
              <CommandItem value="immobilier maison appartement louer acheter terrain villa studio chambre" onSelect={() => navigate("/immobilier")}><Building2 className="mr-2 h-4 w-4" />Louer ou acheter un logement, un terrain</CommandItem>
              <CommandItem value="restaurant manger plat du jour maquis fast food livraison repas commander" onSelect={() => navigate("/restaurants")}><UtensilsCrossed className="mr-2 h-4 w-4" />Commander à manger, plats du jour</CommandItem>
              {roles.includes("restaurateur") && <CommandItem value="mon restaurant gerer carte menu cuisine" onSelect={() => navigate("/restaurants/gestion")}><UtensilsCrossed className="mr-2 h-4 w-4" />Gérer mon restaurant</CommandItem>}
              {pro && <CommandItem value="guide aide comment" onSelect={() => navigate(`/dashboard?espace=${space}&onglet=guide`)}><BookOpen className="mr-2 h-4 w-4" />Guide de mon espace</CommandItem>}
            </CommandGroup>
          </CommandList>
        </CommandDialog>
      </div>
    </ShellContext.Provider>
  );
}

/** Label visibility: always shown (phone menu), shown from computer width (auto), or icons only (the link keeps an aria-label). */
function label(mode: Mode) {
  return mode === "full" ? "" : mode === "auto" ? "hidden lg:block" : "hidden";
}
