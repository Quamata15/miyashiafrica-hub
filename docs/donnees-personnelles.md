# Données personnelles : ce qui est en place et ce qu'il reste à faire

Version de la politique : 2026-12 (`src/lib/legal.ts`). La page publique est `/confidentialite`.

## En place dans l'application

| Obligation | Où |
|---|---|
| Politique de confidentialité et cookies, avec l'annexe du pays (11 pays + CEDEAO, Malabo, RGPD) | `/confidentialite`, `src/pages/Privacy.tsx` |
| Mentions légales | `/confidentialite#editeur` |
| Bandeau cookies : refuser aussi simple qu'accepter, choix par catégorie, durée 13 mois, nouveau choix si la version change | `src/components/layout/CookieConsent.tsx` |
| Mesure d'audience et « vus récemment » seulement avec accord | `ProductDetail.tsx` |
| Consentement à l'inscription (18 ans et plus, CGU, confidentialité) et prospection facultative, enregistrés et versionnés | `Auth.tsx`, table `consent_records` |
| Droits : accès, rectification, effacement, opposition, portabilité, limitation, avec une échéance de 30 jours et l'admin prévenu | `/confidentialite#droits`, table `data_requests`, admin → Juridique |
| Export complet des données (JSON) | Préférences → Télécharger mes données (`export_my_data_v2`) |
| Suppression du compte | Profil → Supprimer mon compte |
| Registre des violations de données | Admin → Juridique (table `data_incidents`) |
| Effacement automatique selon les durées de conservation | cron `miyashi-privacy-retention` (`purge_expired_personal_data`) |
| Coordonnées masquées entre utilisateurs, pages publiques sans données personnelles (QR colis, reçus, tickets) | déjà en place |

## Durées de conservation

Voir `RETENTION` dans `src/lib/legal.ts`. Les commandes, factures et mouvements du portefeuille sont gardés 10 ans (comptabilité OHADA). La base refuse de les effacer.

## À faire par MIYASHI (hors code)

1. **Créer l'adresse privacy@miyashi.africa**, ou changer `PRIVACY_EMAIL`, et nommer un référent ou DPO.
2. **Formalités auprès des autorités** des pays où MIYASHI ouvre, avant le lancement :
   - Togo : IPDCP, déclaration, plus une autorisation pour les pièces d'identité et le transfert hors du Togo.
   - Bénin : APDP.
   - Côte d'Ivoire : ARTCI.
   - Sénégal : CDP.
   - Ghana : DPC, enregistrement annuel.
   - Nigeria : NDPC, enregistrement et audit annuel.
   - Burkina Faso : CIL.
   - Mali : APDP.
   - Niger : HAPDP.
   - Cameroun : autorité créée par la loi 2024/017, en vigueur depuis juin 2026.
   - Gabon : CNPDCP.
3. **Transferts hors d'Afrique.** Les données sont hébergées à Paris (Supabase eu-west-3) et certains prestataires sont américains. Il faut :
   - signer les accords de traitement (DPA) avec Supabase, Vercel, Resend, Twilio, Africa's Talking et les fournisseurs d'IA ;
   - demander les autorisations de transfert là où elles sont exigées.
   
   Le Togo pousse à stocker les données des Togolais au Togo : surveiller les textes de l'IPDCP.
4. **Faire relire** la politique et les CGU par un juriste de chaque pays de lancement.
5. **Procédure en cas de fuite :**
   - inscrire l'incident dans le registre ;
   - prévenir l'autorité (72 h au plus pour le Nigeria et l'Europe, sans délai ailleurs) ;
   - prévenir les personnes si le risque est élevé.
6. **Mettre la liste des sous-traitants à jour** (`PROCESSORS`) à chaque nouveau service.
