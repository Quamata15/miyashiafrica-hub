// Driver: scan the parcel QR (camera when the browser can, or the phone's camera app, or the code typed).
// Opens the parcel page, which shows the addresses to the assigned driver.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera, QrCode, X } from "lucide-react";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
const tokenOf = (v: string) => (v.trim().match(/colis\/([0-9a-fA-F]{16,64})/)?.[1] ?? v.trim()).toLowerCase();

const DriverQRScanner = () => {
  const nav = useNavigate();
  const [token, setToken] = useState("");
  const [cam, setCam] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const canDetect = typeof window !== "undefined" && "BarcodeDetector" in window;

  useEffect(() => {
    if (!cam) return;
    let stream: MediaStream | null = null; let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const det = new Ctor({ formats: ["qr_code"] });
        while (!stop) {
          const codes = await det.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) { nav(`/colis/${tokenOf(codes[0].rawValue)}`); return; }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch { setCam(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [cam, nav]);

  return (
    <Card className="border-0 shadow-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2"><QrCode className="h-4 w-4 text-primary" />Scanner un colis</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {cam ? (
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} className="h-56 w-full object-cover" muted playsInline />
            <Button size="icon" variant="secondary" className="absolute right-2 top-2" onClick={() => setCam(false)} aria-label="Fermer la caméra"><X className="h-4 w-4" /></Button>
          </div>
        ) : canDetect ? (
          <Button className="w-full" onClick={() => setCam(true)}><Camera className="mr-2 h-4 w-4" />Scanner avec la caméra</Button>
        ) : (
          <p className="text-xs text-muted-foreground">Ouvrez l'appareil photo de votre téléphone et visez le QR code du colis : la page du colis s'ouvre avec les adresses.</p>
        )}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (token.trim()) nav(`/colis/${tokenOf(token)}`); }}>
          <Input placeholder="Ou collez le lien / le code du colis" value={token} onChange={(e) => setToken(e.target.value)} className="text-sm" />
          <Button type="submit" size="sm" variant="outline" disabled={!token.trim()}>Ouvrir</Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default DriverQRScanner;
