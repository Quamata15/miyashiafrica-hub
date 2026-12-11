// Header of a customised public page (restaurant or agency) and its announcement band.
// Used by the public pages and by the studio's live preview, so what the owner sees is what customers get.
import type { ReactNode } from "react";
import { Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { patternStyle, type PageCfg } from "@/lib/pageThemes";

type Props = { cfg: PageCfg | null | undefined; title: string; subtitle?: string; logo?: string | null; cover?: string | null; badges?: ReactNode; compact?: boolean };

export function PageHero({ cfg, title, subtitle, logo, cover, badges, compact }: Props) {
  const hero = cfg?.hero ?? (cover ? "cover" : "minimal");
  const tagline = cfg?.tagline;
  const H = compact ? "p" : "h1";
  const h = compact ? "min-h-[120px]" : "min-h-[200px] sm:min-h-[260px]";
  const Name = (
    <div className="flex items-end gap-3">
      {logo && <img src={logo} alt="" className={cn("shrink-0 rounded-2xl border-2 border-white/80 object-cover shadow-lg", compact ? "h-10 w-10" : "h-16 w-16 sm:h-20 sm:w-20")} />}
      <div className="min-w-0">
        <H className={cn("font-display font-bold leading-tight text-white drop-shadow", compact ? "text-base" : "text-2xl sm:text-4xl")}>{title}</H>
        {tagline && <p className={cn("text-white/90", compact ? "text-[11px]" : "mt-1 text-sm sm:text-lg")}>{tagline}</p>}
        {subtitle && <p className={cn("text-white/75", compact ? "text-[10px]" : "text-xs sm:text-sm")}>{subtitle}</p>}
      </div>
    </div>
  );

  if (hero === "split") {
    return (
      <div className={cn("grid overflow-hidden rounded-3xl sm:grid-cols-2", h)}>
        <div className="relative flex flex-col justify-end gap-2 p-4 sm:p-6" style={patternStyle(cfg)}>
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/35 to-black/10" aria-hidden />
          <div className="relative space-y-2">{Name}{badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}</div>
        </div>
        {cover ? <img src={cover} alt="" className={cn("hidden h-full w-full object-cover sm:block", h)} /> : <div className="hidden sm:block" style={patternStyle(cfg)} />}
      </div>
    );
  }
  if (hero === "minimal") {
    return (
      <div className="overflow-hidden rounded-3xl border bg-card">
        <div className={compact ? "h-3" : "h-5"} style={patternStyle(cfg)} aria-hidden />
        <div className={cn("flex flex-wrap items-end gap-3", compact ? "p-2" : "p-4 sm:p-5")}>
          {logo && <img src={logo} alt="" className={cn("rounded-2xl object-cover", compact ? "h-10 w-10" : "h-16 w-16")} />}
          <div className="min-w-0 flex-1">
            <H className={cn("font-display font-bold", compact ? "text-base" : "text-2xl sm:text-3xl")}>{title}</H>
            {tagline && <p className={cn("text-primary", compact ? "text-[11px]" : "text-sm sm:text-base")}>{tagline}</p>}
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("relative flex items-end overflow-hidden rounded-3xl p-4 sm:p-6", h)} style={cover ? undefined : patternStyle(cfg)}>
      {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 h-1.5" style={patternStyle(cfg)} aria-hidden />
      <div className="relative w-full space-y-2">{Name}{badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}</div>
    </div>
  );
}

/** Scrolling band with the owner's announcement (stops for people who prefer less motion). */
export function AnnouncementBand({ text, compact }: { text?: string; compact?: boolean }) {
  if (!text) return null;
  return (
    <div className={cn("flex items-center gap-2 overflow-hidden rounded-2xl bg-primary text-primary-foreground", compact ? "px-2 py-1 text-[10px]" : "px-3 py-2 text-sm")} role="note">
      <Megaphone className={cn("shrink-0", compact ? "h-3 w-3" : "h-4 w-4")} aria-hidden />
      <div className="min-w-0 flex-1 overflow-hidden">
        <p className="sr-only">{text}</p>
        <div className="pg-marquee flex w-max gap-12 whitespace-nowrap font-medium" aria-hidden><span>{text}</span><span>{text}</span></div>
      </div>
    </div>
  );
}
