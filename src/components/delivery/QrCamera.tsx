// Camera QR reader (BarcodeDetector). Calls onCode once with the raw value, then stops.
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
export const canScanQr = () => typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

export default function QrCamera({ onCode, onClose }: { onCode: (v: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode); cb.current = onCode;
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    let stream: MediaStream | null = null; let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current || stop) return;
        video.current.srcObject = stream; await video.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const det = new Ctor({ formats: ["qr_code"] });
        while (!stop) {
          const codes = await det.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) { stop = true; cb.current(codes[0].rawValue); return; }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch { close.current(); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video ref={video} className="h-56 w-full object-cover" muted playsInline />
      <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-white/70" />
      <Button size="icon" variant="secondary" className="absolute right-2 top-2" onClick={onClose} aria-label="Fermer la caméra"><X className="h-4 w-4" /></Button>
    </div>
  );
}
