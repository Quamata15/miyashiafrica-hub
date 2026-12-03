import { useState, useEffect } from "react";
import { trackSignUp } from "@/lib/tracking";
import { passwordProblems } from "@/lib/password";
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
import { Loader2, Truck, ArrowLeft, Apple, ShoppingBag, Store, Briefcase } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { socialAuth } from "@/integrations/auth/social";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { motion } from "framer-motion";
import { PHOTOS, photoUrl } from "@/lib/photos";
import Honeypot, { isBotSubmission } from "@/components/Honeypot";

const SOCIAL_PROVIDERS = String(import.meta.env.VITE_SOCIAL_PROVIDERS ?? "").split(",").map((p) => p.trim()).filter(Boolean);

const Auth = () => {
  const [isLoading, setIsLoading] = useState(false);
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
  const [searchParams] = useSearchParams();
  const { signIn, signUp, user } = useAuth();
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
    
    const { error } = await signIn(loginEmail, loginPassword);
    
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
    rememberSignupConsent(acceptMarketing);
    setIsLoading(true);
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

  const handleAppleSignIn = async () => {
    setIsLoading(true);
    const { error } = await socialAuth.auth.signInWithOAuth("apple", {
      redirect_uri: nextUrl,
    });
    if (error) {
      toast({
        title: "Erreur de connexion Apple",
        description: error.message,
        variant: "destructive",
      });
    }
    setIsLoading(false);
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    const { error } = await socialAuth.auth.signInWithOAuth("google", {
      redirect_uri: nextUrl,
    });
    if (error) {
      toast({
        title: "Erreur de connexion Google",
        description: error.message,
        variant: "destructive",
      });
    }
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
              ) : (
              <Tabs defaultValue="login" className="w-full">
                <TabsList className="grid w-full grid-cols-2 mb-3">
                  <TabsTrigger value="login">Connexion</TabsTrigger>
                  <TabsTrigger value="signup">Inscription</TabsTrigger>
                </TabsList>
                
                <TabsContent value="login">
                  <form onSubmit={handleLogin} className="space-y-3">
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
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="login-password">Mot de passe</Label>
                        <button
                          type="button"
                          onClick={() => setShowForgotPassword(true)}
                          className="text-xs text-primary hover:underline font-medium"
                        >
                          Mot de passe oublié ?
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
                    <div className="grid sm:grid-cols-2 gap-3">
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
                    </div>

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
                      <Input
                        id="signup-password"
                        type="password"
                        placeholder="••••••••"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        required
                        minLength={8}
                        aria-describedby="pw-rules"
                      />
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

              {/* Social sign-in: shown once the providers are enabled in Supabase
                  (set VITE_SOCIAL_PROVIDERS="google,apple" in .env) */}
              {!showForgotPassword && SOCIAL_PROVIDERS.length > 0 && (
                <div className="mt-4">
                  <div className="relative my-4">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-card px-2 text-muted-foreground">ou</span>
                    </div>
                  </div>
                  {SOCIAL_PROVIDERS.includes("google") && <Button
                    variant="outline"
                    className="w-full gap-2"
                    onClick={handleGoogleSignIn}
                    disabled={isLoading}
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                    Continuer avec Google
                  </Button>}
                  {SOCIAL_PROVIDERS.includes("apple") && <Button
                    variant="outline"
                    className="w-full gap-2 mt-2"
                    onClick={handleAppleSignIn}
                    disabled={isLoading}
                  >
                    <Apple className="w-5 h-5" />
                    Continuer avec Apple
                  </Button>}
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
