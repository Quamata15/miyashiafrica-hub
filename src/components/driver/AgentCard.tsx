// The driver's agent code: shown to the seller / sender at the pickup (typed, or the QR scanned).
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Card, CardContent } from "@/components/ui/card";
import { IdCard } from "lucide-react";

export const agentUrl = (code: string) => `${window.location.origin}/livreur/${code}`;

export default function AgentCard({ code }: { code: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => { QRCode.toDataURL(agentUrl(code), { width: 220, margin: 1 }).then(setQr).catch(() => setQr("")); }, [code]);
  return (
    <Card className="border-primary/30">
      <CardContent className="flex items-center gap-4 p-4">
        {qr && <img loading="lazy" decoding="async" src={qr} alt="QR de mon code agent" className="h-24 w-24 shrink-0 rounded-lg bg-white p-1" />}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground"><IdCard className="h-3.5 w-3.5" />Mon code agent</p>
          <p className="font-mono text-3xl font-bold tracking-[0.25em]">{code}</p>
          <p className="text-xs text-muted-foreground">Au retrait, le vendeur ou l'expéditeur le saisit (ou scanne ce QR) : vous recevez le QR du colis et le compte à rebours démarre.</p>
        </div>
      </CardContent>
    </Card>
  );
}
