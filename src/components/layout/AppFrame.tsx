// Chooses the frame: signed-in users get the app console (side menu, top bar, quick search);
// visitors and full-page screens (payment, printing, live interview, admin) keep the site layout.
import { lazy, Suspense, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Skeleton } from "@/components/ui/skeleton";
import { useInShell } from "./shell-context";

const UserShell = lazy(() => import("./AppShell"));

const FULLSCREEN = [/^\/admin/, /^\/auth/, /^\/oauth/, /^\/checkout/, /^\/caisse/, /^\/entretien/, /^\/recu\//, /^\/facture\//, /^\/invoice\//, /^\/devis\//,
  /^\/reset-password/, /^\/colis\//, /^\/suivi\//, /^\/suivi-trajet\//, /^\/livreur\//];

export function AppFrame({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const full = FULLSCREEN.some((r) => r.test(pathname));
  // Wait for the session (read from the phone, a few milliseconds) so the page is not drawn twice.
  if (loading && !full) return <LoadingSpinner />;
  if (!user || full) return <>{children}</>;
  return <Suspense fallback={<LoadingSpinner />}><UserShell>{children}</UserShell></Suspense>;
}

/** While a page loads: a light skeleton inside the console (menus stay put), the full spinner elsewhere. */
export function RouteFallback() {
  if (!useInShell()) return <LoadingSpinner />;
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Chargement">
      <Skeleton className="h-28 rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-3"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-24 rounded-2xl" /></div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
