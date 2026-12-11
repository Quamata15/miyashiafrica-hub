// Field agents: apply, sign up the businesses of their area on the spot, verify shops on site.
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fcfa } from "@/lib/prefs";
import { errMsg } from "@/lib/ai";
import { TRADES, TRADE_KEYS, type Trade } from "@/lib/trades";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Stat, StatGrid } from "@/components/spaces/kit";
import { toast } from "sonner";
import { BadgeCheck, Coins, Share2, Store, UserPlus } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { useSync } from "@/lib/sync";

type Stats = { status: string | null; zone: string | null; invites: number; claimed: number; active: number; verified: number; earned: number };

export default function Agent() {
  const { user } = useAuth();
  const [s, setS] = useState<Stats | null>(null);
  const [invites, setInvites] = useState<Tables<"merchant_invites">[]>([]);
  const [zone, setZone] = useState("");
  const [why, setWhy] = useState("");
  const [f, setF] = useState<{ name: string; type: Trade; city: string; note: string }>({ name: "", type: "boutique", city: "", note: "" });
  const [last, setLast] = useState<{ code: string; qr: string; name: string } | null>(null);
  const [slug, setSlug] = useState("");

  const load = useCallback(() => {
    if (!user) return;
    supabase.rpc("my_agent_stats").then(({ data }) => setS(data as Stats));
    supabase.from("merchant_invites").select("*").eq("agent_id", user.id).order("created_at", { ascending: false }).limit(100).then(({ data }) => setInvites(data ?? []));
  }, [user]);
  useSync(() => load());
  useEffect(load, [load]);

  const apply = async () => {
    const { error } = await supabase.rpc("apply_field_agent", { p_zone: zone, p_motivation: why || undefined });
    if (error) return toast.error(errMsg(error));
    toast.success("Candidature envoyée : l'équipe MIYASHI vous répond vite"); load();
  };
  const invite = async () => {
    const { data, error } = await supabase.rpc("agent_invite_merchant", { p_name: f.name, p_business_type: f.type, p_city: f.city || undefined, p_note: f.note || undefined });
    if (error) return toast.error(errMsg(error));
    const code = (data as { code: string }).code;
    setLast({ code, name: f.name, qr: await QRCode.toDataURL(`${window.location.origin}/rejoindre/${code}`, { margin: 1, width: 220 }) });
    setF({ name: "", type: f.type, city: f.city, note: "" }); load();
  };
  const verify = async () => {
    const { data: shop } = await supabase.from("shops").select("id, name").eq("slug", slug.trim().replace(/^.*\/(b|boutique)\//, "")).maybeSingle();
    if (!shop) return toast.error("Boutique introuvable : collez son adresse MIYASHI");
    if (!confirm(`Confirmez-vous être sur place chez « ${shop.name} » et avoir vu le commerce en activité ?`)) return;
    const { error } = await supabase.rpc("verify_shop_onsite", { p_shop: shop.id });
    if (error) return toast.error(errMsg(error));
    toast.success(`${shop.name} : badge « Vérifié sur place » ajouté`); setSlug(""); load();
  };
  const share = (code: string, name: string) => {
    const link = `${window.location.origin}/rejoindre/${code}`;
    const text = `${name} : votre page MIYASHI est prête. Créez votre compte et récupérez-la ici : ${link}`;
    if (navigator.share) navigator.share({ text, url: link }).catch(() => undefined);
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  if (!user || !s) return <PageShell title="Agent terrain"><div /></PageShell>;
  if (s.status !== "approved") return (
    <PageShell title="Devenir agent terrain MIYASHI" description="Aidez les commerçants de votre quartier à vendre en ligne, et gagnez un bonus pour chaque commerce actif.">
      <Card className="max-w-xl"><CardContent className="space-y-3 p-5">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Vous inscrivez un commerce en 2 minutes : il reçoit un lien pour récupérer sa page.</li>
          <li><strong>1 500 FCFA</strong> crédités à sa première vente.</li>
          <li>Vous vérifiez les boutiques sur place : elles gagnent le badge « Vérifié sur place ».</li>
        </ul>
        {s.status === "pending" ? <p className="rounded-lg bg-primary/10 p-3 text-sm">Candidature reçue (zone : {s.zone}). L'équipe MIYASHI vous répond rapidement.</p> : <>
          <div><Label htmlFor="ag-zone">Votre zone (quartier, ville)</Label><Input id="ag-zone" value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Bè, Lomé" /></div>
          <div><Label htmlFor="ag-why">Pourquoi vous ? (facultatif)</Label><Textarea id="ag-why" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Je connais les commerçants du marché…" /></div>
          <Button onClick={apply} disabled={zone.trim().length < 2}>Envoyer ma candidature</Button>
        </>}
      </CardContent></Card>
    </PageShell>
  );
  return (
    <PageShell wide title="Agent terrain" description={`Zone : ${s.zone}`}>
      <StatGrid>
        <Stat label="Commerces inscrits" value={s.invites} icon={UserPlus} />
        <Stat label="Pages récupérées" value={s.claimed} icon={Store} tone="accent" />
        <Stat label="Commerces actifs" value={s.active} icon={BadgeCheck} tone="warning" />
        <Stat label="Bonus gagnés" value={fcfa(s.earned)} icon={Coins} />
      </StatGrid>
      <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Inscrire un commerce</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div><Label htmlFor="mi-name">Nom du commerce</Label><Input id="mi-name" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Pressing Akwaba" /></div>
            <div><Label htmlFor="mi-type">Activité</Label>
              <select id="mi-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Trade })} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {TRADE_KEYS.map((k) => <option key={k} value={k}>{TRADES[k].label}</option>)}
              </select></div>
            <div><Label htmlFor="mi-city">Ville</Label><Input id="mi-city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
            <div><Label htmlFor="mi-note">Note pour vous (facultatif)</Label><Input id="mi-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="À côté de la pharmacie" /></div>
            <Button onClick={invite} disabled={f.name.trim().length < 2}>Créer l'invitation</Button>
            {last && (
              <div className="rounded-xl border p-3 text-center">
                <p className="text-sm">Faites scanner ce code à <strong>{last.name}</strong>, ou envoyez le lien :</p>
                <img loading="lazy" decoding="async" src={last.qr} alt={`QR d'invitation ${last.code}`} className="mx-auto my-2 h-40 w-40" />
                <p className="font-mono text-lg font-bold">{last.code}</p>
                <Button size="sm" onClick={() => share(last.code, last.name)}><Share2 className="mr-1 h-4 w-4" />Envoyer le lien</Button>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Vérifier une boutique sur place</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">Sur place, devant le commerce en activité, collez l'adresse de sa page.</p>
            <div className="flex gap-2"><Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="miyashi…/b/pressing-akwaba" /><Button onClick={verify} disabled={!slug.trim()}>Vérifier</Button></div>
            <p className="text-xs text-muted-foreground">{s.verified} boutique(s) vérifiée(s). Une fausse vérification entraîne la suspension du compte agent.</p>
          </CardContent>
        </Card>
      </div>
      <h2 className="mb-2 mt-6 font-semibold">Mes inscriptions</h2>
      <div className="divide-y rounded-lg border text-sm">
        {invites.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 p-2">
            <span className="font-mono">{i.code}</span><span className="font-medium">{i.business_name}</span><span className="text-muted-foreground">{TRADES[i.business_type as Trade]?.label}</span>
            <span className="ml-auto">{i.activated_at ? <Badge>Actif</Badge> : i.claimed_by ? <Badge variant="secondary">Page récupérée</Badge> : <Button size="sm" variant="outline" onClick={() => share(i.code, i.business_name)}>Renvoyer</Button>}</span>
          </div>
        ))}
        {!invites.length && <p className="p-3 text-muted-foreground">Aucune inscription pour le moment.</p>}
      </div>
    </PageShell>
  );
}
