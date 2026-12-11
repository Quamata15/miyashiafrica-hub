// What each space's guide says. Steps are ticked from real data (get_space_progress).
export type SpaceKey = "acheteur" | "vendeur" | "livreur" | "prestataire" | "freelance" | "recruteur" | "conducteur" | "restaurateur" | "immobilier";
export type GuideStep = { key: string; title: string; why: string; action: { label: string; tab?: string; href?: string } };
export type Guide = {
  intro: string;
  steps: GuideStep[];
  how: { title: string; points: string[] }[];
  safety: string[];
  faq: { q: string; a: string }[];
};

const account = {
  name: { key: "name", title: "Indiquez votre nom complet", why: "Vos interlocuteurs savent à qui ils ont affaire.", action: { label: "Mon profil", href: "/profile" } },
  photo: { key: "photo", title: "Ajoutez une photo de profil", why: "Un visage inspire confiance : les profils avec photo reçoivent plus de réponses.", action: { label: "Ajouter", href: "/profile" } },
  phone: { key: "phone", title: "Ajoutez votre numéro", why: "Pour les livraisons, les rendez-vous et les alertes WhatsApp.", action: { label: "Ajouter", href: "/profile" } },
  email: { key: "email_verified", title: "Confirmez votre adresse e-mail", why: "Nécessaire pour récupérer votre compte et recevoir vos reçus.", action: { label: "Paramètres", href: "/settings" } },
  kyc: { key: "kyc", title: "Faites vérifier votre identité", why: "Badge « Vérifié », retraits plus rapides et plus de confiance des clients.", action: { label: "Envoyer mes pièces", href: "/profile?tab=kyc" } },
  mfa: { key: "mfa", title: "Activez la double authentification", why: "Même avec votre mot de passe, personne ne peut entrer sans votre téléphone.", action: { label: "Activer", href: "/settings" } },
} satisfies Record<string, GuideStep>;

export const GUIDES: Record<SpaceKey, Guide> = {
  acheteur: {
    intro: "Achetez des produits et des services en toute sérénité : votre argent reste bloqué chez MIYASHI tant que vous n'avez pas reçu ce que vous avez commandé.",
    steps: [
      account.name, account.phone, account.email,
      { key: "address", title: "Enregistrez une adresse de livraison", why: "Commande en deux clics, livreur qui trouve du premier coup (repère, quartier).", action: { label: "Mes adresses", href: "/addresses" } },
      { key: "wallet", title: "Rechargez votre portefeuille", why: "Payez instantanément en mobile money (TMoney, Flooz, MTN, Wave) ou par carte.", action: { label: "Recharger", href: "/wallet" } },
      { key: "first_order", title: "Passez votre première commande", why: "Le paiement est protégé jusqu'à la réception.", action: { label: "Voir le marché", href: "/marketplace" } },
      { key: "review", title: "Laissez un avis après réception", why: "Vous aidez les autres acheteurs et récompensez les bons vendeurs.", action: { label: "Mes commandes", tab: "commandes" } },
    ],
    how: [
      { title: "Commander", points: ["Choisissez un produit, sa variante (taille, couleur) et la quantité.", "Payez avec votre portefeuille ou en mobile money, ou à la réception dans l'app quand le vendeur l'accepte. Jamais en espèces.", "Négociez si le vendeur accepte les offres, ou rejoignez un achat groupé pour un meilleur prix."] },
      { title: "Votre argent est protégé", points: ["Vous payez toujours sur MIYASHI : jamais d'argent remis en dehors de la plateforme.", "Commande annulée avant l'envoi : vous êtes remboursé. Quand la protection séquestre est active, l'argent reste bloqué jusqu'à 24 h après la livraison.", "Un problème ? Ouvrez un litige depuis la commande : l'argent reste bloqué pendant l'examen."] },
      { title: "Recevoir", points: ["Suivez votre colis en direct : préparation, prise en charge, en route, livré.", "Paiement à la réception : payez dans l'app une fois le colis en main, puis donnez le code à 6 chiffres. Ne donnez jamais d'espèces.", "Point relais : retirez votre colis près de chez vous avec votre code."] },
    ],
    safety: [
      "Ne payez jamais en dehors de MIYASHI : hors de la plateforme, vous perdez la protection du séquestre.",
      "Ne communiquez jamais votre mot de passe ni votre code de remise par message ou par téléphone.",
      "Vérifiez le colis devant le livreur avant de donner votre code.",
      "Un prix beaucoup trop bas ou une demande de paiement « urgent » ? Signalez l'annonce.",
    ],
    faq: [
      { q: "Quand le vendeur est-il payé ?", a: "Au lancement, dès la commande. Quand la protection séquestre est active : à votre confirmation, ou 24 h après la livraison si vous n'avez rien signalé." },
      { q: "Comment me faire rembourser ?", a: "Ouvrez un litige depuis la commande avec photos. Si le litige vous donne raison, le montant revient sur votre portefeuille." },
      { q: "Puis-je annuler ?", a: "Oui, tant que le vendeur n'a pas expédié. Le paiement vous est rendu immédiatement." },
    ],
  },
  vendeur: {
    intro: "Ouvrez votre boutique, vendez dans toute l'Afrique de l'Ouest et soyez payé sur votre portefeuille dès que l'acheteur confirme la réception.",
    steps: [
      { key: "shop", title: "Créez votre boutique", why: "Une page à votre nom avec votre logo, vos horaires et votre adresse de retrait.", action: { label: "Ma boutique", href: "/shop/manage" } },
      { key: "logo", title: "Ajoutez un logo", why: "Votre boutique est reconnue au premier coup d'œil.", action: { label: "Personnaliser", href: "/shop/manage" } },
      { key: "first_product", title: "Publiez votre premier produit", why: "L'assistant peut rédiger l'annonce à partir de vos photos.", action: { label: "Ajouter un produit", href: "/create?type=product" } },
      { key: "photos", title: "Mettez au moins 3 photos par produit", why: "Les annonces avec plusieurs photos se vendent nettement mieux.", action: { label: "Mes produits", tab: "produits" } },
      { key: "five_products", title: "Atteignez 5 produits actifs", why: "Une boutique fournie inspire confiance et apparaît plus souvent.", action: { label: "Ajouter", href: "/create?type=product" } },
      account.kyc,
      { key: "cod", title: "Acceptez le paiement à la réception", why: "Beaucoup d'acheteurs préfèrent payer quand le colis arrive, dans l'app.", action: { label: "Réglages", href: "/shop/manage" } },
      { key: "first_sale", title: "Réalisez votre première vente", why: "Partagez le lien de votre boutique sur WhatsApp et Facebook.", action: { label: "Mes commandes", tab: "commandes" } },
    ],
    how: [
      { title: "Publier", points: ["Photos nettes à la lumière du jour, titre précis (marque, taille, couleur), prix honnête.", "Variantes (taille, couleur) avec leur propre stock et prix.", "Prix dégressifs pour la vente en gros, quantité minimum de commande."] },
      { title: "Expédier", points: ["Préparez la commande dès qu'elle arrive : l'acheteur est prévenu à chaque étape.", "Choisissez un livreur MIYASHI, un point relais ou le retrait en boutique.", "Paiement à la réception : l'acheteur paie dans l'app avant la remise, le livreur vérifie son code."] },
      { title: "Être payé", points: ["Le paiement arrive sur votre portefeuille dès la commande, votre moitié de la commission et des frais de paiement déduite (1 à 2 % de commission + environ 3 % de frais mobile money, partagés avec l'acheteur). Quand la protection séquestre est active : à la confirmation du client, ou 24 h après la livraison.", "Retirez vers votre mobile money depuis le portefeuille.", "Factures automatiques pour chaque commande payée."] },
    ],
    safety: [
      "N'expédiez jamais sans commande payée ou confirmée en paiement à la réception sur MIYASHI.",
      "Ne donnez pas votre numéro pour finaliser hors plateforme : vous perdez la protection en cas de litige.",
      "Gardez une photo du colis emballé : elle sert de preuve en cas de réclamation.",
    ],
    faq: [
      { q: "Combien coûte MIYASHI ?", a: "L'ouverture est gratuite. Une petite commission est prélevée seulement sur ce que vous vendez en ligne : 1 à 2 % sur les ventes de produits (avec les frais de paiement, partagés à moitié avec l'acheteur), 3 à 5 % sur les petites prestations, 5 à 10 % pour les grandes prestations et entreprises (plus les frais de paiement, retirés du paiement du prestataire)." },
      { q: "Quand suis-je payé ?", a: "Au lancement, dès la commande. Quand la protection séquestre est active : à la confirmation de l'acheteur, ou 24 h après la livraison sans réclamation." },
      { q: "Et si l'acheteur ouvre un litige ?", a: "Répondez avec vos preuves (photos, suivi). L'équipe tranche sur les éléments des deux côtés." },
    ],
  },
  livreur: {
    intro: "Livrez dans votre zone à moto, tricycle ou voiture, choisissez vos courses et soyez payé sur votre portefeuille à chaque livraison confirmée.",
    steps: [
      { key: "driver_profile", title: "Créez votre profil de livreur", why: "Zone, véhicule et permis : les vendeurs vous trouvent.", action: { label: "Inscription", href: "/driver-registration" } },
      account.kyc,
      { key: "contract", title: "Signez la charte du livreur", why: "Vos engagements (honnêteté, colis intacts, discrétion) et votre badge.", action: { label: "Signer", href: "/driver-registration" } },
      account.phone,
      { key: "available", title: "Passez en « Disponible »", why: "Vous recevez les demandes de course de votre zone.", action: { label: "Vue d'ensemble", tab: "vue" } },
      { key: "first_delivery", title: "Faites votre première livraison", why: "Acceptez une course, récupérez le colis, livrez.", action: { label: "Courses", tab: "livraisons" } },
      { key: "proof", title: "Enregistrez une preuve de remise", why: "Photo ou code du client : elle vous protège en cas de réclamation.", action: { label: "Courses", tab: "livraisons" } },
    ],
    how: [
      { title: "Accepter une course", points: ["Les demandes de votre zone apparaissent avec la distance et le prix.", "Le supplément de nuit est ajouté automatiquement.", "Regroupez plusieurs colis en une tournée pour gagner plus."] },
      { title: "Livrer", points: ["Vérifiez l'état du colis chez le vendeur avant de partir.", "Chez le client, demandez le code à 6 chiffres ou prenez une photo de la remise.", "N'encaissez jamais d'espèces : le client paie dans l'app, la remise est bloquée tant que ce n'est pas fait."] },
      { title: "Être payé", points: ["Votre part est versée sur votre portefeuille à la livraison confirmée.", "Bonus fidélité selon vos notes (état du colis, ponctualité, politesse).", "Retrait vers mobile money à tout moment."] },
    ],
    safety: [
      "N'ouvrez jamais un colis et ne transportez rien hors d'une course MIYASHI.",
      "Ne remettez pas le colis sans code ou sans photo de remise.",
      "Portez votre casque et respectez le code de la route : aucune course ne vaut un accident.",
      "En cas de problème (client absent, adresse fausse), signalez-le depuis la course.",
    ],
    faq: [
      { q: "Combien je gagne par course ?", a: "Le prix dépend de la distance et du véhicule ; vous le voyez avant d'accepter. MIYASHI garde une commission sur la livraison." },
      { q: "Le client est absent, que faire ?", a: "Appelez-le, patientez quelques minutes puis signalez l'absence depuis la course : le colis repart chez le vendeur ou au point relais." },
    ],
  },
  prestataire: {
    intro: "Proposez vos services (artisanat, beauté, réparation, événementiel, conseil…), vendez des formules, envoyez devis et factures, et gérez vos rendez-vous.",
    steps: [
      { key: "pro_profile", title: "Complétez votre profil pro", why: "Accroche, zone d'intervention, délai de réponse, certifications.", action: { label: "Profil pro", tab: "profil" } },
      account.photo,
      { key: "first_service", title: "Publiez un service", why: "Décrivez ce que vous faites, avec des photos de vos réalisations.", action: { label: "Ajouter", href: "/create?type=service" } },
      { key: "packs", title: "Créez vos formules Basique, Standard, Premium", why: "Le client choisit et paie en un clic, sans aller-retour.", action: { label: "Formules", tab: "formules" } },
      { key: "availability", title: "Indiquez vos disponibilités", why: "Les clients réservent un créneau libre directement.", action: { label: "Agenda", href: "/bookings" } },
      { key: "portfolio", title: "Ajoutez des réalisations", why: "Vos meilleurs travaux rassurent avant la première commande.", action: { label: "Portfolio", href: "/profile" } },
      account.kyc,
      { key: "first_quote", title: "Envoyez votre premier devis", why: "Pour les demandes sur mesure : le client accepte et paie en ligne.", action: { label: "Devis", href: "/quotes" } },
      { key: "first_invoice", title: "Émettez une facture", why: "Numérotée automatiquement, imprimable et envoyée au client.", action: { label: "Factures", tab: "factures" } },
    ],
    how: [
      { title: "Vendre", points: ["Formules à prix fixe : le client paie et le travail démarre.", "Devis sur mesure : lignes, quantités, validité ; accepté en un clic.", "Rendez-vous : le client réserve un créneau dans vos disponibilités."] },
      { title: "Réaliser", points: ["Suivez chaque prestation par étapes (brief, réalisation, livraison, retouches).", "Échangez avec le client dans la messagerie, partagez des photos.", "Le client confirme la fin : l'argent est versé sur votre portefeuille."] },
      { title: "Gérer", points: ["Factures numérotées (F2026-0001…), TVA et remise calculées.", "Liste de vos clients avec leurs commandes et dépenses.", "Statistiques : chiffre d'affaires, devis acceptés, rendez-vous à venir."] },
    ],
    safety: [
      "Faites payer via MIYASHI : le séquestre vous garantit d'être payé pour un travail livré.",
      "Écrivez clairement ce qui est inclus dans chaque formule pour éviter les malentendus.",
      "Une facture émise ne se modifie plus : annulez-la et créez-en une nouvelle si besoin.",
    ],
    faq: [
      { q: "Formule ou devis ?", a: "La formule pour les prestations standard, le devis pour le sur-mesure. Les deux sont payés d'avance et protégés." },
      { q: "Le client conteste la prestation ?", a: "Ouvrez la discussion, proposez une retouche. Sinon, l'équipe examine le litige avec les échanges et les photos." },
    ],
  },
  freelance: {
    intro: "Trouvez des missions et des emplois qui vous correspondent, postulez en quelques minutes et passez vos entretiens en ligne, en direct ou enregistrés.",
    steps: [
      { key: "freelance_profile", title: "Donnez un titre à votre profil", why: "Ex. « Développeuse web React », « Comptable OHADA ».", action: { label: "Profil & CV", tab: "profil" } },
      { key: "skills", title: "Ajoutez au moins 3 compétences", why: "Elles servent à calculer votre correspondance avec chaque offre.", action: { label: "Compléter", tab: "profil" } },
      { key: "languages", title: "Indiquez vos langues", why: "Beaucoup d'offres demandent le français, l'anglais ou une langue locale.", action: { label: "Compléter", tab: "profil" } },
      { key: "cv", title: "Déposez votre CV", why: "Envoyé avec vos candidatures, visible seulement des recruteurs à qui vous postulez.", action: { label: "Déposer", tab: "profil" } },
      { key: "portfolio", title: "Ajoutez des réalisations", why: "Projets, liens, photos : la preuve de votre savoir-faire.", action: { label: "Portfolio", href: "/profile" } },
      account.photo,
      { key: "first_application", title: "Postulez à une offre", why: "Commencez par celles où votre correspondance est la plus haute.", action: { label: "Offres pour vous", tab: "offres" } },
    ],
    how: [
      { title: "Postuler", points: ["Chaque offre affiche votre correspondance : compétences, expérience, langues, lieu.", "Répondez aux questions du recruteur ; certaines sont éliminatoires.", "Suivez l'avancement : reçue, en examen, présélectionnée, entretien, proposition."] },
      { title: "Entretiens", points: ["En direct : rejoignez la salle vidéo à l'heure prévue depuis « Entretiens ».", "Enregistré : répondez aux questions quand vous voulez avant l'échéance, avec un temps de préparation.", "Testez votre caméra et votre micro avant de commencer, dans un endroit calme."] },
      { title: "Travailler", points: ["Mission freelance : devis et paiement sous séquestre, livrables suivis par étapes.", "Emploi : le recruteur vous contacte pour la suite (contrat, date de début)."] },
    ],
    safety: [
      "Un recruteur ne vous demande jamais de payer pour obtenir un poste ou une formation obligatoire.",
      "Ne donnez pas vos codes, votre mot de passe ni vos papiers originaux.",
      "Pour une mission, faites payer via MIYASHI : hors plateforme, aucune garantie de paiement.",
      "Les entretiens enregistrés ne servent qu'au recruteur de l'offre ; votre accord est demandé avant chaque enregistrement.",
    ],
    faq: [
      { q: "Comment est calculée ma correspondance ?", a: "Compétences demandées (50 points), expérience (20), langues (10), lieu (10) et questions (10), plus un bonus pour les atouts. C'est un repère : le recruteur lit toujours votre dossier." },
      { q: "Qui voit mon CV ?", a: "Vous, et seulement les recruteurs des offres auxquelles vous avez postulé." },
      { q: "L'IA décide-t-elle à la place du recruteur ?", a: "Non. Elle résume et évalue le contenu de vos réponses ; la décision appartient au recruteur. Votre apparence, votre accent ou vos émotions ne sont jamais analysés." },
    ],
  },
  recruteur: {
    intro: "Publiez vos offres, recevez des candidatures triées par correspondance, faites passer des entretiens vidéo en direct ou enregistrés et recrutez en équipe.",
    steps: [
      { key: "company", title: "Présentez votre entreprise", why: "Nom, secteur, taille, logo : les candidats postulent plus volontiers.", action: { label: "Entreprise", tab: "entreprise" } },
      { key: "first_job", title: "Publiez votre première offre", why: "Missions, compétences, conditions : plus c'est précis, meilleur est le tri.", action: { label: "Nouvelle offre", tab: "offres" } },
      { key: "screening", title: "Ajoutez des questions de présélection", why: "Ex. « Avez-vous le permis ? » éliminatoire : vous gagnez du temps.", action: { label: "Mes offres", tab: "offres" } },
      { key: "reviewed", title: "Faites avancer une candidature", why: "Le candidat est prévenu à chaque étape : bonne image de votre entreprise.", action: { label: "Candidats", tab: "pipeline" } },
      { key: "interview", title: "Programmez un entretien", why: "En direct en vidéo, ou enregistré avec l'assistant que le candidat passe quand il veut.", action: { label: "Entretiens", tab: "entretiens" } },
      { key: "template", title: "Enregistrez vos messages types", why: "Invitation, refus, proposition : répondez à tous, vite et poliment.", action: { label: "Modèles", tab: "modeles" } },
      account.mfa,
    ],
    how: [
      { title: "Trier les candidatures", points: ["Chaque candidature reçoit une correspondance sur 100, expliquée : compétences trouvées et manquantes, expérience, langues, lieu, questions.", "Les réponses éliminatoires sont signalées ; filtrez par score, étiquette ou note.", "Mode anonyme : nom et photo masqués tant que la candidature n'est pas présélectionnée, pour un tri plus équitable.", "Analyse détaillée : points forts, points d'attention et questions à poser (plus fine avec l'IA activée)."] },
      { title: "Entretiens", points: ["Vidéo en direct dans le navigateur, sans logiciel : lien envoyé au candidat, grille d'évaluation pendant l'appel.", "Entretien enregistré : vos questions (ou celles générées pour le poste), temps de préparation et de réponse, transcription.", "Rapport : note par réponse, mots-clés attendus, exemple concret, résultat, débit et hésitations, et un bilan à confirmer en écoutant les vidéos."] },
      { title: "Décider", points: ["Comparez les candidats côte à côte, notez-les, ajoutez des notes privées.", "Déplacez plusieurs candidatures à la fois avec un message type.", "Vivier : retrouvez et contactez les talents ouverts aux opportunités."] },
    ],
    safety: [
      "La décision reste humaine : les scores et rapports sont une aide, pas un verdict.",
      "N'évaluez jamais l'âge, le genre, l'origine, la religion ou la situation familiale : c'est discriminatoire et interdit.",
      "MIYASHI n'analyse ni les visages ni les émotions : ces techniques sont peu fiables et biaisées.",
      "Ne demandez jamais d'argent à un candidat. Toute offre qui le fait est supprimée.",
    ],
    faq: [
      { q: "Comment fonctionne le score ?", a: "Il compare l'offre au profil : compétences (pondérables de 1 à 3), expérience minimale, langues, lieu et questions. Modifiez vos critères puis « Recalculer » pour mettre à jour toutes les candidatures." },
      { q: "Les candidats voient-ils mes notes ?", a: "Non. Ils voient l'étape de leur candidature et les messages que vous choisissez de leur envoyer." },
      { q: "Faut-il une clé IA ?", a: "Non : le tri, les questions et les rapports fonctionnent avec des règles. L'IA ajoute des résumés et des évaluations plus fines une fois activée par l'administrateur." },
    ],
  },
  conducteur: {
    intro: "Gagnez de l'argent avec votre moto, votre voiture ou votre flotte : courses en ville, trajets hors ville, location avec ou sans chauffeur. Le client paie dans l'app, jamais en espèces.",
    steps: [
      account.name, account.photo, account.phone,
      { key: "vehicle", title: "Enregistrez votre véhicule", why: "Moto, tricycle, voiture, minibus : marque, plaque, places et tarifs.", action: { label: "Mes véhicules", href: "/transport/conduire" } },
      { key: "vehicle_photo", title: "Ajoutez une photo du véhicule", why: "Le client reconnaît son véhicule à l'arrivée : plus de confiance, moins d'annulations.", action: { label: "Ajouter", href: "/transport/conduire" } },
      { key: "documents", title: "Faites vérifier vos documents", why: "Permis, carte grise et assurance vérifiés : badge « Documents vérifiés » et plus de courses.", action: { label: "Mes documents", href: "/transport/chauffeur" } },
      { key: "vehicle_approved", title: "Attendez la validation du véhicule", why: "L'équipe MIYASHI vérifie la plaque et les photos, en général dans la journée.", action: { label: "Voir l'état", href: "/transport/conduire" } },
      { key: "wallet", title: "Gardez 500 F sur votre portefeuille", why: "La commission MIYASHI est prélevée à chaque course terminée.", action: { label: "Recharger", href: "/wallet" } },
      { key: "online", title: "Passez « en ligne »", why: "Vous recevez les demandes de courses autour de vous.", action: { label: "Me mettre en ligne", href: "/transport/chauffeur" } },
      { key: "first_trip", title: "Terminez votre première course", why: "Votre note commence à compter : les clients choisissent les mieux notés.", action: { label: "Courses ouvertes", href: "/transport/chauffeur" } },
      { key: "agency", title: "Vous avez plusieurs véhicules ? Créez votre agence", why: "Flotte, chauffeurs salariés, part du chauffeur, entretien et contrôles techniques.", action: { label: "Mon agence", href: "/transport/entreprise" } },
    ],
    how: [
      { title: "Courses", points: ["Zem, taxi ou voiture avec chauffeur : vous voyez le départ, l'arrivée, le prix et la distance avant d'accepter.", "Le prix suit le tarif au kilomètre, majoré la nuit et hors ville.", "Au départ, le client partage son trajet ; un bouton SOS protège le client et le conducteur."] },
      { title: "Location", points: ["Proposez votre véhicule à l'heure, au jour, à la semaine ou au mois, avec ou sans chauffeur.", "La caution est bloquée dans l'app et rendue à la restitution du véhicule.", "Le calendrier évite les doubles réservations."] },
      { title: "Être payé", points: ["Le client paie dans l'app (portefeuille, mobile money ou carte), au départ ou à l'arrivée : jamais en espèces.", "Vos gains arrivent sur votre portefeuille à la fin de la course.", "Retirez vers votre numéro mobile money."] },
    ],
    safety: [
      "N'acceptez jamais d'espèces : sans paiement dans l'app, la course n'est ni protégée ni assurée.",
      "Vérifiez le nom du client et le code de la course avant de démarrer.",
      "En cas de danger, utilisez le bouton SOS : l'équipe MIYASHI et le contact d'urgence sont prévenus.",
      "Gardez vos documents à jour : un document expiré met le véhicule hors ligne.",
    ],
    faq: [
      { q: "Livreur et Conducteur, c'est pareil ?", a: "Non. Livreur transporte des colis et des commandes ; Conducteur transporte des personnes et loue des véhicules. Les deux espaces vont très bien ensemble, avec le même véhicule." },
      { q: "Combien prend MIYASHI ?", a: "Une commission sur chaque course ou location terminée, affichée avant que vous acceptiez." },
      { q: "Je ne conduis pas, je loue seulement ?", a: "Ouvrez quand même l'espace Conducteur : il couvre aussi la location sans chauffeur et les agences de location." },
    ],
  },
  restaurateur: {
    intro: "Mettez votre restaurant, maquis, fast-food ou cantine en ligne : une page à votre image, votre carte avec les prix, les plats du jour, les commandes à table, à emporter et livrées, payées dans l'app.",
    steps: [
      account.name, account.phone,
      { key: "place", title: "Créez votre établissement", why: "Nom, type (maquis, restaurant, fast-food…), quartier, repère et horaires.", action: { label: "Créer mon restaurant", href: "/restaurants/gestion" } },
      { key: "logo", title: "Ajoutez un logo et une photo de couverture", why: "C'est la première chose que voient les clients dans l'annuaire.", action: { label: "Réglages", href: "/restaurants/gestion?onglet=reglages" } },
      { key: "page", title: "Personnalisez votre page", why: "Thème en tissu africain, slogan, annonce, votre histoire et vos plats signature.", action: { label: "Ma page", href: "/restaurants/gestion?onglet=page" } },
      { key: "menu", title: "Mettez au moins 5 plats sur la carte", why: "Prix, options (piment, accompagnement), allergènes et disponibilité par jour.", action: { label: "Ma carte", href: "/restaurants/gestion?onglet=carte" } },
      { key: "item_photos", title: "Ajoutez des photos de vos plats", why: "Un plat en photo se commande beaucoup plus.", action: { label: "Ma carte", href: "/restaurants/gestion?onglet=carte" } },
      { key: "published", title: "Mettez votre page en ligne", why: "Votre restaurant apparaît dans l'annuaire et sur la carte.", action: { label: "Réglages", href: "/restaurants/gestion?onglet=reglages" } },
      { key: "special", title: "Publiez un plat du jour", why: "Les clients qui vous suivent sont prévenus chaque matin.", action: { label: "Plats du jour", href: "/restaurants/gestion?onglet=jour" } },
      { key: "hygiene", title: "Faites vérifier votre hygiène", why: "Badge « Hygiène vérifiée » sur votre page.", action: { label: "Envoyer le document", href: "/restaurants/gestion?onglet=reglages" } },
      { key: "first_order", title: "Servez votre première commande", why: "Imprimez le QR de table : le client commande et paie depuis sa table.", action: { label: "Commandes", href: "/restaurants/gestion?onglet=commandes" } },
    ],
    how: [
      { title: "Votre page", points: ["Choisissez un thème (kente, indigo, bogolan…), une mise en page et l'ordre des rubriques.", "Mettez en avant jusqu'à 6 plats signature et une annonce (fermeture, nouveauté, promo).", "Aperçu en direct pendant que vous modifiez."] },
      { title: "Carte et prix", points: ["Catégories, plats, options payantes, piment, allergènes, horaires de service par plat.", "Changez tous les prix d'un coup (+10 %, -5 %) avec un arrondi à 25, 50 ou 100 F.", "Limite de portions par jour pour les plats qui partent vite."] },
      { title: "Commandes et paiement", points: ["Sur place (QR de table), à emporter (code de retrait) ou livrée par un livreur MIYASHI.", "Le client paie dans l'app avant, ou à la fin du repas dans l'app : jamais en espèces.", "Écran cuisine en temps réel, réservations avec acompte, carnets de repas et fidélité."] },
    ],
    safety: [
      "N'encaissez jamais d'espèces : le paiement dans l'app protège le client et vous.",
      "Un livreur ne repart qu'avec le bon code de retrait.",
      "Signalez tout comportement anormal depuis la commande.",
    ],
    faq: [
      { q: "Mon équipe a-t-elle besoin de l'espace Restaurateur ?", a: "Non. Invitez vos serveurs, caissiers et cuisiniers depuis Réglages : ils utilisent votre restaurant avec leur propre compte, sans ouvrir d'espace." },
      { q: "Pourquoi pas Livreur en plus ?", a: "Un livreur voit les commandes des restaurants voisins et valide les remises : un restaurateur ne peut pas livrer pour ses concurrents. Les livreurs MIYASHI livrent pour vous." },
      { q: "Je vends aussi des sauces et des épices en bocal.", a: "Ouvrez aussi l'espace Vendeur : vos produits partent dans toute la sous-région." },
    ],
  },
  immobilier: {
    intro: "Propriétaire, gestionnaire ou agence : publiez vos biens à louer ou à vendre, organisez les visites, choisissez vos locataires et encaissez loyers et cautions dans l'app.",
    steps: [
      account.name, account.phone, account.kyc,
      { key: "first_listing", title: "Publiez votre premier bien", why: "Photos, plan, prix, charges, caution et avance en mois : tout est clair pour le locataire.", action: { label: "Publier un bien", href: "/immobilier/publier" } },
      { key: "published", title: "Faites valider l'annonce", why: "L'équipe MIYASHI vérifie l'annonce ; avec votre identité vérifiée, elle part en ligne sans attente.", action: { label: "Mes biens", href: "/immobilier/gestion" } },
      { key: "docs", title: "Faites vérifier le titre de propriété", why: "Badge « Documents vérifiés » : les locataires évitent les arnaques et vous choisissent.", action: { label: "Mes biens", href: "/immobilier/gestion" } },
      { key: "agency", title: "Agence ou gestionnaire ? Créez votre vitrine", why: "Une page d'agence avec toutes vos annonces, vos agents et vos services.", action: { label: "Mon agence", href: "/immobilier/gestion?onglet=agence" } },
      { key: "page", title: "Personnalisez votre vitrine", why: "Thème, slogan, annonce et biens mis en avant.", action: { label: "Ma vitrine", href: "/immobilier/gestion?onglet=page" } },
      { key: "visit", title: "Confirmez une visite", why: "Sur place ou en vidéo, au créneau qui vous convient.", action: { label: "Visites", href: "/immobilier/gestion?onglet=visites" } },
      { key: "deal", title: "Signez votre premier contrat", why: "Caution et avance bloquées dans l'app, loyers rappelés et payés chaque mois.", action: { label: "Contrats", href: "/immobilier/gestion?onglet=contrats" } },
    ],
    how: [
      { title: "Publier", points: ["Location longue durée, courte durée ou vente : appartement, maison, villa, terrain, bureau, boutique.", "Jusqu'à 20 photos, une vidéo et le plan.", "Le prix est affiché avec les charges, la caution et l'avance : pas de surprise à la visite."] },
      { title: "Louer", points: ["Les candidats envoient leur dossier dans l'app ; vous acceptez celui qui vous convient.", "Caution et avance payées dans l'app et bloquées jusqu'à la remise des clés.", "Loyers payés chaque mois dans l'app, avec rappels automatiques et quittances."] },
      { title: "Vendre", points: ["Acompte bloqué dans l'app pendant les démarches.", "Documents vérifiés par l'équipe MIYASHI.", "Votre vitrine d'agence rassemble tous vos biens."] },
    ],
    safety: [
      "Ne demandez jamais de « frais de visite » en espèces : tout passe par l'app.",
      "Ne publiez que des biens que vous avez le droit de louer ou de vendre.",
      "Les coordonnées ne s'échangent pas sur les annonces : la messagerie de l'app protège tout le monde.",
    ],
    faq: [
      { q: "Je loue juste un studio, dois-je être une agence ?", a: "Non. Un particulier publie ses biens avec l'espace Immobilier, sans créer d'agence." },
      { q: "Mes agents ouvrent-ils l'espace ?", a: "Oui : un agent publie des annonces en son nom, il ouvre donc l'espace Immobilier puis rejoint votre agence avec le code d'invitation." },
      { q: "Puis-je aussi proposer le ménage ou les déménagements ?", a: "Oui, ouvrez l'espace Prestataire : il va très bien avec Immobilier." },
    ],
  },
};
