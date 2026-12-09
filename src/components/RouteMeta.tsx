// Default title and description for every route, so each page has its own meta tags even when the
// page itself does not render a SEOHead. A page's own SEOHead (rendered later) takes precedence.
import { useLocation } from "react-router-dom";
import SEOHead from "@/components/SEOHead";

type Meta = { title: string; description?: string };

// First match wins: put the most specific prefixes first.
const ROUTES: Array<[RegExp, Meta]> = [
  [/^\/checkout\/return/, { title: "Retour de paiement" }],
  [/^\/checkout/, { title: "Paiement de la commande" }],
  [/^\/order-success/, { title: "Commande confirmée" }],
  [/^\/select-driver/, { title: "Choisir un livreur" }],
  [/^\/addresses/, { title: "Mes adresses" }],
  [/^\/agent/, { title: "Espace agent terrain" }],
  [/^\/assistants/, { title: "Assistants IA", description: "Les assistants IA de MIYASHI : aide à la vente, réponses automatiques à vos clients, rédaction d'annonces et recherche par photo." }],
  [/^\/paiements/, { title: "Payer mes factures" }],
  [/^\/bookings/, { title: "Mes réservations" }],
  [/^\/boost/, { title: "Booster mes annonces" }],
  [/^\/campaigns/, { title: "Mes campagnes" }],
  [/^\/compare/, { title: "Comparer des produits", description: "Comparez les prix, l'état et la livraison de plusieurs produits côte à côte sur MIYASHI." }],
  [/^\/create/, { title: "Publier une annonce" }],
  [/^\/disputes/, { title: "Mes litiges" }],
  [/^\/driver-dashboard/, { title: "Espace livreur" }],
  [/^\/driver-registration/, { title: "Devenir livreur", description: "Inscrivez-vous comme livreur MIYASHI : choisissez vos courses, votre zone et soyez payé à chaque livraison." }],
  [/^\/favorites/, { title: "Mes favoris" }],
  [/^\/courses/, { title: "Courses du quotidien", description: "Faites vos courses du quotidien sur MIYASHI : riz, huile, produits frais et essentiels livrés près de chez vous." }],
  [/^\/invoice\//, { title: "Facture" }],
  [/^\/rejoindre\//, { title: "Rejoindre une équipe" }],
  [/^\/messages/, { title: "Messages" }],
  [/^\/ma-marque/, { title: "Ma marque" }],
  [/^\/expeditions/, { title: "Mes expéditions" }],
  [/^\/newsletter/, { title: "Newsletter", description: "Recevez les bons plans, nouveautés et conseils de MIYASHI par e-mail. Désinscription en un clic." }],
  [/^\/oauth\//, { title: "Autoriser une application" }],
  [/^\/offers/, { title: "Mes offres de prix" }],
  [/^\/pickup-partner/, { title: "Espace point relais" }],
  [/^\/formules/, { title: "Formules et tarifs", description: "Les formules MIYASHI pour vendeurs, prestataires et entreprises : commissions, boutique, assistant IA et outils de vente." }],
  [/^\/(privacy|confidentialite)/, { title: "Politique de confidentialité", description: "Comment MIYASHI collecte, utilise et protège vos données personnelles, et comment exercer vos droits." }],
  [/^\/provider-space/, { title: "Espace prestataire" }],
  [/^\/quotes/, { title: "Mes devis" }],
  [/^\/recu\//, { title: "Reçu" }],
  [/^\/reset-password/, { title: "Nouveau mot de passe" }],
  [/^\/savings/, { title: "Mon épargne" }],
  [/^\/alerts/, { title: "Mes alertes de recherche" }],
  [/^\/settings/, { title: "Paramètres" }],
  [/^\/transport\/conduire/, { title: "Conduire ou louer avec MIYASHI", description: "Zems, taxis, chauffeurs et agences de location : inscrivez vos véhicules et recevez des clients. Zem sans commission." }],
  [/^\/transport\/mes-trajets/, { title: "Mes trajets", description: "Vos courses en zem ou en voiture et vos locations, suivies en direct." }],
  [/^\/transport/, { title: "Transport : zem, taxi et location de voiture", description: "Trouvez un zem (moto-taxi) gratuitement, une voiture avec chauffeur ou une location avec ou sans chauffeur, en ville ou hors ville. Prix affiché à l'avance." }],
  [/^\/expedier/, { title: "Expédier un colis", description: "Envoyez un colis partout en ville ou entre villes avec MIYASHI : prix au kilomètre, suivi en direct et remise par code." }],
  [/^\/shop\/manage/, { title: "Gérer ma boutique" }],
  [/^\/status/, { title: "État du service", description: "Disponibilité en temps réel des services MIYASHI : site, paiements, messagerie et livraisons." }],
  [/^\/support/, { title: "Support", description: "Besoin d'aide sur MIYASHI ? Ouvrez un ticket, suivez vos demandes et trouvez les réponses aux questions fréquentes." }],
  [/^\/ticket\//, { title: "Suivi de dépôt" }],
  [/^\/tickets/, { title: "Mes dépôts" }],
  [/^\/caisse/, { title: "Caisse" }],
  [/^\/wallet/, { title: "Mon portefeuille" }],
];

export default function RouteMeta() {
  const { pathname } = useLocation();
  const meta = ROUTES.find(([re]) => re.test(pathname))?.[1];
  if (!meta) return null;
  return <SEOHead title={meta.title} description={meta.description} canonical={pathname} />;
}
