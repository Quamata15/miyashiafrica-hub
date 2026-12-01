// A merchant opens the link given by a field agent: /rejoindre/<code>.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { tradeLabel } from "@/lib/trades";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Store } from "lucide-react";

type Info = { business_name: string; business_type: string; city: string | null; claimed: boolean };

export default function JoinInvite() {
  const { code } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.rpc("merchant_invite_info", { p_code: code ?? "" }).then(({ data }) => setInfo((data as Info) ?? null)); }, [code]);

  const claim = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("claim_merchant_invite", { p_code: code ?? "" });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    toast.success("Votre page est à vous ! Complétez-la et ajoutez vos produits.");
    navigate("/shop/manage");
  };

  if (info === undefined) return <PageShell title="Rejoindre MIYASHI"><div /></PageShell>;
  if (info === null) return <PageShell title="Invitation introuvable"><p>Vérifiez le lien envoyé par votre agent MIYASHI.</p></PageShell>;
  return (
    <PageShell title="Votre page MIYASHI est prête">
      <Card className="max-w-lg"><CardContent className="space-y-4 p-6 text-center">
        <Store className="mx-auto h-12 w-12 text-primary" />
        <div><p className="text-2xl font-display font-bold">{info.business_name}</p><p className="text-muted-foreground">{tradeLabel(info.business_type)}{info.city ? ` · ${info.city}` : ""}</p></div>
        {info.claimed ? <p>Cette page a déjà été récupérée.</p> : !user ? <>
          <p className="text-sm">Créez votre compte gratuit (ou connectez-vous), puis revenez sur ce lien pour récupérer votre page.</p>
          <Button asChild className="w-full"><Link to={`/auth?next=${encodeURIComponent(`/rejoindre/${code}`)}`}>Créer mon compte gratuit</Link></Button>
        </> : <Button className="w-full" onClick={claim} disabled={busy}>{busy ? "…" : "Récupérer ma page"}</Button>}
        <p className="text-xs text-muted-foreground">Gratuit pour démarrer : page en ligne, caisse, tickets, paiement sécurisé et livraison.</p>
      </CardContent></Card>
    </PageShell>
  );
}
