// Second step of a phone sign-up or code sign-in: enter the code received by SMS (or tap the link in it).
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, MessageSquareText } from "lucide-react";

type Props = {
  phone: string;
  /** "signup": code from a phone sign-up (resent with auth.resend); "login": code sign-in (resent with signInWithOtp). */
  purpose: "signup" | "login" | "phone_change";
  channel?: "sms" | "whatsapp" | null;
  onVerified: () => void;
  onBack?: () => void;
};

export default function PhoneCodeStep({ phone, purpose, channel, onVerified, onBack }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(60);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.verifyOtp({ phone, token: code.trim(), type: purpose === "phone_change" ? "phone_change" : "sms" });
    setBusy(false);
    if (error) return setError(/expired|invalid/i.test(error.message) ? "Code incorrect ou expiré. Vérifiez-le ou demandez-en un nouveau." : error.message);
    onVerified();
  };

  const resend = async () => {
    setError(null); setWait(60);
    const { error } = purpose === "login"
      ? await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } })
      : await supabase.auth.resend({ type: purpose === "phone_change" ? "phone_change" : "sms", phone });
    if (error) setError(error.message);
  };

  const via = channel === "whatsapp" ? "WhatsApp" : "SMS";
  return (
    <form onSubmit={verify} className="space-y-3">
      <div className="flex items-start gap-3 rounded-xl bg-primary/10 p-3 text-sm">
        <MessageSquareText className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <p>Nous avons envoyé un code par {via} au <b>{phone}</b>. Saisissez-le ci-dessous, ou touchez simplement le lien reçu.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="otp-code">Code de vérification</Label>
        <Input id="otp-code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{4,8}" maxLength={8} placeholder="123456"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required className="text-center text-lg tracking-[0.4em] font-mono" />
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="w-full h-11 bg-gradient-hero text-base" disabled={busy || code.length < 4}>
        {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Vérification...</> : "Vérifier"}
      </Button>
      <div className="flex items-center justify-between text-xs">
        {onBack ? <button type="button" onClick={onBack} className="text-muted-foreground hover:underline">Changer de numéro</button> : <span />}
        <button type="button" onClick={resend} disabled={wait > 0} className="text-primary font-medium hover:underline disabled:text-muted-foreground disabled:no-underline">
          {wait > 0 ? `Renvoyer le code (${wait} s)` : "Renvoyer le code"}
        </button>
      </div>
    </form>
  );
}
