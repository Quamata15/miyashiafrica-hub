// Lot 16 · carte « statut WhatsApp » 1080×1920 : photo, nom, prix et QR vers la fiche produit.
// Générée dans le navigateur (canvas), partagée par le menu de partage du téléphone ou téléchargée.
import { useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { fcfa } from "@/lib/prefs";

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src;
});

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/); const lines: string[] = []; let cur = "";
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

export async function buildStatusCard(p: { title: string; price: number; image?: string | null; url: string; shop?: string | null }) {
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 1920); g.addColorStop(0, "#1a0f05"); g.addColorStop(1, "#4a2a0a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
  if (p.image) {
    try {
      const img = await loadImg(p.image);
      const s = Math.max(960 / img.width, 1080 / img.height);
      ctx.save(); ctx.beginPath(); ctx.roundRect(60, 160, 960, 1080, 48); ctx.clip();
      ctx.drawImage(img, 60 + (960 - img.width * s) / 2, 160 + (1080 - img.height * s) / 2, img.width * s, img.height * s); ctx.restore();
    } catch { /* image from a host without CORS: card without photo */ }
  }
  ctx.fillStyle = "#f5a524"; ctx.font = "bold 56px system-ui, sans-serif"; ctx.fillText("MIYASHI", 60, 110);
  ctx.fillStyle = "#fff"; ctx.font = "bold 64px system-ui, sans-serif";
  wrap(ctx, p.title, 960).forEach((l, i) => ctx.fillText(l, 60, 1340 + i * 76));
  ctx.fillStyle = "#f5a524"; ctx.font = "bold 96px system-ui, sans-serif"; ctx.fillText(fcfa(p.price), 60, 1640);
  if (p.shop) { ctx.fillStyle = "#e8dccb"; ctx.font = "40px system-ui, sans-serif"; ctx.fillText(p.shop, 60, 1710); }
  const qr = await loadImg(await QRCode.toDataURL(p.url, { margin: 1, width: 300 }));
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(740, 1540, 280, 280, 24); ctx.fill(); ctx.drawImage(qr, 750, 1550, 260, 260);
  ctx.fillStyle = "#e8dccb"; ctx.font = "32px system-ui, sans-serif"; ctx.fillText("Payez dans l'app · jamais en espèces", 60, 1840);
  return await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
}

export default function StatusCardButton(props: { title: string; price: number; image?: string | null; url: string; shop?: string | null }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const blob = await buildStatusCard(props);
      const file = new File([blob], "miyashi-statut.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: `${props.title} · ${props.url}` });
      else {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast.success("Image téléchargée : publiez-la en statut WhatsApp.");
      }
    } catch (e) { if ((e as Error).name !== "AbortError") toast.error("Impossible de créer l'image."); } finally { setBusy(false); }
  };
  return <Button variant="ghost" size="sm" onClick={go} disabled={busy}><Smartphone className="mr-1 h-4 w-4" />{busy ? "…" : "Image pour statut"}</Button>;
}
