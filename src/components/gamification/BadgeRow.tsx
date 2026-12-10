// Lot 16 · badges calculés par la base (ventes, avis, livraisons, académie, sécurité, identité).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type BadgeT = { key: string; label: string; icon: string };

export default function BadgeRow({ userId, className = "" }: { userId?: string; className?: string }) {
  const [badges, setBadges] = useState<BadgeT[]>([]);
  useEffect(() => {
    supabase.rpc("my_badges", userId ? { p_user: userId } : {}).then(({ data }) => setBadges((data as BadgeT[] | null) ?? []));
  }, [userId]);
  if (!badges.length) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`} aria-label="Badges">
      {badges.map((b) => <span key={b.key} className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-xs"><span aria-hidden>{b.icon}</span>{b.label}</span>)}
    </div>
  );
}
