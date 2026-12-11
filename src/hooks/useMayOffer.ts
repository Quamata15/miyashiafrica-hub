// Who may see a « become … / publish … » button for a space:
// visitors (they discover what MIYASHI offers), holders of that space, and holders of another space whose
// rules allow adding this one (compatible, under the limit). A simple account sees none: it adds a space first
// from « Gérer mes espaces ». A freelance never sees recruiting, a seller never sees courier work, and so on.
import { useAuth } from "@/hooks/useAuth";
import { useSpaces, type ProRole } from "@/hooks/useSpaces";
import { hasProSpace } from "@/lib/publish";

export function useMayOffer() {
  const { user } = useAuth();
  const sp = useSpaces();
  return (role: ProRole) => {
    if (!user || user.is_anonymous) return true;
    if (sp.loading) return false;
    if (sp.isAdmin || sp.has(role)) return true;
    if (!hasProSpace(sp.roles)) return false;
    return !!sp.option(role)?.available;
  };
}
