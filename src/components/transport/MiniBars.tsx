// Small bar chart without a chart library: one bar per period, value on hover and for screen readers.
import { fcfa } from "@/lib/prefs";

export default function MiniBars({ data, label }: { data: { key: string; short: string; value: number; second?: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.second ?? 0)));
  return (
    <figure aria-label={label}>
      <div className="flex h-28 items-end gap-1">
        {data.map((d) => (
          <div key={d.key} className="flex h-full flex-1 flex-col justify-end gap-0.5" title={`${d.short} : ${fcfa(d.value)}${d.second ? ` · dépenses ${fcfa(d.second)}` : ""}`}>
            <div className="flex flex-1 items-end gap-0.5">
              <div className="w-full rounded-t bg-primary/80" style={{ height: `${Math.max(d.value > 0 ? 4 : 0, (Math.max(d.value, 0) / max) * 100)}%` }} />
              {d.second !== undefined && <div className="w-full rounded-t bg-amber-400/80" style={{ height: `${(d.second / max) * 100}%` }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-muted-foreground">
        {data.map((d) => <span key={d.key} className="flex-1 truncate text-center">{d.short}</span>)}
      </div>
      <figcaption className="sr-only">{data.map((d) => `${d.short} ${fcfa(d.value)}`).join(", ")}</figcaption>
    </figure>
  );
}
