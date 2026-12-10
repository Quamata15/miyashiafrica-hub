// "Encaisser par QR" (#33) and printable shop poster (#24).
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Printer, QrCode } from "lucide-react";

export function useQr(text: string, width = 320) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(text, { margin: 1, width, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(null)); }, [text, width]);
  return src;
}

/** Opens a print window with a clean A5-style poster: title, QR, short instructions. */
export function printPoster({ title, subtitle, qr, footer }: { title: string; subtitle: string; qr: string; footer: string }) {
  const w = window.open("", "_blank", "width=600,height=800");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,Arial,sans-serif;text-align:center;padding:32px;color:#17151f}h1{font-size:30px;margin:0 0 6px}p{margin:4px 0}
.box{border:6px solid #e8a317;border-radius:24px;padding:28px;max-width:420px;margin:auto}img{width:300px;height:300px}.brand{font-weight:800;letter-spacing:2px;color:#b8790f}
.small{font-size:13px;color:#555}@media print{button{display:none}}</style></head><body><div class="box">
<p class="brand">MIYASHI</p><h1>${esc(title)}</h1><p>${esc(subtitle)}</p><img src="${qr}" alt="QR code"><p class="small">${esc(footer)}</p></div>
<p><button id="miyashi-print">Imprimer</button></p></body></html>`);
  w.document.close();
  w.document.getElementById("miyashi-print")?.addEventListener("click", () => w.print());
  w.onload = () => w.print();
}

export function MerchantQr({ userId, name }: { userId: string; name: string }) {
  const link = `${window.location.origin}/payer?m=${userId}`;
  const qr = useQr(link);
  if (!qr) return null;
  return (
    <div className="space-y-3 text-center">
      <img src={qr} alt="Mon QR d'encaissement" className="mx-auto h-56 w-56 rounded-xl border bg-white p-2" />
      <p className="text-sm text-muted-foreground">Le client scanne ce code avec son téléphone, voit votre nom et paie depuis son portefeuille. Vous recevez l'argent tout de suite.</p>
      <Button variant="outline" onClick={() => printPoster({ title: name, subtitle: "Payez ici avec MIYASHI", qr, footer: "Scannez avec l'appareil photo de votre téléphone · Paiement instantané depuis votre portefeuille" })}>
        <Printer className="mr-2 h-4 w-4" />Imprimer l'affiche
      </Button>
    </div>
  );
}

export function ShopQrPoster({ slug, name }: { slug: string; name: string }) {
  const link = `${window.location.origin}/b/${slug}`;
  const qr = useQr(link);
  return (
    <Button variant="outline" disabled={!qr} onClick={() => qr && printPoster({ title: name, subtitle: "Retrouvez notre boutique en ligne", qr, footer: `Scannez pour voir nos articles et commander · ${link.replace(/^https?:\/\//, "")}` })}>
      <QrCode className="mr-2 h-4 w-4" />Affiche QR de la boutique
    </Button>
  );
}
