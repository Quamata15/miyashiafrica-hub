// MIYASHI member badge for every user. The photo is optional (drivers have their own badge, photo mandatory).
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BadgeCheck, Printer, UserRound } from "lucide-react";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export default function MemberBadge({ name, photoUrl, verified, since, roles, photoInputId }: {
  name: string; photoUrl?: string | null; verified: boolean; since?: string | null; roles: string[]; photoInputId?: string;
}) {
  const year = since ? new Date(since).getFullYear() : null;
  const subtitle = `${roles.join(" · ") || "Membre"}${year ? ` · depuis ${year}` : ""}`;
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Badge MIYASHI</title><style>
      @page{size:86mm 54mm;margin:0} body{margin:0;display:flex;justify-content:center;font-family:system-ui,sans-serif}
      .b{width:86mm;height:54mm;box-sizing:border-box;border:.3mm solid #1a1a2e;border-radius:3mm;display:flex;overflow:hidden}
      .l{background:#1a1a2e;color:#fff;width:12mm;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:800;letter-spacing:1mm}
      .r{flex:1;display:flex;align-items:center;gap:3mm;padding:3mm} .p{width:24mm;height:24mm;border-radius:50%;object-fit:cover}
      .n{font-weight:800;font-size:4.6mm} .s{font-size:2.8mm;color:#555;margin-top:1mm} .v{color:#166534;font-weight:700;font-size:2.8mm;margin-top:1.5mm}
    </style></head><body><div class="b"><div class="l">MIYASHI</div><div class="r">
      ${photoUrl ? `<img class="p" src="${esc(photoUrl)}" alt="">` : ""}
      <div><div class="n">${esc(name)}</div><div class="s">${esc(subtitle)}</div>
      ${verified ? '<div class="v">✓ Identité vérifiée</div>' : ""}</div></div></div>
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };
  return (
    <Card className="border-0 shadow-card">
      <CardContent className="flex flex-wrap items-center gap-4 p-4">
        <div className="flex w-full max-w-sm overflow-hidden rounded-xl border-2 border-[#1a1a2e] bg-white text-[#1a1a2e]">
          <div className="flex w-10 rotate-180 items-center justify-center bg-[#1a1a2e] text-xs font-extrabold tracking-[0.3em] text-white [writing-mode:vertical-rl]">MIYASHI</div>
          <div className="flex flex-1 items-center gap-3 p-3">
            {photoUrl ? <img src={photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover" />
              : <label htmlFor={photoInputId} className="flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-100" title="Ajouter une photo (facultatif)"><UserRound className="h-7 w-7 text-slate-400" /></label>}
            <div className="min-w-0">
              <p className="truncate font-extrabold">{name}</p>
              <p className="text-xs text-slate-500">{subtitle}</p>
              {verified && <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" />Identité vérifiée</p>}
            </div>
          </div>
        </div>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p><b className="text-foreground">Mon badge MIYASHI.</b> La photo est facultative{photoUrl ? "." : " : touchez le rond pour en ajouter une."}</p>
          <Button size="sm" variant="outline" onClick={print}><Printer className="mr-1.5 h-4 w-4" />Imprimer</Button>
        </div>
      </CardContent>
    </Card>
  );
}
