// Trust page (#27): how MIYASHI protects buyers, sellers and their data, in plain words.
import { Link } from "react-router-dom";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { GuaranteeBadge } from "@/components/trust/TrustBits";
import { BadgeCheck, Eye, KeyRound, Lock, MessageSquareWarning, Scale, ShieldCheck, Wallet } from "lucide-react";

const PILLARS = [
  { icon: Wallet, title: "Argent bloqué jusqu'à la livraison", text: "Quand vous payez, MIYASHI garde l'argent. Le vendeur ne le reçoit qu'après votre confirmation de réception, ou automatiquement si vous ne signalez rien." },
  { icon: Scale, title: "Litiges arbitrés", text: "Article non conforme, jamais livré, service mal fait : ouvrez un litige en deux clics. Notre équipe tranche et peut vous rembourser en tout ou en partie." },
  { icon: MessageSquareWarning, title: "Anti-arnaque dans la messagerie", text: "Les numéros, liens externes et demandes de paiement hors plateforme sont masqués ou signalés. MIYASHI ne vous demandera jamais un code reçu par SMS." },
  { icon: KeyRound, title: "Comptes protégés", text: "Double authentification, clés d'accès (empreinte, visage), alertes de nouvelle connexion, bouton « Ce n'est pas moi » et codes de secours." },
  { icon: Lock, title: "Retraits sécurisés", text: "Confirmation d'identité avant chaque retrait, numéros de retrait enregistrés (un nouveau numéro attend 48 h), plafonds selon la vérification." },
  { icon: Eye, title: "Données personnelles respectées", text: "Numéros de retrait chiffrés, position GPS retirée des photos, pièces d'identité filigranées et visibles seulement quelques minutes par l'équipe." },
];
const LEVELS = [
  ["0 · Nouveau", "Compte créé, contact pas encore vérifié."],
  ["1 · Contact vérifié", "Téléphone confirmé."],
  ["2 · Identité vérifiée", "Pièce d'identité contrôlée par notre équipe."],
  ["3 · Vendeur confirmé", "Identité vérifiée + 10 ventes réussies, bonne note, pas de litige récent."],
  ["4 · Vendeur d'or", "Tous les critères, et membre depuis plus de 3 mois."],
];

export default function Trust() {
  return (
    <PageShell title="Confiance et sécurité" description="Comment MIYASHI protège votre argent, votre compte et vos données.">
      <div className="space-y-6">
        <GuaranteeBadge />
        <div className="grid gap-3 sm:grid-cols-2">
          {PILLARS.map((p) => (
            <Card key={p.title}><CardContent className="flex gap-3 p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><p.icon className="h-5 w-5" /></span>
              <div><p className="font-semibold">{p.title}</p><p className="mt-1 text-sm text-muted-foreground">{p.text}</p></div>
            </CardContent></Card>
          ))}
        </div>
        <Card><CardContent className="p-4">
          <p className="mb-2 flex items-center gap-2 font-semibold"><BadgeCheck className="h-5 w-5 text-primary" />Niveaux de confiance des vendeurs</p>
          <p className="mb-3 text-sm text-muted-foreground">Chaque vendeur affiche un niveau calculé automatiquement à partir de faits vérifiés. Il ne s'achète pas.</p>
          <ul className="space-y-1.5 text-sm">{LEVELS.map(([l, t]) => <li key={l}><b>{l}</b> — <span className="text-muted-foreground">{t}</span></li>)}</ul>
        </CardContent></Card>
        <Card><CardContent className="space-y-2 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-primary" />Les 4 règles d'or</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Payez toujours dans MIYASHI, jamais par transfert direct au vendeur.</li>
            <li>Ne communiquez jamais un code reçu par SMS ou e-mail, même à « MIYASHI ».</li>
            <li>Confirmez la réception seulement quand vous avez l'article en main.</li>
            <li>Un doute ? Signalez l'annonce ou écrivez au <Link className="text-primary underline" to="/support">support</Link>.</li>
          </ol>
        </CardContent></Card>
        <p className="text-sm text-muted-foreground">Vous avez trouvé une faille de sécurité ? <Link className="text-primary underline" to="/securite/signaler">Signalez-la ici</Link>. État des services : <Link className="text-primary underline" to="/status">page d'état</Link>.</p>
      </div>
    </PageShell>
  );
}
