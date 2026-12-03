// Who is coming: the driver's photo, first name and the two MIYASHI checks. Never his contact details.
import { BadgeCheck, ShieldCheck, Star, UserRound } from "lucide-react";
import type { DriverInfo } from "@/lib/delivery";

export default function DriverCard({ info, extra }: { info: DriverInfo; extra?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-foreground/10 bg-card p-3">
      {info.photo_url
        ? <img loading="lazy" decoding="async" src={info.photo_url} alt={`Photo de ${info.first_name}`} className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-primary/30" />
        : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted"><UserRound className="h-7 w-7 text-muted-foreground" /></span>}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{info.first_name} <span className="text-xs font-normal capitalize text-muted-foreground">· {info.vehicle ?? "moto"}</span></p>
        <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
          {info.compliant && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300"><ShieldCheck className="h-3 w-3" />Conforme aux normes</span>}
          {info.verified && <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-medium text-sky-700 dark:text-sky-300"><BadgeCheck className="h-3 w-3" />Vérifié</span>}
          {Number(info.rating) > 0 && <span className="inline-flex items-center gap-1 text-muted-foreground"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{Number(info.rating).toFixed(1)}</span>}
        </div>
      </div>
      {extra}
    </div>
  );
}
