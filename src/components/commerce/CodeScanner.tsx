// Camera code scanner (QR + product barcodes) built on the browser's BarcodeDetector, no external service.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ScanLine } from "lucide-react";

type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Camera scanner using the browser's BarcodeDetector; returns null when the phone has none (use the phone camera app instead). */
export function QrScanner({ onCode, label = "Scanner un code", hint = "Astuce : scannez le QR avec l'appareil photo de votre téléphone, il ouvre directement cette page." }: { onCode: (text: string) => void; label?: string; hint?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"idle" | "on" | "unsupported">(() => ("BarcodeDetector" in window ? "idle" : "unsupported"));
  useEffect(() => {
    if (state !== "on") return;
    let stream: MediaStream | null = null; let timer = 0; let stop = false;
    const Detector = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    const det = new Detector({ formats: ["qr_code", "ean_13", "ean_8", "code_128", "upc_a"] });
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then((s) => {
      stream = s; if (!video.current) return;
      video.current.srcObject = s; video.current.play();
      const tick = async () => {
        if (stop || !video.current) return;
        try { const r = await det.detect(video.current); if (r[0]?.rawValue) { onCode(r[0].rawValue); setState("idle"); return; } } catch { /* frame not ready */ }
        timer = window.setTimeout(tick, 250);
      };
      tick();
    }).catch(() => { toast.error("Caméra refusée"); setState("idle"); });
    return () => { stop = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [state, onCode]);
  if (state === "unsupported") return <p className="text-xs text-muted-foreground">{hint}</p>;
  return state === "on"
    ? <div className="space-y-2"><video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline /><Button variant="outline" className="w-full" onClick={() => setState("idle")}>Arrêter</Button></div>
    : <Button variant="outline" className="w-full" onClick={() => setState("on")}><ScanLine className="mr-2 h-4 w-4" />{label}</Button>;
}

