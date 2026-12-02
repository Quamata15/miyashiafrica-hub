// Privacy and cookie policy (/confidentialite), with the annex of the reader's country,
// the rights form and the legal notice (#editeur).
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { COOKIES, COUNTRY_LAWS, PRIVACY_EMAIL, PRIVACY_VERSION, PROCESSORS, REGIONAL_TEXTS, RETENTION } from "@/lib/legal";
import { resetCookieConsent } from "@/components/layout/CookieConsent";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const RIGHTS: [string, string, string][] = [
  ["access", "Accès", "Savoir quelles données nous avons sur vous et en recevoir une copie."],
  ["rectification", "Rectification", "Corriger une donnée inexacte ou incomplète."],
  ["deletion", "Effacement", "Faire supprimer vos données (sauf celles que la loi nous oblige à garder)."],
  ["objection", "Opposition", "Vous opposer à un usage, notamment la prospection, à tout moment et sans justification."],
  ["portability", "Portabilité", "Récupérer vos données dans un format lisible pour les confier à un autre service."],
  ["restriction", "Limitation", "Geler l'utilisation de vos données pendant l'examen d'une contestation."],
];

const H = ({ id, children }: { id?: string; children: React.ReactNode }) => <h2 id={id} className="scroll-mt-24 pt-2 text-xl font-display font-bold">{children}</h2>;

export default function Privacy() {
  const { user } = useAuth();
  const { hash } = useLocation();
  const [country, setCountry] = useState(() => { try { return localStorage.getItem("miyashi_country") || "TG"; } catch { return "TG"; } });
  const [kind, setKind] = useState("access");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const law = COUNTRY_LAWS.find((c) => c.code === country) ?? COUNTRY_LAWS[0];

  useEffect(() => { if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 100); }, [hash]);

  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("submit_data_request", { p_kind: kind, p_message: msg || undefined });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    setMsg(""); toast.success("Demande envoyée : réponse sous 30 jours au plus tard, dans vos notifications.");
  };

  return (
    <PageShell title="Confidentialité et cookies" description={`Comment MIYASHI protège vos données personnelles · version ${PRIVACY_VERSION}`}>
      <div className="space-y-5 text-sm leading-relaxed text-muted-foreground [&_b]:text-foreground">
        <Card><CardContent className="space-y-2 p-5">
          <p className="font-semibold text-foreground">L'essentiel</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Nous collectons seulement ce qui sert à acheter, vendre, livrer, recruter et sécuriser la plateforme.</li>
            <li><b>Nous ne vendons pas vos données.</b> Les outils publicitaires de Google et Meta ne s'activent qu'avec votre accord « Publicité », pour mesurer l'efficacité de nos annonces.</li>
            <li>Vos coordonnées (téléphone, e-mail) ne sont pas montrées aux autres utilisateurs : tout passe par la messagerie MIYASHI.</li>
            <li>Vous pouvez télécharger, corriger ou supprimer vos données à tout moment.</li>
          </ul>
        </CardContent></Card>

        <H id="responsable">1. Qui est responsable de vos données</H>
        <p><b>MIYASHI</b>, plateforme éditée par <b>ASHIZAN Group</b>, Lomé (Togo), est responsable du traitement. Pour toute question sur vos données :
          le formulaire en bas de page, ou <a className="text-primary underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> (référent protection des données).</p>

        <H>2. Les données que nous traitons, et pourquoi</H>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs">
          <thead><tr className="border-b text-foreground"><th className="py-2 pr-2">Données</th><th className="py-2 pr-2">Usage</th><th className="py-2">Base légale</th></tr></thead>
          <tbody className="[&_td]:py-2 [&_td]:pr-2 [&_tr]:border-b [&_tr]:border-foreground/5 align-top">
            <tr><td>Nom, e-mail, téléphone, mot de passe (chiffré)</td><td>Créer et sécuriser votre compte</td><td>Contrat</td></tr>
            <tr><td>Adresses de livraison, position au moment de la commande</td><td>Livrer, calculer les frais, proposer ce qui est proche (25 km)</td><td>Contrat ; consentement pour la position</td></tr>
            <tr><td>Commandes, paiements, portefeuille, factures</td><td>Exécuter les ventes, payer les vendeurs et livreurs, comptabilité</td><td>Contrat ; obligation légale</td></tr>
            <tr><td>Pièces d'identité, selfie (KYC)</td><td>Vérifier les vendeurs, livreurs et retraits, lutter contre la fraude et le blanchiment</td><td>Obligation légale ; intérêt légitime</td></tr>
            <tr><td>Messages, avis, litiges, preuves de livraison</td><td>Service client, médiation, sécurité, masquage des coordonnées</td><td>Contrat ; intérêt légitime</td></tr>
            <tr><td>Position du livreur pendant une course</td><td>Suivi en direct par l'acheteur</td><td>Contrat (effacée après 30 jours)</td></tr>
            <tr><td>CV, réponses d'entretien, vidéo</td><td>Candidatures ; tri et questions assistés par IA</td><td>Consentement ; mesures précontractuelles</td></tr>
            <tr><td>Produits consultés, préférences</td><td>Statistiques des vendeurs, recommandations</td><td>Consentement (cookies)</td></tr>
            <tr><td>E-mail ou téléphone pour les bons plans</td><td>Lettre d'information, offres</td><td>Consentement, retirable à tout moment</td></tr>
            <tr><td>Journaux techniques, signaux de fraude</td><td>Sécurité, prévention des arnaques, disponibilité du service</td><td>Intérêt légitime</td></tr>
          </tbody>
        </table></div>

        <H>3. Intelligence artificielle</H>
        <p>Des assistants IA aident à rédiger des annonces, trier des CV, préparer des entretiens et modérer les contenus. <b>Aucune décision importante n'est prise
          par l'IA seule</b> : un recruteur, un vendeur ou un membre de l'équipe MIYASHI décide, et vous pouvez demander une révision humaine. Les pièces d'identité,
          paiements et données sensibles ne sont jamais envoyés aux services d'IA gratuits.</p>

        <H>4. Qui reçoit vos données</H>
        <p>Seulement les personnes qui en ont besoin : le vendeur et le livreur d'une commande (adresse de livraison, au moment de la livraison), l'équipe MIYASHI
          habilitée, et nos sous-traitants, liés par contrat et tenus à la confidentialité :</p>
        <ul className="list-disc space-y-1 pl-5">{PROCESSORS.map((p) => <li key={p.name}><b>{p.name}</b> — {p.role} ({p.where})</li>)}</ul>
        <p>Nous répondons aussi aux demandes des autorités judiciaires ou administratives quand la loi l'impose.</p>

        <H>5. Transferts hors de votre pays</H>
        <p>Nos serveurs principaux sont dans l'Union européenne (Paris), qui offre un niveau de protection reconnu. Certains sous-traitants sont aux États-Unis.
          Ces transferts sont encadrés par des clauses contractuelles et, quand la loi de votre pays l'exige, par l'autorisation de l'autorité de protection.</p>

        <H>6. Combien de temps nous gardons vos données</H>
        <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-xs"><tbody className="[&_td]:py-1.5 [&_td]:pr-2 [&_tr]:border-b [&_tr]:border-foreground/5 align-top">
          {RETENTION.map(([k, v]) => <tr key={k}><td className="font-medium text-foreground">{k}</td><td>{v}</td></tr>)}
        </tbody></table></div>
        <p>L'effacement est automatique chaque nuit selon ces durées.</p>

        <H>7. Sécurité</H>
        <p>Connexions chiffrées (HTTPS), mots de passe chiffrés, accès cloisonnés par rôle (chaque utilisateur ne voit que ses données), double authentification
          pour l'administration, pièces d'identité dans un espace privé, sauvegardes chiffrées, journal des actions des administrateurs. En cas de violation
          de données présentant un risque, nous prévenons l'autorité compétente dans les délais légaux (72 heures au plus pour le Nigeria et l'Europe) et les
          personnes concernées sans délai.</p>

        <H>8. Mineurs</H>
        <p>Il faut avoir <b>18 ans ou plus</b> pour créer un compte, acheter, vendre ou être payé sur MIYASHI. Nous supprimons un compte ouvert par un mineur dès que nous l'apprenons.</p>

        <H id="cookies">9. Cookies et stockage du navigateur</H>
        <p>Les éléments indispensables fonctionnent sans accord. La mesure d'audience et la personnalisation n'ont lieu qu'avec votre accord, refusable aussi
          facilement qu'acceptable ; votre choix dure 13 mois. Les cookies publicitaires (Google Ads, Meta Pixel) ne sont déposés qu'avec votre accord « Publicité » :
          ils servent à savoir si un achat ou une inscription vient d'une de nos annonces. Vous pouvez changer d'avis à tout moment avec le bouton ci-dessous ou dans vos paramètres.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs">
          <thead><tr className="border-b text-foreground"><th className="py-2 pr-2">Nom</th><th className="py-2 pr-2">Utilité</th><th className="py-2 pr-2">Type</th><th className="py-2">Durée</th></tr></thead>
          <tbody className="[&_td]:py-1.5 [&_td]:pr-2 [&_tr]:border-b [&_tr]:border-foreground/5 align-top">
            {COOKIES.map((c) => <tr key={c.name}><td className="font-mono text-foreground">{c.name}</td><td>{c.purpose}</td><td>{c.kind}</td><td>{c.duration}</td></tr>)}
          </tbody>
        </table></div>
        <Button variant="outline" size="sm" onClick={() => { resetCookieConsent(); toast.message("Faites votre choix en bas de l'écran"); }}>Modifier mes choix de cookies</Button>

        <H id="droits">10. Vos droits</H>
        <ul className="space-y-1">{RIGHTS.map(([, l, d]) => <li key={l}><b>{l}</b> : {d}</li>)}</ul>
        <p>Vous pouvez aussi retirer un consentement à tout moment, et donner des directives sur le sort de vos données après votre décès.
          Raccourcis : <Link to="/settings" className="text-primary underline">télécharger mes données</Link> · <Link to="/profile" className="text-primary underline">supprimer mon compte</Link> · lien de désinscription dans chaque e-mail.</p>
        <Card><CardContent className="space-y-3 p-5">
          <p className="font-semibold text-foreground">Faire une demande</p>
          {user && !user.is_anonymous ? (<>
            <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type de demande" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
              {RIGHTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="other">Autre question</option>
            </select>
            <Textarea rows={3} maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Précisez votre demande (facultatif)" />
            <Button onClick={send} disabled={busy}>{busy ? "Envoi…" : "Envoyer ma demande"}</Button>
            <p className="text-xs">Réponse dans un délai d'un mois au plus. Nous pouvons vous demander de confirmer votre identité.</p>
          </>) : <p>Connectez-vous pour faire une demande depuis votre compte, ou écrivez à <a className="text-primary underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.</p>}
        </CardContent></Card>

        <H id="pays">11. Lois applicables et réclamation auprès d'une autorité</H>
        <label className="flex items-center gap-2 text-foreground">Votre pays :
          <select value={country} onChange={(e) => setCountry(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            {COUNTRY_LAWS.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <Card><CardContent className="space-y-1 p-4">
          <p className="font-semibold text-foreground">{law.name}</p>
          <p><b>Texte :</b> {law.law}</p>
          <p><b>Autorité de contrôle :</b> {law.authority}</p>
          <p>{law.notes}</p>
          <p className="text-xs">Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir cette autorité, après nous avoir contactés ou directement.</p>
        </CardContent></Card>
        <p>Textes communs : {REGIONAL_TEXTS.join(" ; ")}.</p>

        <H id="editeur">12. Mentions légales</H>
        <p><b>Éditeur :</b> ASHIZAN Group, MIYASHI — Lomé, Togo. <b>Contact :</b> {PRIVACY_EMAIL}.
          <b> Hébergement :</b> Supabase Inc. (données, Union européenne) et Vercel Inc. (site). <b>Conditions :</b> <Link to="/terms" className="text-primary underline">conditions d'utilisation</Link>.</p>

        <H>13. Modifications</H>
        <p>Nous vous prévenons avant toute modification importante de cette politique. La version en vigueur et sa date figurent en haut de la page.</p>
      </div>
    </PageShell>
  );
}
