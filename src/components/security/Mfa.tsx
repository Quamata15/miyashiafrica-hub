// Two-factor authentication (TOTP app: Google Authenticator, Authy, Microsoft Authenticator…).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";

type Factor = { id: string; friendly_name?: string; status: string; factor_type: string };

export function MfaSettings() {
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors(((data?.all ?? []) as Factor[]).filter((f) => f.factor_type === "totp"));
  }, []);
  useEffect(() => { load(); }, [load]);
  const verified = factors.filter((f) => f.status === "verified");

  const start = async () => {
    // Remove abandoned, unverified attempts first.
    for (const f of factors.filter((x) => x.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `MIYASHI ${new Date().toLocaleDateString("fr-FR")}` });
    if (error || !data) return toast.error("Activation impossible");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };
  const confirm = async () => {
    if (!enroll) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() });
    setBusy(false);
    if (error) return toast.error("Code incorrect, réessayez avec le code affiché maintenant");
    toast.success("Double authentification activée");
    setEnroll(null); setCode(""); load();
  };
  const remove = async (id: string) => {
    if (!window.confirm("Désactiver la double authentification ?")) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) return toast.error("Reconnectez-vous avec votre code puis réessayez");
    toast.success("Double authentification désactivée"); load();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-accent" /><span className="font-medium">Double authentification</span>{verified.length ? <Badge>Activée</Badge> : <Badge variant="secondary">Désactivée</Badge>}</div>
      <p className="text-sm text-muted-foreground">À chaque connexion, un code à 6 chiffres de votre application d'authentification (Google Authenticator, Authy, Microsoft Authenticator) est demandé en plus du mot de passe. Fortement recommandé pour les vendeurs, indispensable pour les administrateurs.</p>
      {verified.map((f) => (
        <div key={f.id} className="flex items-center justify-between rounded-xl border border-foreground/10 p-3 text-sm"><span>{f.friendly_name ?? "Application d'authentification"}</span><Button variant="ghost" size="sm" onClick={() => remove(f.id)}>Désactiver</Button></div>
      ))}
      {verified.length > 0 && <RecoveryCodes />}
      {!verified.length && !enroll && <Button variant="outline" onClick={start}>Activer la double authentification</Button>}
      {enroll && (
        <div className="rounded-xl border border-foreground/10 p-4 space-y-3">
          <p className="text-sm">1. Scannez ce QR code avec votre application d'authentification.</p>
          <img loading="lazy" decoding="async" src={enroll.qr} alt="QR code de configuration" className="w-44 h-44 bg-white rounded-lg p-2" />
          <p className="text-xs text-muted-foreground break-all">Ou saisissez la clé : <span className="font-mono">{enroll.secret}</span></p>
          <p className="text-sm">2. Entrez le code à 6 chiffres affiché.</p>
          <div className="flex gap-2"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="w-36 text-center font-mono tracking-widest" aria-label="Code" />
            <Button onClick={confirm} disabled={busy || code.length !== 6}>{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Confirmer</Button></div>
        </div>
      )}
    </div>
  );
}

export const MFA_CHECK_EVENT = "miyashi:mfa-check";

// On the admin console a wrong code counts towards the 5-attempt lock (the database decides; others are unaffected).
async function consoleMiss(message: string): Promise<string> {
  if (!window.location.pathname.startsWith("/admin")) return message;
  const { data } = await supabase.rpc("console_fail", { p_kind: "mfa" });
  const r = data as { success?: boolean; locked?: boolean; left?: number } | null;
  if (r?.locked) return "Trop d'essais : la console est bloquée. L'administrateur principal a été prévenu.";
  if (r?.success && typeof r.left === "number") return `${message} — ${Math.max(r.left, 0)} essai${r.left > 1 ? "s" : ""} restant${r.left > 1 ? "s" : ""}`;
  return message;
}

/** Asks for the 6-digit code when the account has 2FA but the session is not yet verified (aal1 → aal2). */
export function MfaGate() {
  const { user, signOut } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"totp" | "recovery">("totp");
  const [recovery, setRecovery] = useState("");
  const [tick, setTick] = useState(0);
  // Pages that need a verified session (the admin console) can ask for the code again.
  useEffect(() => { const f = () => setTick((t) => t + 1); window.addEventListener(MFA_CHECK_EVENT, f); return () => window.removeEventListener(MFA_CHECK_EVENT, f); }, []);
  useEffect(() => {
    if (!user) { setFactorId(null); return; }
    (async () => {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch((e) => ({ data: null, error: e }));
      if (error) return;
      if (data?.nextLevel === "aal2" && data.currentLevel !== "aal2") {
        const { data: f } = await supabase.auth.mfa.listFactors();
        const totp = (f?.totp ?? []).find((x) => x.status === "verified");
        setFactorId(totp?.id ?? null);
      } else setFactorId(null);
    })();
  }, [user, tick]);
  if (!factorId) return null;
  const submitRecovery = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("use_recovery_code", { p_code: recovery });
    setBusy(false);
    const r = data as { ok?: boolean; error?: string; left?: number } | null;
    if (error || !r?.ok) return toast.error(await consoleMiss(r?.error ?? "Code incorrect"));
    toast.success(`Double authentification retirée. Réactivez-la dans « Sécurité du compte » (${r.left ?? 0} codes restants).`);
    // the 2FA factor is gone: the session no longer needs a second step
    await supabase.auth.refreshSession();
    setFactorId(null); setRecovery(""); setMode("totp");
  };
  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setBusy(false);
    if (error) { setCode(""); return toast.error(await consoleMiss("Code incorrect")); }
    setFactorId(null); setCode("");
  };
  return (
    <Dialog open>
      <DialogContent className="max-w-sm [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle>Vérification en deux étapes</DialogTitle><DialogDescription>Entrez le code à 6 chiffres de votre application d'authentification.</DialogDescription></DialogHeader>
        {mode === "totp" ? (
        <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-3">
          <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl font-mono tracking-[0.5em] h-14" aria-label="Code de vérification" />
          <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Valider</Button>
          <Button type="button" variant="link" className="w-full" onClick={() => setMode("recovery")}>Téléphone perdu ? Utiliser un code de secours</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => signOut()}>Se déconnecter</Button>
        </form>
        ) : (
        <form onSubmit={(e) => { e.preventDefault(); submitRecovery(); }} className="space-y-3">
          <p className="text-sm text-muted-foreground">Entrez un des 10 codes de secours imprimés à l'activation (format ABCD-1234). La double authentification sera retirée et les retraits bloqués 48 h par sécurité.</p>
          <Input autoFocus autoComplete="off" maxLength={9} value={recovery} onChange={(e) => setRecovery(e.target.value.toUpperCase())} className="text-center text-xl font-mono tracking-widest h-12" aria-label="Code de secours" />
          <Button type="submit" className="w-full" disabled={busy || recovery.replace(/[^A-Z0-9]/g, "").length !== 8}>{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Utiliser ce code</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setMode("totp")}>Retour au code à 6 chiffres</Button>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Admins must use 2FA: a blocking notice until it is set up. */
export function useHasMfa() {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => { supabase.auth.mfa.listFactors().then(({ data }) => setHas((data?.totp ?? []).some((f) => f.status === "verified")), () => setHas(null)); }, []);
  return has;
}

/** Ten single-use codes to get back in when the authenticator phone is lost. */
export function RecoveryCodes() {
  const [left, setLeft] = useState<number | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { supabase.rpc("recovery_codes_left").then(({ data }) => setLeft(typeof data === "number" ? data : 0)); }, []);
  useEffect(() => { load(); }, [load]);
  const make = async () => {
    if (left && !window.confirm("Les anciens codes ne marcheront plus. Continuer ?")) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("generate_recovery_codes");
    setBusy(false);
    if (error) return toast.error(error.message);
    setCodes(data as string[]); load();
  };
  const copy = () => { navigator.clipboard?.writeText((codes ?? []).join("\n")).then(() => toast.success("Codes copiés")); };
  return (
    <div className="rounded-xl border border-foreground/10 p-3 space-y-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span><span className="font-medium">Codes de secours</span> · {left === null ? "…" : left ? `${left} restants` : "aucun"}</span>
        <Button size="sm" variant="outline" onClick={make} disabled={busy}>{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{left ? "Renouveler" : "Créer mes codes"}</Button>
      </div>
      <p className="text-xs text-muted-foreground">Si vous perdez le téléphone qui affiche vos codes, un code de secours vous permet de rentrer dans votre compte. Imprimez-les ou notez-les sur papier, hors du téléphone.</p>
      {codes && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-3 font-mono text-sm">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={copy}>Copier</Button><Button size="sm" variant="outline" onClick={() => window.print()}>Imprimer</Button><Button size="sm" variant="ghost" onClick={() => setCodes(null)}>J'ai noté mes codes</Button></div>
          <p className="text-xs text-destructive">Ces codes ne seront plus jamais affichés.</p>
        </div>
      )}
    </div>
  );
}
