// One-tap link sent in the verification SMS: /verifier?p=<number>&c=<code>.
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import SEOHead from "@/components/SEOHead";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

export default function VerifyPhone() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState<"working" | "ok" | "error">("working");
  useEffect(() => {
    const p = (params.get("p") ?? "").replace(/\D/g, "");
    const c = (params.get("c") ?? "").replace(/\D/g, "");
    if (p.length < 8 || c.length < 4) { setState("error"); return; }
    (async () => {
      // A sign-up / code sign-in code, or a phone change code.
      let { error } = await supabase.auth.verifyOtp({ phone: `+${p}`, token: c, type: "sms" });
      if (error) ({ error } = await supabase.auth.verifyOtp({ phone: `+${p}`, token: c, type: "phone_change" }));
      setState(error ? "error" : "ok");
      if (!error) setTimeout(() => navigate("/dashboard", { replace: true }), 1500);
    })();
  }, [params, navigate]);
  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Vérification du numéro" noindex />
      <Header />
      <main className="flex-1 flex items-center justify-center px-4 pt-header pb-10">
        <Card className="w-full max-w-md shadow-card border-0">
          <CardContent className="p-8 text-center space-y-3">
            {state === "working" && <><Loader2 className="w-10 h-10 mx-auto animate-spin text-primary" /><p>Vérification de votre numéro…</p></>}
            {state === "ok" && <><CheckCircle2 className="w-12 h-12 mx-auto text-accent" /><h1 className="text-xl font-bold">Numéro vérifié</h1><p className="text-muted-foreground">Bienvenue sur MIYASHI ! Redirection vers votre espace…</p></>}
            {state === "error" && <><XCircle className="w-12 h-12 mx-auto text-destructive" /><h1 className="text-xl font-bold">Lien expiré ou déjà utilisé</h1>
              <p className="text-muted-foreground">Le code n'est valable que 10 minutes. Connectez-vous avec votre numéro pour en recevoir un nouveau.</p>
              <Button asChild variant="hero"><Link to="/auth">Aller à la connexion</Link></Button></>}
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  );
}
