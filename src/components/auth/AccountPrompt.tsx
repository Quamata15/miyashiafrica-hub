// A visitor opening a shared link (product, shop, restaurant, listing, profile…) is invited to create their own
// account. Each account is personal: a link never opens the sender's account (sign-in links are PKCE codes bound to
// the device that asked for them), so the person who receives it signs in, or signs up, as themselves.
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { UserPlus, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const SHARED = /^\/(product|service|b|boutique|user|restaurant|immobilier\/annonce|immobilier\/agence)\/[^/]+/;
const SEEN = "miyashi_account_prompt";

export default function AccountPrompt() {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const guest = !user || user.is_anonymous;
  const shared = SHARED.test(pathname);

  useEffect(() => {
    if (loading || !guest || !shared) { setOpen(false); return; }
    let seen = false;
    try { seen = sessionStorage.getItem(SEEN) === "1"; } catch { /* private mode: show once per page */ }
    if (seen) return;
    const t = window.setTimeout(() => setOpen(true), 2500);
    return () => window.clearTimeout(t);
  }, [loading, guest, shared, pathname]);

  if (!open) return null;
  const next = encodeURIComponent(pathname + search);
  const close = () => { setOpen(false); try { sessionStorage.setItem(SEEN, "1"); } catch { /* ignore */ } };

  return (
    <div role="dialog" aria-modal="false" aria-labelledby="account-prompt-title"
      className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[60] mx-auto w-[min(100%-1.5rem,28rem)] rounded-2xl border bg-background p-4 shadow-2xl md:bottom-6 animate-in slide-in-from-bottom-4">
      <button onClick={close} aria-label="Fermer" className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
      <div className="flex gap-3 pr-6">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><UserPlus className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p id="account-prompt-title" className="font-semibold leading-tight">Créez votre compte personnel</p>
          <p className="mt-1 text-sm text-muted-foreground">
            On vous a partagé ce lien ? Pour commander, payer ou réserver, utilisez votre propre compte. Chacun n'accède qu'à son compte et à ses données.
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link to={`/auth?mode=signup&next=${next}`} onClick={close} className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground">Créer mon compte</Link>
        <Link to={`/auth?next=${next}`} onClick={close} className="inline-flex h-10 items-center justify-center rounded-lg border px-3 text-sm font-medium">J'ai déjà un compte</Link>
      </div>
      <button onClick={close} className="mt-2 w-full text-center text-xs text-muted-foreground underline-offset-2 hover:underline">Plus tard, je regarde d'abord</button>
    </div>
  );
}
