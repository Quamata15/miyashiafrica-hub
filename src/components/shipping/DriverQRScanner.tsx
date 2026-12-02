// Driver: scan the parcel QR (camera when the browser can, or the phone's camera app, or the code typed).
// Opens the parcel page: addresses for the assigned driver, and the pickup is recorded (countdown starts).
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera, QrCode } from "lucide-react";
import QrCamera, { canScanQr } from "@/components/delivery/QrCamera";

const tokenOf = (v: string) => (v.trim().match(/colis\/([0-9a-fA-F]{16,64})/)?.[1] ?? v.trim()).toLowerCase();

const DriverQRScanner = () => {
  const nav = useNavigate();
  const [token, setToken] = useState("");
  const [cam, setCam] = useState(false);

  return (
    <Card className="border-0 shadow-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2"><QrCode className="h-4 w-4 text-primary" />Scanner un colis</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {cam ? <QrCamera onCode={(v) => nav(`/colis/${tokenOf(v)}`)} onClose={() => setCam(false)} />
          : canScanQr() ? (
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
