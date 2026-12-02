// Driver badge: photo (mandatory), first name, agent code + QR, and only "compliant and verified".
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { agentUrl } from "./AgentCard";

interface Props { firstName: string; photoUrl: string; agentCode: string; compliant: boolean; verified: boolean }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export default function DriverBadgePrint({ firstName, photoUrl, agentCode, compliant, verified }: Props) {
  const [qr, setQr] = useState("");
  useEffect(() => { QRCode.toDataURL(agentUrl(agentCode), { width: 240, margin: 1 }).then(setQr).catch(() => setQr("")); }, [agentCode]);
  const ok = compliant && verified;

  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Badge MIYASHI ${esc(agentCode)}</title><style>
      @page{size:54mm 86mm;margin:0} body{margin:0;display:flex;justify-content:center;font-family:system-ui,sans-serif}
      .b{width:54mm;height:86mm;box-sizing:border-box;border-radius:3mm;overflow:hidden;background:#fff;border:.3mm solid #1a1a2e;text-align:center;display:flex;flex-direction:column}
      .h{background:#1a1a2e;color:#fff;padding:2.5mm 0;font-weight:800;letter-spacing:.6mm;font-size:3.6mm}
      .h small{display:block;font-weight:500;letter-spacing:.2mm;font-size:2.4mm;opacity:.8}
      .p{width:26mm;height:26mm;border-radius:50%;object-fit:cover;margin:3mm auto 1.5mm;border:.8mm solid #16a34a}
      .n{font-size:4.6mm;font-weight:800;color:#1a1a2e}
      .ok{margin:1.5mm auto;padding:1mm 2.5mm;border-radius:9mm;background:#dcfce7;color:#166534;font-weight:700;font-size:2.7mm;display:inline-block}
      .q{width:17mm;height:17mm;margin:1mm auto 0} .c{font-family:monospace;font-weight:800;font-size:3.6mm;letter-spacing:.8mm}
    </style></head><body><div class="b"><div class="h">MIYASHI<small>Livreur</small></div>
      <img class="p" src="${esc(photoUrl)}" alt=""><div class="n">${esc(firstName)}</div>
      ${ok ? '<div><span class="ok">✓ Conforme aux normes · Vérifié</span></div>' : ""}
      ${qr ? `<img class="q" src="${qr}" alt="">` : ""}<div class="c">${esc(agentCode)}</div></div>
      <script>window.onload=()=>{window.print()}</script></body></html>`);
    w.document.close();
  };

  return (
    <Card className="border-0 shadow-card">
      <CardContent className="flex flex-col items-center gap-4 p-5 sm:flex-row sm:items-start">
        <div className="w-56 shrink-0 overflow-hidden rounded-2xl border-2 border-[#1a1a2e] bg-white text-center text-[#1a1a2e] shadow-elevated">
          <div className="bg-[#1a1a2e] py-2 text-white"><p className="font-display text-lg font-extrabold tracking-[0.2em]">MIYASHI</p><p className="text-[10px] uppercase tracking-widest opacity-80">Livreur</p></div>
          <img src={photoUrl} alt={`Photo de ${firstName}`} className="mx-auto mt-4 h-28 w-28 rounded-full border-4 border-emerald-600 object-cover" />
          <p className="mt-2 text-xl font-extrabold">{firstName}</p>
          {ok && <p className="mx-auto mt-2 inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ Conforme aux normes · Vérifié</p>}
          {qr && <img src={qr} alt="QR de vérification" className="mx-auto mt-2 h-20 w-20" />}
          <p className="pb-3 font-mono text-base font-extrabold tracking-[0.3em]">{agentCode}</p>
        </div>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">Mon badge</p>
          <p>Portez-le à chaque course. Le vendeur ou le client peut scanner le QR : il voit votre photo et que vous êtes vérifié par MIYASHI.</p>
          {!ok && <p className="text-amber-700 dark:text-amber-300">La mention « Conforme · Vérifié » apparaît quand votre contrat est signé et votre identité validée.</p>}
          <Button onClick={print} className="mt-1"><Printer className="mr-2 h-4 w-4" />Imprimer le badge</Button>
        </div>
      </CardContent>
    </Card>
  );
}
