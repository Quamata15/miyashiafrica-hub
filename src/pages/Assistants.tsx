// "Assistants IA": the platform assistant (everyone) and the personal assistant linked to the user's
// profile (sellers, providers, freelancers), plus where to find the other AI tools.
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { openAssistant, usePlatformAssistant } from "@/lib/assistant";
import PageShell from "@/components/layout/PageShell";
import AssistantSettings, { useAssistantStatus } from "@/components/seller/AssistantSettings";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bot, Camera, Check, FileText, Languages, MessageCircle, PenLine, Sparkles, Tag, UserSearch } from "lucide-react";

const TOOLS = [
  { icon: PenLine, title: "Rédaction de fiche produit", text: "Une photo suffit : titre, description, catégorie et mots-clés proposés.", href: "/create?type=product", cta: "Publier un produit" },
  { icon: Tag, title: "Prix conseillé", text: "Une fourchette de prix d'après les annonces semblables, au moment de publier.", href: "/create?type=product", cta: "Essayer" },
  { icon: Camera, title: "Recherche par photo", text: "Photographiez un article : MIYASHI trouve les annonces qui lui ressemblent.", href: "/marketplace", cta: "Rechercher" },
  { icon: Languages, title: "Traduction des messages", text: "Traduisez un message reçu en français, anglais, éwé, yoruba, haoussa, wolof…", href: "/messages", cta: "Mes messages" },
  { icon: UserSearch, title: "Tri de CV et entretien IA", text: "Pour les recruteurs : CV classés selon l'offre, questions et compte rendu d'entretien.", href: "/dashboard?espace=recruteur", cta: "Espace recruteur" },
];

export default function Assistants() {
  const { user } = useAuth();
  const platform = usePlatformAssistant();
  const [status, reload] = useAssistantStatus();
  const personalLabel = !user ? null : !status ? "…" : status.enabled ? "Actif" : status.configured ? "En pause" : status.eligible ? "À configurer" : "Profil pro requis";

  return (
    <PageShell wide title="Assistants IA" description="L'assistant MIYASHI répond à vos questions ; votre assistant personnel répond à vos clients.">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="relative overflow-hidden border-primary/30">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/15 blur-2xl" aria-hidden />
            <CardContent className="relative space-y-3 p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-amber-600 text-primary-foreground shadow-card"><Sparkles className="h-6 w-6" /></span>
                <div><p className="font-display text-lg font-bold">{platform?.name ?? "Assistant MIYASHI"}</p><Badge variant="secondary" className="gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Pour tout le monde · gratuit</Badge></div>
              </div>
              <p className="text-sm text-muted-foreground">Suivi de vos commandes et colis, paiements, livraison, litiges, fonctionnement du site. Il est aussi accessible partout avec le bouton <strong>« Une question ? »</strong> en bas à droite.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => openAssistant()}><MessageCircle className="mr-1.5 h-4 w-4" />Discuter</Button>
                {(platform?.suggestions ?? []).slice(0, 2).map((s) => <Button key={s} variant="outline" size="sm" className="h-10" onClick={() => openAssistant(s)}>{s}</Button>)}
              </div>
            </CardContent>
          </Card>

          <Card className="relative overflow-hidden">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-500/10 blur-2xl" aria-hidden />
            <CardContent className="relative space-y-3 p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-600 text-white shadow-card"><Bot className="h-6 w-6" /></span>
                <div><p className="font-display text-lg font-bold">Mon assistant personnel</p>{personalLabel && <Badge variant={status?.enabled ? "default" : "outline"}>{personalLabel}</Badge>}</div>
              </div>
              <p className="text-sm text-muted-foreground">Lié à votre profil vendeur, prestataire ou freelance : il répond à vos clients dans la messagerie, 24 h/24, avec vos produits, vos services, vos prix et vos consignes, et leur propose un lien de commande ou de réservation.</p>
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {["N'invente ni prix ni stock", "Paiement toujours sur MIYASHI", "Vous passe la main si besoin", "Testable avant de l'activer"].map((x) => <li key={x} className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-600" />{x}</li>)}
              </ul>
              {user && status?.eligible && <Button variant="outline" asChild><a href="#mon-assistant">Configurer</a></Button>}
            </CardContent>
          </Card>
        </div>

        <section id="mon-assistant" className="scroll-mt-24 space-y-3">
          <h2 className="font-display text-xl font-bold">Mon assistant personnel</h2>
          {!user ? (
            <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
              <p>Connectez-vous pour créer votre assistant.</p>
              <Button asChild><Link to={`/auth?next=${encodeURIComponent("/assistants")}`}>Se connecter</Link></Button>
            </CardContent></Card>
          ) : !status ? <p className="text-sm text-muted-foreground">Chargement…</p>
            : !status.eligible ? (
              <Card><CardContent className="space-y-3 p-5 text-sm">
                <p>L'assistant personnel répond aux clients d'un <strong>vendeur</strong>, d'un <strong>prestataire</strong> ou d'un <strong>freelance</strong>. Activez l'un de ces espaces, ajoutez vos produits ou services, puis revenez ici pour le régler et le tester.</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild><Link to="/dashboard?gerer=1">Activer un espace pro</Link></Button>
                  <Button variant="outline" asChild><Link to="/formules">Voir les formules</Link></Button>
                </div>
              </CardContent></Card>
            ) : (
              <>
                {status.shop && <p className="text-sm text-muted-foreground">Rattaché à votre boutique <Link to={`/boutique/${status.shop.slug}`} className="font-medium text-primary underline">{status.shop.name}</Link> · {status.products} produit(s), {status.services} service(s).</p>}
                {!status.shop && <p className="text-sm text-muted-foreground">Rattaché à votre profil · {status.products} produit(s), {status.services} service(s).</p>}
                <AssistantSettings status={status} onSaved={reload} />
              </>
            )}
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold">Les autres outils IA de MIYASHI</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map((t) => (
              <Card key={t.title} className="transition hover:border-primary/40">
                <CardContent className="flex h-full flex-col gap-2 p-4">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><t.icon className="h-4 w-4" /></span>
                  <p className="font-semibold">{t.title}</p>
                  <p className="flex-1 text-sm text-muted-foreground">{t.text}</p>
                  <Link to={t.href} className="text-sm font-medium text-primary hover:underline">{t.cta} →</Link>
                </CardContent>
              </Card>
            ))}
            <Card><CardContent className="flex h-full flex-col gap-2 p-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><FileText className="h-4 w-4" /></span>
              <p className="font-semibold">Vos données</p>
              <p className="flex-1 text-sm text-muted-foreground">Vos commandes et votre solde ne sont transmis qu'à des services d'IA avec qui MIYASHI a un accord. Détails dans la politique de confidentialité.</p>
              <Link to="/privacy" className="text-sm font-medium text-primary hover:underline">Confidentialité →</Link>
            </CardContent></Card>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
