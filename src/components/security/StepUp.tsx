// "Confirm it's you" before a sensitive action (withdrawal, new payout number).
// The server accepts the action when the session was signed in less than 10 minutes ago:
// a 2FA code, a passkey, the password or a one-time code by SMS / e-mail renews that.
import { useCallback, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { passkeySupported } from "@/lib/security";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Fingerprint, KeyRound, Loader2, MessageSquareText, ShieldCheck } from "lucide-react";

type Mode = "choose" | "totp" | "password" | "otp";

export function useStepUp() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("choose");
  const [totpId, setTotpId] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const finish = useCallback((ok: boolean) => {
    setOpen(false); setValue(""); setOtpSent(false);
    resolver.current?.(ok); resolver.current = null;
  }, []);

  /** Opens the dialog; resolves true once the identity is confirmed. */
  const ask = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    const t = (data?.totp ?? []).find((f) => f.status === "verified");
    setTotpId(t?.id ?? null);
    setMode(t ? "totp" : "choose");
    setValue(""); setOtpSent(false); setOpen(true);
    return new Promise<boolean>((res) => { resolver.current = res; });
  }, []);

  const email = user?.email || undefined;
  const phone = user?.phone ? `+${user.phone.replace(/^\+/, "")}` : undefined;
  const hasPassword = !!user?.identities?.some((i) => i.provider === "email" || i.provider === "phone");

  const viaTotp = async () => {
    if (!totpId) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totpId, code: value.trim() });
    setBusy(false);
    if (error) { setValue(""); return toast.error("Code incorrect"); }
    finish(true);
  };
  const viaPasskey = async () => {
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPasskey();
    setBusy(false);
    if (error) return toast.error("Clé d'accès refusée ou annulée");
    if (data?.user?.id && user?.id && data.user.id !== user.id) {
      await supabase.auth.signOut();
      toast.error("Cette clé d'accès appartient à un autre compte : reconnectez-vous.");
      return finish(false);
    }
    finish(true);
  };
  const viaPassword = async () => {
    setBusy(true);
    const { error } = email
      ? await supabase.auth.signInWithPassword({ email, password: value })
      : await supabase.auth.signInWithPassword({ phone: phone!, password: value });
    setBusy(false);
    if (error) { setValue(""); return toast.error("Mot de passe incorrect"); }
    finish(true);
  };
  const sendOtp = async () => {
    setBusy(true);
    const { error } = email
      ? await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
      : await supabase.auth.signInWithOtp({ phone: phone!, options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) return toast.error("Envoi impossible pour le moment, réessayez dans une minute");
    setOtpSent(true); setValue("");
    toast.success(email ? "Code envoyé par e-mail" : "Code envoyé par SMS");
  };
  const viaOtp = async () => {
    setBusy(true);
    const { error } = email
      ? await supabase.auth.verifyOtp({ email, token: value.trim(), type: "email" })
      : await supabase.auth.verifyOtp({ phone: phone!, token: value.trim(), type: "sms" });
    setBusy(false);
    if (error) { setValue(""); return toast.error("Code incorrect ou expiré"); }
    finish(true);
  };

  const dialog = (
    <Dialog open={open} onOpenChange={(o) => { if (!o) finish(false); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-accent" />Confirmez que c'est vous</DialogTitle>
          <DialogDescription>Une vérification rapide protège votre argent, même si quelqu'un utilise votre téléphone déverrouillé.</DialogDescription>
        </DialogHeader>
        {mode === "totp" && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); viaTotp(); }}>
            <Label htmlFor="su-totp">Code de votre application d'authentification</Label>
            <Input id="su-totp" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl font-mono tracking-[0.4em] h-14" />
            <Button type="submit" className="w-full" disabled={busy || value.length !== 6}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer</Button>
          </form>
        )}
        {mode === "choose" && (
          <div className="space-y-2">
            {passkeySupported() && <Button variant="outline" className="w-full justify-start" onClick={viaPasskey} disabled={busy}><Fingerprint className="mr-2 h-4 w-4" />Empreinte, visage ou code du téléphone</Button>}
            {hasPassword && <Button variant="outline" className="w-full justify-start" onClick={() => { setMode("password"); setValue(""); }}><KeyRound className="mr-2 h-4 w-4" />Mon mot de passe</Button>}
            {(email || phone) && <Button variant="outline" className="w-full justify-start" onClick={() => { setMode("otp"); setValue(""); }}><MessageSquareText className="mr-2 h-4 w-4" />Recevoir un code par {email ? "e-mail" : "SMS"}</Button>}
          </div>
        )}
        {mode === "password" && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); viaPassword(); }}>
            <Label htmlFor="su-pw">Mot de passe</Label>
            <Input id="su-pw" type="password" autoFocus autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} />
            <Button type="submit" className="w-full" disabled={busy || !value}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer</Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => setMode("choose")}>Autre méthode</Button>
          </form>
        )}
        {mode === "otp" && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (otpSent) viaOtp(); else sendOtp(); }}>
            {otpSent ? (<>
              <Label htmlFor="su-otp">Code reçu</Label>
              <Input id="su-otp" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl font-mono tracking-[0.3em] h-14" />
              <Button type="submit" className="w-full" disabled={busy || value.length < 6}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer</Button>
            </>) : (
              <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Envoyer le code {email ? "par e-mail" : "par SMS"}</Button>
            )}
            <Button type="button" variant="ghost" className="w-full" onClick={() => setMode("choose")}>Autre méthode</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );

  return { ask, dialog };
}
