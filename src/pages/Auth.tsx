import { useState, useEffect } from "react";
import { trackSignUp } from "@/lib/tracking";
import { passwordProblems, pwnedCount } from "@/lib/password";
import { BrandMark } from "@/components/brand/BrandMark";
import SEOHead from "@/components/SEOHead";
import { useSearchParams } from "react-router-dom";
import { useNavigate, Navigate, Link } from "react-router-dom";
import { rememberSignupConsent } from "@/components/layout/CookieConsent";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Loader2, Truck, ArrowLeft, Apple, ShoppingBag, Store, Briefcase, Mail, Smartphone, Fingerprint } from "lucide-react";
import { passkeySupported } from "@/lib/security";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { socialAuth } from "@/integrations/auth/social";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { motion } from "framer-motion";
import { PHOTOS, photoUrl } from "@/lib/photos";
import Honeypot, { isBotSubmission } from "@/components/Honeypot";
import PhoneField, { isValidPhone } from "@/components/auth/PhoneField";
import PhoneCodeStep from "@/components/auth/PhoneCodeStep";
import { useAuthMethods } from "@/lib/auth-methods";
import type { SocialProvider } from "@/integrations/auth/social";

type Method = "email" | "phone";

/** E-mail / phone switch, shown only when phone accounts can receive their code. */
function MethodSwitch({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  const btn = (m: Method, icon: React.ReactNode, label: string) => (
    <button type="button" onClick={() => onChange(m)} aria-pressed={value === m}
      className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${value === m ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
      {icon}{label}
    </button>
  );
  return (
    <div className="flex gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Moyen d'identification">
      {btn("email", <Mail className="w-3.5 h-3.5" />, "E-mail")}
      {btn("phone", <Smartphone className="w-3.5 h-3.5" />, "Téléphone")}
    </div>
  );
}

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupFullName, setSignupFullName] = useState("");
  const [signupRole, setSignupRole] = useState<"buyer" | "seller" | "provider">("buyer");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptMarketing, setAcceptMarketing] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [showReferral, setShowReferral] = useState(false);
  const methods = useAuthMethods();
  const [loginMethod, setLoginMethod] = useState<Method>("email");
  const [signupMethod, setSignupMethod] = useState<Method>("email");
  const [loginPhone, setLoginPhone] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [codeStep, setCodeStep] = useState<{ phone: string; purpose: "signup" | "login" | "phone_change" } | null>(null);
  const loginUsesPhone = methods.phone && loginMethod === "phone";
  const signupUsesPhone = methods.phone && signupMethod === "phone";
  const [searchParams] = useSearchParams();
  const { signIn, signUp, signInWithPhone, signUpWithPhone, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const rawNext = searchParams.get("next");
  const nextPath = rawNext ? oauthReturnPath(rawNext) : null;
  const nextUrl = nextPath ? new URL(nextPath, window.location.origin).href : window.location.origin;

  // Pre-fill referral code from URL
  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) { setReferralCode(ref); setShowReferral(true); }
  }, [searchParams]);

  // Redirect if already logged in (a guest stays here to sign in or create the account)
  const isGuest = !!(user as { is_anonymous?: boolean } | null)?.is_anonymous;
  if (user && !isGuest) {
    return <Navigate to={nextPath ?? "/dashboard"} replace />;
  }

  const getRedirectPath = async (userId: string): Promise<string> => {
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const roles = data?.map(r => r.role) || [];
    if (roles.includes("driver")) return "/driver-dashboard";
    if (roles.includes("provider")) return "/dashboard";
    if (roles.includes("seller")) return "/dashboard";
    return "/dashboard";
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    if (loginUsesPhone && !isValidPhone(loginPhone)) {
      toast({ title: "Numéro invalide", description: "Vérifiez l'indicatif et le numéro.", variant: "destructive" });
      setIsLoading(false);
      return;
    }
    const { error } = loginUsesPhone ? await signInWithPhone(loginPhone, loginPassword) : await signIn(loginEmail, loginPassword);
    
    if (error) {
      toast({
        title: "Erreur de connexion",
        description: error.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Connexion réussie",
        description: "Bienvenue sur MIYASHI !",
      });
      const { data: { user: loggedUser } } = await supabase.auth.getUser();
      const path = nextPath ? nextPath : loggedUser ? await getRedirectPath(loggedUser.id) : "/dashboard";
      navigate(path);
    }
    setIsLoading(false);
  };

  // Phone account without its password: sign in with a code sent by SMS.
  const handleLoginCode = async () => {
    if (!isValidPhone(loginPhone)) {
      toast({ title: "Numéro invalide", description: "Saisissez d'abord votre numéro.", variant: "destructive" });
      return;
    }
    setIsLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: loginPhone, options: { shouldCreateUser: false } });
    setIsLoading(false);
    if (error) toast({ title: "Envoi impossible", description: error.message, variant: "destructive" });
    else setCodeStep({ phone: loginPhone, purpose: "login" });
  };

  const afterPhoneVerified = async () => {
    const purpose = codeStep?.purpose;
    setCodeStep(null);
    if (purpose !== "login") {
      if (referralCode.trim()) await supabase.rpc("apply_referral" as any, { p_referral_code: referralCode.trim() });
      trackSignUp("phone");
    }
    toast({ title: purpose === "login" ? "Connexion réussie" : "Numéro vérifié", description: "Bienvenue sur MIYASHI !" });
    const { data: { user: u } } = await supabase.auth.getUser();
    navigate(nextPath ? nextPath : u ? await getRedirectPath(u.id) : "/dashboard");
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
    const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    
    if (error) {
      toast({
        title: "Erreur",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setForgotSent(true);
      toast({
        title: "Email envoyé",
        description: "Vérifiez votre boîte mail pour réinitialiser votre mot de passe.",
      });
    }
    setIsLoading(false);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBotSubmission(e)) return;
    if (passwordProblems(signupPassword).length) {
      toast({ title: "Mot de passe trop faible", description: `Il manque : ${passwordProblems(signupPassword).join(", ")}`, variant: "destructive" });
      return;
    }
    if (!acceptTerms) {
      toast({ title: "Acceptation requise", description: "Confirmez que vous avez 18 ans ou plus et acceptez les conditions et la politique de confidentialité.", variant: "destructive" });
      return;
    }
    if (signupUsesPhone && !isValidPhone(signupPhone)) {
      toast({ title: "Numéro invalide", description: "Vérifiez l'indicatif et le numéro.", variant: "destructive" });
      return;
    }
    setIsLoading(true);
    const leaks = await pwnedCount(signupPassword);
    if (leaks > 0) {
      setIsLoading(false);
      toast({ title: "Mot de passe déjà divulgué", description: `Ce mot de passe apparaît ${leaks.toLocaleString("fr-FR")} fois dans des fuites de données connues. Choisissez-en un autre.`, variant: "destructive" });
      return;
    }
    rememberSignupConsent(acceptMarketing);
    if (signupUsesPhone) {
      // The code goes out by SMS; the account is active once the code (or the link in the SMS) is confirmed.
      const { error } = isGuest
        ? await supabase.auth.updateUser({ phone: signupPhone, password: signupPassword, data: { full_name: signupFullName, role: signupRole } })
        : await signUpWithPhone(signupPhone, signupPassword, signupFullName, signupRole);
      setIsLoading(false);
      if (error) {
        toast({ title: "Erreur d'inscription", description: error.message, variant: "destructive" });
      } else {
        if (isGuest && signupFullName.trim()) await supabase.from("profiles").update({ full_name: signupFullName.trim() }).eq("user_id", user!.id);
        setCodeStep({ phone: signupPhone, purpose: isGuest ? "phone_change" : "signup" });
      }
      return;
    }
    // A guest becomes a real account: same user, so the cart and the orders are kept.
    const { error } = isGuest
      ? await supabase.auth.updateUser({ email: signupEmail, password: signupPassword, data: { full_name: signupFullName, role: signupRole } })
      : await signUp(signupEmail, signupPassword, signupFullName, nextPath ? nextUrl : undefined, signupRole);
    if (!error && isGuest && signupFullName.trim()) {
      await supabase.from("profiles").update({ full_name: signupFullName.trim() }).eq("user_id", user!.id);
    }
    
    if (error) {
      toast({
        title: "Erreur d'inscription",
        description: error.message,
        variant: "destructive",
      });
    } else {
      // The selected role is assigned by the handle_new_user trigger (signup metadata).
      const { data: { user: newUser } } = await supabase.auth.getUser();
      if (newUser) {
        // Apply referral code if provided
        if (referralCode.trim()) {
          await supabase.rpc("apply_referral" as any, { p_referral_code: referralCode.trim() });
        }
      }
      trackSignUp("email");
      toast({
        title: "Inscription réussie",
        description: "Vérifiez votre email pour confirmer votre compte.",
      });
    }
    setIsLoading(false);
  };

  const handleSocial = async (provider: SocialProvider, label: string) => {
    setIsLoading(true);
    const { error } = await socialAuth.auth.signInWithOAuth(provider, { redirect_uri: nextUrl });
    if (error) toast({ title: `Erreur de connexion ${label}`, description: error.message, variant: "destructive" });
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Connexion" description="Connectez-vous ou créez votre compte MIYASHI pour acheter, vendre et proposer vos services." canonical="/auth" />
      <Header />
      <main className="flex-1 flex items-center justify-center pb-10 px-4 pt-header">
        <div className="w-full max-w-5xl grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Photo side (desktop) */}
        <div className="relative hidden lg:flex overflow-hidden rounded-3xl border border-foreground/10 min-h-[440px]">
          <img loading="lazy" decoding="async"
            src={photoUrl(PHOTOS.senegalMarket, 900, 1100)}
            alt={PHOTOS.senegalMarket.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[hsl(240_25%_5%/0.95)] via-[hsl(240_25%_5%/0.35)] to-transparent" />
          <div className="relative mt-auto p-8">
            <p className="text-xs font-semibold tracking-[0.3em] uppercase text-primary mb-3">MIYASHI</p>
            <h2 className="font-display text-3xl font-extrabold text-white mb-3">Le marché vous attend.</h2>
            <ul className="space-y-2 text-sm text-white/80">
              <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-primary" /> Achetez et vendez en toute sécurité</li>
              <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-primary" /> Paiement mobile money sous séquestre</li>
              <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-primary" /> Livraison suivie dans votre ville</li>
            </ul>
          </div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md mx-auto self-center"
        >
          <Card className="border-0 shadow-elevated">
            <CardHeader className="flex-row items-center justify-center gap-3 space-y-0 pb-3">
              <BrandMark className="w-10 h-10 shrink-0" />
              <div>
                <CardTitle className="text-xl font-display font-bold leading-tight">MIYASHI</CardTitle>
                <CardDescription className="text-xs">Un marché de tous les jours</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {showForgotPassword ? (
                <div className="space-y-4">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setShowForgotPassword(false); setForgotSent(false); }}
                    className="mb-2 -ml-2"
                  >
                    <ArrowLeft className="w-4 h-4 mr-1" /> Retour
                  </Button>
                  {forgotSent ? (
                    <div className="text-center space-y-3 py-4">
                      <div className="w-12 h-12 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
                        <span className="text-2xl">📧</span>
                      </div>
                      <h3 className="font-semibold text-lg">Email envoyé !</h3>
                      <p className="text-sm text-muted-foreground">
                        Un lien de réinitialisation a été envoyé à <strong>{forgotEmail}</strong>. Vérifiez votre boîte mail (et vos spams).
                      </p>
                      <Button variant="outline" className="mt-4" onClick={() => { setShowForgotPassword(false); setForgotSent(false); }}>
                        Retour à la connexion
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleForgotPassword} className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Entrez votre adresse email et nous vous enverrons un lien pour réinitialiser votre mot de passe.
                      </p>
                      <div className="space-y-1.5">
                        <Label htmlFor="forgot-email">Email</Label>
                        <Input
                          id="forgot-email"
                          type="email"
                          placeholder="votre@email.com"
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          required
                        />
                      </div>
                      <Button type="submit" className="w-full h-11 bg-gradient-hero text-base" disabled={isLoading}>
                        {isLoading ? (
                          <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Envoi...</>
                        ) : (
                          "Envoyer le lien"
                        )}
                      </Button>
                    </form>
                  )}
                </div>
              ) : codeStep ? (
                <PhoneCodeStep phone={codeStep.phone} purpose={codeStep.purpose} channel={methods.phoneChannel}
                  onVerified={afterPhoneVerified} onBack={() => setCodeStep(null)} />
              ) : (
              <Tabs defaultValue={searchParams.get("mode") === "signup" ? "signup" : "login"} className="w-full">
                <TabsList className="grid w-full grid-cols-2 mb-3">
                  <TabsTrigger value="login">Connexion</TabsTrigger>
                  <TabsTrigger value="signup">Inscription</TabsTrigger>
                </TabsList>
                
                <TabsContent value="login">
                  <form onSubmit={handleLogin} className="space-y-3">
                    {methods.phone && <MethodSwitch value={loginMethod} onChange={setLoginMethod} />}
                    {loginUsesPhone ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="login-phone">Numéro de téléphone</Label>
                      <PhoneField id="login-phone" onChange={setLoginPhone} required />
                    </div>
                    ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="login-email">Email</Label>
                      <Input
                        id="login-email"
                        type="email"
                        placeholder="votre@email.com"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        required
                      />
                    </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="login-password">Mot de passe</Label>
                        <button
                          type="button"
                          onClick={() => (loginUsesPhone ? handleLoginCode() : setShowForgotPassword(true))}
                          className="text-xs text-primary hover:underline font-medium"
                        >
                          {loginUsesPhone ? "Recevoir un code par SMS" : "Mot de passe oublié ?"}
                        </button>
                      </div>
                      <Input
                        id="login-password"
                        type="password"
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full h-11 bg-gradient-hero text-base" disabled={isLoading}>
                      {isLoading ? (
                        <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connexion...</>
                      ) : (
                        "Se connecter"
                      )}
                    </Button>
                  </form>
                </TabsContent>
                
                <TabsContent value="signup">
                  <form onSubmit={handleSignup} className="space-y-3 relative">
                    <Honeypot />
                    {methods.phone && <MethodSwitch value={signupMethod} onChange={setSignupMethod} />}
                    <div className={`grid gap-3 ${signupUsesPhone ? "" : "sm:grid-cols-2"}`}>
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-name">Nom complet</Label>
                      <Input
                        id="signup-name"
                        type="text"
                        placeholder="Jean Dupont"
                        value={signupFullName}
                        onChange={(e) => setSignupFullName(e.target.value)}
                        required
                        maxLength={120}
                      />
                    </div>
                    {signupUsesPhone ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-phone">Téléphone</Label>
                      <PhoneField id="signup-phone" onChange={setSignupPhone} required />
                    </div>
                    ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-email">Email</Label>
                      <Input
                        id="signup-email"
                        type="email"
                        placeholder="votre@email.com"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        required
                      />
                    </div>
                    )}
                    </div>
                    {signupUsesPhone && <p className="text-xs text-muted-foreground -mt-1">Vous recevrez un code par {methods.phoneChannel === "whatsapp" ? "WhatsApp" : "SMS"} pour vérifier votre numéro.</p>}

                    {/* Role Selection */}
                    <div className="space-y-1.5">
                      <Label>Je suis</Label>
                      <RadioGroup
                        value={signupRole}
                        onValueChange={(v) => setSignupRole(v as "buyer" | "seller" | "provider")}
                        className="grid grid-cols-3 gap-2"
                      >
                        <Label
                          htmlFor="role-buyer"
                          className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2 cursor-pointer transition-colors ${
                            signupRole === "buyer" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                          }`}
                        >
                          <RadioGroupItem value="buyer" id="role-buyer" className="sr-only" />
                          <ShoppingBag className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-xs font-medium">Acheteur</span>
                        </Label>
                        <Label
                          htmlFor="role-seller"
                          className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2 cursor-pointer transition-colors ${
                            signupRole === "seller" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                          }`}
                        >
                          <RadioGroupItem value="seller" id="role-seller" className="sr-only" />
                          <Store className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-xs font-medium">Vendeur</span>
                        </Label>
                        <Label
                          htmlFor="role-provider"
                          className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2 cursor-pointer transition-colors ${
                            signupRole === "provider" ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                          }`}
                        >
                          <RadioGroupItem value="provider" id="role-provider" className="sr-only" />
                          <Briefcase className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-xs font-medium">Prestataire</span>
                        </Label>
                      </RadioGroup>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-password">Mot de passe</Label>
                      <div className="relative">
                      <Input
                        id="signup-password"
                        type={showPw ? "text" : "password"}
                        className="pr-20"
                        placeholder="••••••••"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        required
                        minLength={8}
                        aria-describedby="pw-rules"
                      />
                      <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute inset-y-0 right-2 text-xs font-medium text-primary" aria-pressed={showPw}>{showPw ? "Masquer" : "Afficher"}</button>
                      </div>
                      <p id="pw-rules" className={`text-xs ${signupPassword && passwordProblems(signupPassword).length ? "text-destructive" : "text-muted-foreground"}`}>
                        {signupPassword && passwordProblems(signupPassword).length ? `Il manque : ${passwordProblems(signupPassword).join(", ")}` : "8 caractères minimum, avec une majuscule, une minuscule et un chiffre."}
                      </p>
                    </div>
                    {/* Referral code */}
                    {!showReferral ? (
                      <button type="button" onClick={() => setShowReferral(true)} className="text-xs text-primary hover:underline font-medium">
                        J'ai un code de parrainage
                      </button>
                    ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="referral-code">Code de parrainage (optionnel)</Label>
                      <Input
                        id="referral-code"
                        type="text"
                        placeholder="MYS-XXXXXX"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        className="font-mono tracking-wider"
                      />
                      {referralCode && (
                        <p className="text-xs text-accent">🎁 Bonus de 500 FCFA à l'inscription !</p>
                      )}
                    </div>
                    )}
                    <label className="flex items-start gap-2 text-xs leading-snug">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} required />
                      <span>J'ai 18 ans ou plus et j'accepte les <Link to="/terms" target="_blank" className="text-primary underline">conditions d'utilisation</Link> et la <Link to="/confidentialite" target="_blank" className="text-primary underline">politique de confidentialité</Link>.</span>
                    </label>
                    <label className="flex items-start gap-2 text-xs leading-snug text-muted-foreground">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={acceptMarketing} onChange={(e) => setAcceptMarketing(e.target.checked)} />
                      <span>Je veux recevoir les bons plans et nouveautés MIYASHI (facultatif, désinscription à tout moment).</span>
                    </label>
                    <Button type="submit" className="w-full h-11 bg-gradient-hero text-base" disabled={isLoading}>
                      {isLoading ? (
                        <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Inscription...</>
                      ) : (
                        "S'inscrire"
                      )}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
              )}

              {/* Social sign-in: each button appears once its provider is enabled in Supabase → Authentication → Providers.
                  The provider token is verified by Supabase Auth on the server (never in the browser); see docs/AUTH_SOCIAL.md. */}
              {!showForgotPassword && !codeStep && passkeySupported() && (
                <Button type="button" variant="outline" className="mt-4 w-full gap-2" disabled={isLoading} onClick={async () => {
                  setIsLoading(true);
                  const { error } = await supabase.auth.signInWithPasskey();
                  setIsLoading(false);
                  if (error && !/abort|cancel|NotAllowed/i.test(error.message)) toast({ title: "Connexion par clé d'accès impossible", description: "Aucune clé d'accès trouvée sur cet appareil. Connectez-vous autrement, puis ajoutez-en une dans Sécurité du compte.", variant: "destructive" });
                }}>
                  <Fingerprint className="h-5 w-5" />Se connecter avec une clé d'accès
                </Button>
              )}
              {!showForgotPassword && !codeStep && (methods.google || methods.facebook || methods.linkedin || methods.apple) && (
                <div className="mt-4">
                  <div className="relative my-4">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-card px-2 text-muted-foreground">ou continuer avec</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                  {methods.google && <Button variant="outline" className="w-full gap-2" onClick={() => handleSocial("google", "Google")} disabled={isLoading}>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                    Google (Gmail)
                  </Button>}
                  {methods.facebook && <Button variant="outline" className="w-full gap-2" onClick={() => handleSocial("facebook", "Facebook")} disabled={isLoading}>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.23 2.68.23v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"/></svg>
                    Facebook
                  </Button>}
                  {methods.linkedin && <Button variant="outline" className="w-full gap-2" onClick={() => handleSocial("linkedin_oidc", "LinkedIn")} disabled={isLoading}>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true"><path fill="#0A66C2" d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>
                    LinkedIn
                  </Button>}
                  {methods.apple && <Button variant="outline" className="w-full gap-2" onClick={() => handleSocial("apple", "Apple")} disabled={isLoading}>
                    <Apple className="w-5 h-5" />
                    Apple
                  </Button>}
                  </div>
                </div>
              )}

              {/* Driver CTA */}
              <div className="mt-4 pt-3 border-t border-border flex items-center justify-center gap-2 text-sm">
                <span className="text-muted-foreground">Vous êtes livreur ?</span>
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => navigate("/driver-registration")}>
                  <Truck className="w-4 h-4 mr-1" />
                  S'inscrire comme livreur
                </Button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Auth;
