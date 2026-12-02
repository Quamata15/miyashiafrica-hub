// Bottom bar on phones: five big buttons with a picture and one word, always at thumb reach.
// Made for people who do not read easily: the icon says it, the word confirms it.
import { NavLink, useLocation } from "react-router-dom";
import { Home, Store, Plus, Package, User } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/lib/i18n";

const HIDDEN = [/^\/admin/, /^\/checkout/, /^\/auth/, /^\/entretien/, /^\/caisse/, /^\/oauth/, /^\/reset-password/, /^\/recu\//, /^\/facture\//, /^\/invoice\//];

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { t } = useT();
  if (HIDDEN.some((r) => r.test(pathname))) return null;

  const items = [
    { to: "/", icon: Home, label: t("Accueil"), end: true },
    { to: "/marketplace", icon: Store, label: t("Acheter") },
    { to: "/create", icon: Plus, label: t("Vendre"), big: true },
    { to: "/expedier", icon: Package, label: t("Colis") },
    { to: user ? "/dashboard" : "/auth", icon: User, label: user ? t("Mon espace") : t("Entrer") },
  ];

  return (
    <nav aria-label="Navigation principale" data-bottom-nav
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-foreground/10 bg-background/95 backdrop-blur-lg md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {items.map(({ to, icon: Icon, label, end, big }) => (
          <li key={label} className="flex">
            <NavLink to={to} end={end}
              className={({ isActive }) => `relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${isActive ? "text-primary" : "text-muted-foreground active:text-foreground"}`}>
              {({ isActive }) => (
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
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
