// Availability of a rental vehicle over the next weeks: booked days, days blocked by the owner, free days.
import { T } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { mrpc, type BusyRange } from "@/lib/mobility";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function BusyCalendar({ vehicleId, days = 56, refresh = 0, selStart, selEnd, onDay }: {
  vehicleId: string;
  days?: number;
  refresh?: number;
  selStart?: string;
  selEnd?: string;
  onDay?: (day: string, busy: BusyRange | null) => void;
}) {
  const [busy, setBusy] = useState<BusyRange[]>([]);
  useEffect(() => {
    mrpc<BusyRange[]>("mobility_calendar", { p_vehicle: vehicleId, p_from: iso(new Date()), p_to: iso(new Date(Date.now() + days * 864e5)) })
      .then((r) => setBusy(r ?? [])).catch(() => setBusy([]));
  }, [vehicleId, days, refresh]);

  const cells = useMemo(() => {
    const out: { day: string; label: number; wd: number; hit: BusyRange | null }[] = [];
    const d = new Date(); d.setHours(12, 0, 0, 0);
    for (let i = 0; i < days; i++) {
      const day = iso(d);
      out.push({ day, label: d.getDate(), wd: (d.getDay() + 6) % 7, hit: busy.find((b) => b.start <= day && day <= b.end) ?? null });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }, [busy, days]);

  const s = selStart?.slice(0, 10), e = selEnd?.slice(0, 10);
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">
        {["L", "M", "M", "J", "V", "S", "D"].map((x, i) => <span key={i}>{x}</span>)}
        {Array.from({ length: cells[0]?.wd ?? 0 }).map((_, i) => <span key={`b${i}`} />)}
        {cells.map((c) => {
          const sel = s && e && s <= c.day && c.day <= e;
          const cls = c.hit ? (c.hit.type === "booked" ? "bg-destructive/20 text-destructive line-through" : "bg-muted text-muted-foreground line-through")
            : sel ? "bg-primary text-primary-foreground" : "bg-emerald-500/10 text-foreground";
          return (
            <button key={c.day} type="button" disabled={!onDay} onClick={() => onDay?.(c.day, c.hit)} title={c.hit ? (c.hit.type === "booked" ? "Réservé" : "Indisponible") : "Libre"}
              aria-label={`${c.day} ${c.hit ? (c.hit.type === "booked" ? "réservé" : "indisponible") : "libre"}`}
              className={`rounded py-1 text-xs ${cls} ${onDay ? "hover:ring-1 hover:ring-primary" : "cursor-default"}`}>{c.label}</button>
          );
        })}
      </div>
      <p className="mt-1 flex flex-wrap gap-3 text-[10px] text-muted-foreground">
        <span><span className="mr-1 inline-block h-2 w-2 rounded bg-emerald-500/40" /><T>Libre</T></span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded bg-destructive/40" /><T>Réservé</T></span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded bg-muted-foreground/40" /><T>Indisponible</T></span>
      </p>
    </div>
  );
}
