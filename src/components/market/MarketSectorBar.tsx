// One row of sector chips on top of every universe page: the whole market is always one tap away.
import { Link, useLocation } from "react-router-dom";
import { LayoutGrid } from "lucide-react";
import { SECTORS, sectorOf } from "@/lib/market";
import { cn } from "@/lib/utils";

export default function MarketSectorBar({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const current = sectorOf(pathname)?.key;
  const chip = "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors";
  return (
    <nav aria-label="Secteurs du marché" className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-none", className)}>
      <Link to="/marche" className={cn(chip, pathname === "/marche" ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
        <LayoutGrid className="h-4 w-4" />Tout le marché
      </Link>
      {SECTORS.map((s) => (
        <Link key={s.key} to={s.href} aria-current={current === s.key ? "page" : undefined}
          className={cn(chip, current === s.key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
          <s.icon className="h-4 w-4" />{s.short}
        </Link>
      ))}
    </nav>
  );
}
