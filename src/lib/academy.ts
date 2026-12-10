// Lot 16 · Académie MIYASHI : leçons de 2 minutes. Les bonnes réponses sont vérifiées par la base
// (complete_lesson) ; l'ordre des options ici doit correspondre aux clés côté serveur.
export type Lesson = { id: string; title: string; minutes: number; for: string; body: string[]; quiz: { q: string; options: string[] }[] };

export const LESSONS: Lesson[] = [
  {
    id: "paiement-app", title: "Payer et être payé dans l'app", minutes: 2, for: "Tout le monde",
    body: [
      "Sur MIYASHI, tout se paie dans l'app : portefeuille, Mobile Money ou carte. Les espèces ne sont plus acceptées, même à la livraison.",
      "Quand vous payez, l'argent est bloqué par MIYASHI jusqu'à la réception. Le vendeur est payé quand vous confirmez que tout va bien.",
      "Si un vendeur ou un livreur vous demande de payer en dehors de l'app, refusez et signalez-le : vous ne seriez plus protégé.",
    ],
    quiz: [
      { q: "Le livreur arrive et demande à être payé en espèces. Que faites-vous ?", options: ["Je paie en espèces pour aller vite", "Je refuse et je paie dans l'app, puis je signale la demande", "Je donne la moitié en espèces"] },
      { q: "Quand le vendeur reçoit-il l'argent d'une commande ?", options: ["Quand la réception est confirmée", "Dès que je clique sur Commander", "Jamais, MIYASHI garde tout"] },
      { q: "Quel moyen de paiement n'existe plus sur MIYASHI ?", options: ["Le portefeuille", "Le Mobile Money", "Les espèces"] },
    ],
  },
  {
    id: "securite-compte", title: "Protéger son compte", minutes: 2, for: "Tout le monde",
    body: [
      "Activez la double vérification (application d'authentification) dans Sécurité : même avec votre mot de passe, personne ne pourra entrer.",
      "MIYASHI ne vous demandera jamais votre code par téléphone, SMS ou WhatsApp. Un code reçu ne se partage avec personne.",
      "Le mode coffre bloque les retraits et les paiements QR tant que vous ne le désactivez pas vous-même avec la double vérification.",
    ],
    quiz: [
      { q: "Quelqu'un se présentant comme MIYASHI vous demande le code reçu par SMS. Vous…", options: ["Le donnez, c'est le support", "Le donnez seulement s'il connaît votre nom", "Refusez : MIYASHI ne demande jamais ce code"] },
      { q: "À quoi sert la double vérification ?", options: ["À payer moins de frais", "À empêcher l'accès même si le mot de passe est volé", "À recevoir plus de notifications"] },
      { q: "Le mode coffre…", options: ["Bloque retraits et paiements QR jusqu'à ce que vous le coupiez", "Supprime votre compte", "Rend votre boutique invisible"] },
    ],
  },
  {
    id: "bien-vendre", title: "Bien vendre sur MIYASHI", minutes: 2, for: "Vendeurs",
    body: [
      "Un titre clair (quoi, taille, couleur), un prix juste et un stock à jour : c'est ce qui fait vendre.",
      "Répondez vite dans la messagerie de l'app. Ne donnez jamais votre numéro : les échanges hors app sont interdits et ne sont pas protégés.",
      "Expédiez sous 48 h et marquez la commande comme envoyée : votre note de fiabilité monte.",
    ],
    quiz: [
      { q: "Quel titre est le meilleur ?", options: ["Robe wax taille M, bleu et jaune", "Super affaire !!!", "Article 12"] },
      { q: "Un client demande votre numéro WhatsApp pour négocier. Vous…", options: ["Le donnez", "Donnez celui d'un ami", "Restez dans la messagerie MIYASHI"] },
      { q: "En combien de temps faut-il expédier ?", options: ["Une semaine", "48 heures", "Quand on a le temps"] },
    ],
  },
  {
    id: "photos-produits", title: "Des photos qui donnent envie", minutes: 2, for: "Vendeurs",
    body: [
      "Photographiez à la lumière du jour, près d'une fenêtre ou dehors à l'ombre. Évitez le flash.",
      "Un fond simple (drap uni, mur clair) met l'article en valeur. Montrez l'avant, l'arrière et un détail.",
      "Les photos sont compressées automatiquement : prenez-les nettes, l'app s'occupe du poids.",
    ],
    quiz: [
      { q: "Quelle lumière est la meilleure ?", options: ["Le flash du téléphone", "La lumière du jour, sans soleil direct", "Une ampoule colorée"] },
      { q: "Quel fond choisir ?", options: ["Un fond chargé de motifs", "Un fond simple et clair", "Peu importe"] },
      { q: "Combien de vues montrer au minimum ?", options: ["Avant, arrière et un détail", "Une seule suffit", "Aucune, la description suffit"] },
    ],
  },
  {
    id: "livrer-proprement", title: "Livrer proprement", minutes: 2, for: "Livreurs",
    body: [
      "Vérifiez le colis au retrait : état, nombre de paquets. Signalez tout problème avant de partir.",
      "Le client paie dans l'app avant la remise : vous n'encaissez jamais d'argent. Le colis est remis contre le code ou le QR de réception.",
      "Prévenez dans l'app en cas de retard et donnez la raison : le client voit votre position en direct.",
    ],
    quiz: [
      { q: "Le client veut vous payer en espèces à la porte. Vous…", options: ["Acceptez", "Prenez l'argent et payez dans l'app pour lui", "Refusez : il paie dans l'app avant la remise"] },
      { q: "Quand remettre le colis ?", options: ["Après le code ou le QR de réception", "Dès qu'on vous ouvre la porte", "À un voisin"] },
      { q: "Vous allez être en retard. Vous…", options: ["Ne dites rien", "Signalez le retard et sa raison dans l'app", "Annulez la course"] },
    ],
  },
  {
    id: "litiges-retours", title: "Retours et litiges", minutes: 2, for: "Tout le monde",
    body: [
      "Article abîmé ou différent de l'annonce ? Depuis vos commandes livrées, choisissez « Demander un retour » avec une photo.",
      "Quand le vendeur reçoit l'article renvoyé, vous êtes remboursé dans votre portefeuille : prix et frais de service.",
      "Si le vendeur refuse sans raison valable, ouvrez un litige : l'équipe MIYASHI tranche.",
    ],
    quiz: [
      { q: "Où demander un retour ?", options: ["Dans mes commandes livrées", "Par SMS au vendeur", "En allant à la boutique sans prévenir"] },
      { q: "Quand êtes-vous remboursé ?", options: ["Avant de renvoyer l'article", "Quand le vendeur confirme avoir reçu l'article", "Jamais"] },
      { q: "Le vendeur refuse votre retour sans raison. Vous…", options: ["Abandonnez", "Payez un nouvel article", "Ouvrez un litige"] },
    ],
  },
];
