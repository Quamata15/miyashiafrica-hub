// Versions and reference data for the privacy policy, the cookie banner and the consents.
// Changing a version asks every user again (banner) and is recorded in consent_records.
export const PRIVACY_VERSION = "2026-12";
export const TERMS_VERSION = "2026-12";
export const COOKIE_VERSION = 3;
export const PRIVACY_EMAIL = "privacy@miyashi.africa";
export const COOKIE_MAX_AGE_DAYS = 395; // 13 months, then the banner asks again

export type CountryLaw = { code: string; name: string; law: string; authority: string; notes: string };

// Laws in force (checked December 2026). The country annex shown to the user is the one of their country.
export const COUNTRY_LAWS: CountryLaw[] = [
  { code: "TG", name: "Togo", law: "Loi n° 2019-014 du 29 octobre 2019 relative à la protection des données à caractère personnel",
    authority: "IPDCP — Instance de protection des données à caractère personnel",
    notes: "Formalités préalables auprès de l'IPDCP ; autorisation pour les données sensibles (pièces d'identité biométriques) et pour les transferts hors du Togo." },
  { code: "BJ", name: "Bénin", law: "Loi n° 2017-20 du 20 avril 2018 portant Code du numérique (livre V : protection des données personnelles)",
    authority: "APDP — Autorité de protection des données personnelles",
    notes: "Déclaration ou autorisation préalable selon le traitement ; transferts encadrés par l'APDP." },
  { code: "GH", name: "Ghana", law: "Data Protection Act, 2012 (Act 843)", authority: "Data Protection Commission (DPC)",
    notes: "Enregistrement obligatoire du responsable de traitement auprès de la DPC, renouvelé chaque année." },
  { code: "CI", name: "Côte d'Ivoire", law: "Loi n° 2013-450 du 19 juin 2013 relative à la protection des données à caractère personnel",
    authority: "ARTCI — Autorité de régulation des télécommunications/TIC",
    notes: "Déclaration ou autorisation préalable ; autorisation de l'ARTCI pour les transferts vers un pays tiers." },
  { code: "SN", name: "Sénégal", law: "Loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel",
    authority: "CDP — Commission de protection des données personnelles",
    notes: "Déclaration préalable ; autorisation de la CDP pour les transferts vers un pays sans protection équivalente." },
  { code: "ML", name: "Mali", law: "Loi n° 2013-015 du 21 mai 2013 portant protection des données à caractère personnel",
    authority: "APDP — Autorité de protection des données à caractère personnel", notes: "Déclaration ou autorisation préalable selon le traitement." },
  { code: "BF", name: "Burkina Faso", law: "Loi n° 001-2021/AN du 30 mars 2021 portant protection des personnes à l'égard du traitement des données à caractère personnel",
    authority: "CIL — Commission de l'informatique et des libertés", notes: "Formalités préalables obligatoires avant tout traitement." },
  { code: "NE", name: "Niger", law: "Loi n° 2017-28 du 3 mai 2017 relative à la protection des données à caractère personnel (modifiée en 2019)",
    authority: "HAPDP — Haute autorité de protection des données à caractère personnel", notes: "Déclaration ou autorisation préalable selon le traitement." },
  { code: "NG", name: "Nigeria", law: "Nigeria Data Protection Act, 2023 (NDPA) et ses directives d'application",
    authority: "NDPC — Nigeria Data Protection Commission",
    notes: "Enregistrement des responsables de traitement « d'importance majeure », audits de conformité, notification des violations à la NDPC sous 72 heures." },
  { code: "CM", name: "Cameroun", law: "Loi n° 2024/017 du 23 décembre 2024 relative à la protection des données à caractère personnel (en vigueur depuis le 23 juin 2026)",
    authority: "Autorité de protection des données à caractère personnel", notes: "Autorisations et formalités auprès de l'Autorité ; textes d'application en cours." },
  { code: "GA", name: "Gabon", law: "Loi n° 001/2011 du 25 septembre 2011 relative à la protection des données à caractère personnel, modifiée par la loi n° 025/2023",
    authority: "CNPDCP — Commission nationale pour la protection des données à caractère personnel", notes: "Déclaration ou autorisation préalable auprès de la CNPDCP." },
];

export const REGIONAL_TEXTS = [
  "Acte additionnel CEDEAO A/SA.1/01/10 du 16 février 2010 relatif à la protection des données à caractère personnel",
  "Convention de l'Union africaine sur la cybersécurité et la protection des données à caractère personnel (Malabo, 2014), en vigueur depuis 2023",
  "Règlement (UE) 2016/679 (RGPD) pour les utilisateurs situés dans l'Union européenne",
];

// Who processes data for MIYASHI (sub-processors). Keep in line with the services really used.
export const PROCESSORS: { name: string; role: string; where: string }[] = [
  { name: "Supabase", role: "Base de données, comptes, fichiers", where: "Union européenne (Paris)" },
  { name: "Vercel", role: "Hébergement du site", where: "Réseau mondial (société américaine)" },
  { name: "FedaPay, CinetPay, Flutterwave", role: "Paiements mobile money et carte", where: "Bénin, Côte d'Ivoire, Nigeria" },
  { name: "Resend", role: "Envoi des e-mails", where: "États-Unis" },
  { name: "Africa's Talking, Twilio", role: "SMS et WhatsApp", where: "Kenya, États-Unis" },
  { name: "Anthropic et fournisseurs d'IA (Mistral, Groq, Cerebras…)", role: "Assistants IA, tri de CV, modération", where: "Union européenne, États-Unis" },
];

export const RETENTION: [string, string][] = [
  ["Compte et profil", "Tant que le compte est ouvert, puis supprimés à la fermeture (sauf obligations légales ci-dessous)"],
  ["Commandes, factures, paiements, portefeuille", "10 ans (obligations comptables OHADA et lutte contre la fraude)"],
  ["Pièces d'identité (KYC)", "Tant que le compte est ouvert ; pièces refusées effacées après 6 mois"],
  ["Messages entre utilisateurs", "Tant que le compte est ouvert, pour les litiges et la sécurité"],
  ["Position du livreur en direct", "Effacée 30 jours après la fin de la livraison"],
  ["Preuves de livraison (photo, signature)", "Le temps des réclamations et litiges"],
  ["Mesure d'audience (produits consultés)", "13 mois au plus, seulement avec votre accord"],
  ["Notifications lues", "12 mois"],
  ["Journaux d'erreurs techniques", "30 jours"],
  ["Preuves de vos consentements", "5 ans"],
  ["Demandes sur vos données", "3 ans après la réponse"],
];

export const COOKIES: { name: string; purpose: string; kind: "essentiel" | "mesure" | "personnalisation" | "publicité"; duration: string }[] = [
  { name: "sb-…-auth-token", purpose: "Garder votre session ouverte", kind: "essentiel", duration: "Session / 1 an" },
  { name: "Panier, langue, devise, thème", purpose: "Retenir vos choix et votre panier", kind: "essentiel", duration: "Jusqu'à suppression" },
  { name: "miyashi_cookie_consent", purpose: "Retenir votre choix sur les cookies", kind: "essentiel", duration: "13 mois" },
  { name: "Cache hors connexion (service worker)", purpose: "Faire fonctionner l'application avec une connexion faible", kind: "essentiel", duration: "Jusqu'à mise à jour" },
  { name: "miyashi_session (produits consultés)", purpose: "Statistiques des vendeurs, produits populaires", kind: "mesure", duration: "13 mois" },
  { name: "miyashi_recent", purpose: "Produits « vus récemment » (gardé dans votre navigateur seulement)", kind: "personnalisation", duration: "13 mois" },
  { name: "_ga, _ga_* (Google Analytics)", purpose: "Mesure d'audience anonymisée des pages visitées", kind: "mesure", duration: "13 mois" },
  { name: "_gcl_au, _gcl_aw (Google Ads)", purpose: "Mesurer les achats et inscriptions venant de nos annonces Google", kind: "publicité", duration: "90 jours" },
  { name: "_fbp, _fbc (Meta Pixel)", purpose: "Mesurer les achats venant de nos annonces Facebook et Instagram", kind: "publicité", duration: "90 jours" },
];
