# Paiements sur MIYASHI

## Prestataires par pays (`payment_routes`, modifiable dans l'admin → Paiements & commissions)
| Pays | Ordre par défaut |
|---|---|
| Togo | FedaPay → (Semoa, désactivé) → CinetPay |
| Bénin, Niger | FedaPay → CinetPay |
| Côte d'Ivoire, Sénégal, Burkina | CinetPay → FedaPay |
| Mali | CinetPay |
| Cameroun | CinetPay → Flutterwave |
| Gabon | Flutterwave → CinetPay |
| Ghana, Nigeria | Flutterwave (paiement en GHS / NGN, converti depuis le FCFA) |

Le premier prestataire **actif dont les clés existent** est utilisé, les suivants servent de secours.
Fonctions : `pay-checkout` (crée le paiement), `pay-webhook` (notifications + vérifications), `fedapay-checkout`/`fedapay-webhook`.
Un paiement n'est jamais crédité sur la seule parole du navigateur ou de la notification : statut, montant et devise sont relus
auprès de l'API du prestataire.

### Secrets (Supabase → Edge Functions → Secrets)
- FedaPay : `FEDAPAY_SECRET_KEY` (+ `FEDAPAY_WEBHOOK_SECRET`) — pas à pas test puis production : `docs/fedapay-sandbox.md`
- CinetPay : `CINETPAY_API_KEY`, `CINETPAY_SITE_ID` — URL de notification : `…/functions/v1/pay-webhook?provider=cinetpay`
- Flutterwave : `FLW_SECRET_KEY`, `FLW_SECRET_HASH` — webhook : `…/functions/v1/pay-webhook?provider=flutterwave`
- Semoa : en attente de la documentation de l'API CashPay (à demander à Semoa), puis activer la route TG.

## Commission (`commission_rules`, `commission_by_trade`, `merchant_commissions`)
- Ventes de produits : 0,5 à 1 % (1 % Gratuit, 0,75 % Pro, 0,5 % Business).
- Petites prestations : 3 à 5 % selon l'activité (artisan, pressing 3 %, salon 3,5 %, freelance 5 %…).
- Grandes prestations / entreprises : 5 à 10 % (hôtel 7 %, immobilier et entreprise 8 %, traiteur 6 %),
  ou toute prestation au-delà de 500 000 FCFA (réglable).
- Taux négocié par marchand dans l'admin (ramené dans les fourchettes). Rien sur les ventes faites à la caisse.

## Paiement direct (lancement) et séquestre
Au lancement, **le séquestre est désactivé** : le vendeur est crédité dès la commande, commission déduite.
Une commande annulée avant l'envoi rembourse l'acheteur depuis le solde du vendeur ; si le vendeur a déjà retiré
l'argent, l'annulation passe par un litige.

Quand le montage est validé, l'admin active le séquestre (admin → bouton « Réglages paiements » en haut, ou /admin?onglet=payments) :
versement au vendeur à la confirmation de l'acheteur, ou automatiquement **24 h après la livraison** sans réclamation
(délai réglable, vérification toutes les heures). Une réclamation ouverte dans ce délai garde l'argent bloqué.

## Mode conforme (admin → Paiements & commissions → Réglages)
Tant qu'aucun établissement agréé ne porte le portefeuille : pas de recharge libre, pas de paiement depuis le solde,
pas d'épargne ni de factures payées depuis le portefeuille. Chaque achat est payé directement (mobile money, carte)
ou à la livraison ; les gains et remboursements restent retirables.
