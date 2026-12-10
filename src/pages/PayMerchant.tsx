// QR payment to a merchant (#33): scan the merchant's QR (or open its link), check the name, pay from the wallet.
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStepUp } from "@/components/security/StepUp";
import { secError } from "@/lib/security";
import { feedback } from "@/lib/display";
import { toast } from "sonner";
import { BadgeCheck, CheckCircle2, Loader2, ScanLine } from "lucide-react";
import { TrustBadge } from "@/components/trust/TrustBits";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
type Merchant = { name: string | null; avatar: string | null; verified: boolean; shop: string | null };
type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Camera scanner using the browser's BarcodeDetector; returns null when the phone has none (use the phone camera app instead). */
export function QrScanner({ onCode }: { onCode: (text: string) => void }) {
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
  if (state === "unsupported") return <p className="text-xs text-muted-foreground">Astuce : scannez le QR avec l'appareil photo de votre téléphone, il ouvre directement cette page.</p>;
  return state === "on"
    ? <div className="space-y-2"><video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline /><Button variant="outline" className="w-full" onClick={() => setState("idle")}>Arrêter</Button></div>
    : <Button variant="outline" className="w-full" onClick={() => setState("on")}><ScanLine className="mr-2 h-4 w-4" />Scanner un code</Button>;
}

export default function PayMerchant() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const merchantId = params.get("m") ?? "";
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [amount, setAmount] = useState(params.get("a") ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; amount: number } | null>(null);
  const { ask, dialog } = useStepUp();

  useEffect(() => {
    setMerchant(null);
    if (!UUID.test(merchantId)) return;
    supabase.rpc("merchant_card", { p_merchant: merchantId }).then(({ data }) => setMerchant((data as Merchant) ?? null));
  }, [merchantId]);

  const onCode = (text: string) => {
    const id = text.match(UUID)?.[0];
    if (!id) return toast.error("Ce code n'est pas un QR de paiement MIYASHI");
    setParams({ m: id });
  };
  const pay = async () => {
    const n = Number(amount.replace(/\s/g, ""));
    if (!(n >= 100)) return toast.error("Montant minimum : 100 F");
    setBusy(true);
    const call = () => supabase.rpc("wallet_pay_merchant", { p_merchant: merchantId, p_amount: n, p_note: note || undefined });
    let { data, error } = await call();
    if (error && secError(error).code === "SEC_REAUTH" && (await ask())) ({ data, error } = await call());
    setBusy(false);
    feedback(!error);
    if (error) return toast.error(secError(error).text);
    setDone(data as { ref: string; amount: number });
  };

  return (
    <PageShell title="Payer un marchand" description="Scannez le QR du commerçant et payez avec votre portefeuille MIYASHI.">
      <div className="mx-auto max-w-md space-y-4">
        {done ? (
          <Card><CardContent className="space-y-3 p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
            <p className="font-display text-2xl font-bold">{Math.round(done.amount).toLocaleString("fr-FR")} F payés</p>
            <p className="text-sm text-muted-foreground">à {merchant?.shop || merchant?.name} · réf. {done.ref.slice(0, 8).toUpperCase()}</p>
            <p className="text-xs text-muted-foreground">Montrez cet écran au commerçant : il a reçu une notification.</p>
            <Button asChild variant="outline"><Link to="/wallet">Retour au portefeuille</Link></Button>
          </CardContent></Card>
        ) : !merchantId ? (
          <Card><CardContent className="space-y-3 p-5"><QrScanner onCode={onCode} /></CardContent></Card>
        ) : !merchant ? (
          <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">{UUID.test(merchantId) ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : "QR code invalide."}</CardContent></Card>
        ) : (
          <Card><CardContent className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              {merchant.avatar ? <img src={merchant.avatar} alt="" className="h-12 w-12 rounded-full object-cover" /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-primary/15 font-bold text-primary">{(merchant.shop || merchant.name || "?").slice(0, 1)}</span>}
              <div className="min-w-0">
                <p className="truncate font-semibold">{merchant.shop || merchant.name}{merchant.verified && <BadgeCheck className="ml-1 inline h-4 w-4 text-primary" />}</p>
                {merchant.shop && merchant.name && <p className="text-xs text-muted-foreground">{merchant.name}</p>}
                <TrustBadge userId={merchantId} />
              </div>
            </div>
            <p className="rounded-lg bg-amber-500/10 p-2 text-xs">Vérifiez que ce nom correspond bien au commerçant devant vous avant de payer.</p>
            {!user ? <Button asChild className="w-full"><Link to={`/auth?next=${encodeURIComponent(`/payer?m=${merchantId}`)}`}>Se connecter pour payer</Link></Button> : (<>
              <div><Label htmlFor="amt">Montant (FCFA)</Label><Input id="amt" inputMode="numeric" className="mt-1 h-14 text-2xl font-bold" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} placeholder="0" /></div>
              <div><Label htmlFor="note">Motif (facultatif)</Label><Input id="note" className="mt-1" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. 2 kg de riz" /></div>
              <Button className="h-12 w-full text-base" disabled={busy || !amount} onClick={pay}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : `Payer ${amount ? Number(amount).toLocaleString("fr-FR") + " F" : ""}`}</Button>
            </>)}
            <button type="button" className="w-full text-xs text-muted-foreground underline" onClick={() => setParams({})}>Scanner un autre code</button>
          </CardContent></Card>
        )}
        {dialog}
      </div>
    </PageShell>
  );
}
