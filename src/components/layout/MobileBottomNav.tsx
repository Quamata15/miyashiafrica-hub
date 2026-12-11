// Bottom bar on phones: five big buttons with a picture and one word, always at thumb reach.
// Made for people who do not read easily: the icon says it, the word confirms it.
// Visitor: home, market, search, parcels, sign in. Account: market first, then purchases, messages and the menu.
// Space holders get a « Publier » button listing only what their spaces allow (nothing for a simple account).
import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Home, LayoutGrid, Search, Package, User, Plus, ShoppingBag, MessageSquare, Menu, LayoutDashboard, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSpaces } from "@/hooks/useSpaces";
import { hasProSpace, publishActions } from "@/lib/publish";
import { useT } from "@/lib/i18n";

const HIDDEN = [/^\/admin/, /^\/checkout/, /^\/auth/, /^\/entretien/, /^\/caisse/, /^\/oauth/, /^\/reset-password/, /^\/recu\//, /^\/facture\//, /^\/invoice\//];

type Entry = { to?: string; icon: React.ElementType<{ className?: string; strokeWidth?: number }>; label: string; end?: boolean; big?: boolean; onClick?: () => void };

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const sp = useSpaces();
  const { t } = useT();
  const [publishing, setPublishing] = useState(false);
  if (HIDDEN.some((r) => r.test(pathname))) return null;

  const roles = sp.loading ? [] : (sp.roles as string[]);
  const actions = publishActions(roles);
  const pro = hasProSpace(roles) || sp.isAdmin;
  const openMenu = () => window.dispatchEvent(new Event("miyashi:open-menu"));

  const items: Entry[] = !user
    ? [
        { to: "/", icon: Home, label: t("Accueil"), end: true },
        { to: "/marche", icon: LayoutGrid, label: t("Marché") },
        { to: "/recherche", icon: Search, label: t("Chercher") },
        { to: "/expedier", icon: Package, label: t("Colis") },
        { to: "/auth", icon: User, label: t("Entrer") },
      ]
    : actions.length
      ? [
          { to: "/marche", icon: LayoutGrid, label: t("Marché") },
          { to: "/recherche", icon: Search, label: t("Chercher") },
          actions.length === 1 ? { to: actions[0].href, icon: Plus, label: t("Publier"), big: true } : { icon: Plus, label: t("Publier"), big: true, onClick: () => setPublishing(true) },
          { to: "/dashboard", icon: LayoutDashboard, label: t("Mon espace") },
          { icon: Menu, label: t("Menu"), onClick: openMenu },
        ]
      : [
          { to: "/marche", icon: LayoutGrid, label: t("Marché") },
          { to: "/recherche", icon: Search, label: t("Chercher") },
          pro ? { to: "/dashboard", icon: LayoutDashboard, label: t("Mon espace") } : { to: "/dashboard", icon: ShoppingBag, label: t("Mes achats") },
          { to: "/messages", icon: MessageSquare, label: t("Messages") },
          { icon: Menu, label: t("Menu"), onClick: openMenu },
        ];

  const inner = (Icon: Entry["icon"], label: string, big?: boolean, isActive = false) => (
    <>
      {big ? (
        <span className="-mt-6 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-primary to-amber-600 text-primary-foreground shadow-elevated ring-4 ring-background">
          <Icon className="h-7 w-7" strokeWidth={2.5} />
        </span>
      ) : (
        <span className={`grid h-8 w-12 place-items-center rounded-full transition ${isActive ? "bg-primary/15" : ""}`}><Icon className="h-6 w-6" /></span>
      )}
      <span className="leading-none">{label}</span>
    </>
  );
  const cls = (active: boolean) => `relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${active ? "text-primary" : "text-muted-foreground active:text-foreground"}`;

  return (
    <>
      {publishing && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={t("Publier")}>
          <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("Fermer")} onClick={() => setPublishing(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-6">
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-lg font-bold">{t("Publier")}</p>
              <button type="button" onClick={() => setPublishing(false)} className="rounded-full p-2 hover:bg-muted" aria-label={t("Fermer")}><X className="h-5 w-5" /></button>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {actions.map((a) => (
                <li key={a.role}>
                  <Link to={a.href} onClick={() => setPublishing(false)} className="flex h-full items-center gap-3 rounded-2xl border p-3 active:bg-muted">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-xl" aria-hidden>{a.emoji}</span>
                    <span className="min-w-0"><span className="block text-sm font-semibold">{t(a.label)}</span><span className="block text-xs text-muted-foreground">{t(a.hint)}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <nav aria-label="Navigation principale" data-bottom-nav
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-foreground/10 bg-background/95 backdrop-blur-lg md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
          {items.map(({ to, icon, label, end, big, onClick }) => (
            <li key={label} className="flex">
              {to ? (
                <NavLink to={to} end={end} className={({ isActive }) => cls(isActive)}>{({ isActive }) => inner(icon, label, big, isActive)}</NavLink>
              ) : (
                <button type="button" onClick={onClick} className={cls(false)}>{inner(icon, label, big)}</button>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
