# FedaPay : test (sandbox) puis production

Tant qu'aucune clé n'est enregistrée, personne ne peut recharger son portefeuille ni payer par mobile money :
les clients voient « Le paiement mobile money n'est pas encore ouvert », et aucun appel à FedaPay n'est fait.
L'état se lit dans **Admin → Paiements & commissions → onglet FedaPay** (aucune clé n'y est jamais affichée).

## 1. Test (sandbox)
1. Créer un compte sur le tableau de bord FedaPay et rester en mode **Sandbox**.
2. Copier la clé secrète `sk_sandbox_…` dans **Supabase → Edge Functions → Secrets** sous `FEDAPAY_SECRET_KEY`
   (jamais dans le code, ni dans un message).
3. Vérifier que `SITE_URL` vaut `https://miyashiafrica-hub.vercel.app` (retour après paiement).
4. Dans FedaPay → Webhooks, ajouter l'URL affichée dans l'onglet FedaPay de l'admin
   (`…/functions/v1/fedapay-webhook`), puis copier le secret du webhook dans `FEDAPAY_WEBHOOK_SECRET`.
5. Faire une recharge de 100 FCFA avec un numéro de test FedaPay (voir leur documentation sandbox) :
   l'onglet FedaPay doit afficher « Test : approved 1 » et le portefeuille doit être crédité.
6. Essayer aussi un paiement refusé et un paiement abandonné : rien ne doit être crédité.

## 2. Production (live)
1. Faire valider le compte FedaPay (KYC entreprise), puis basculer le tableau de bord FedaPay en **Live**.
2. Remplacer `FEDAPAY_SECRET_KEY` par la clé `sk_live_…` et `FEDAPAY_WEBHOOK_SECRET` par le secret du webhook live
   (recréer le webhook côté Live avec la même URL).
3. L'onglet FedaPay passe à « 🟢 en production ». Faire une vraie recharge de 100 FCFA puis un retrait.

## Garde-fous déjà en place
- L'environnement suit la clé : une clé `sk_sandbox_…` n'atteint jamais l'API live, même avec `FEDAPAY_ENV=live`.
- Chaque transaction garde l'environnement où elle a été créée : un paiement de test ne peut jamais créditer
  un portefeuille une fois la plateforme en production, et inversement.
- Statut, montant et devise sont relus auprès de l'API FedaPay avant tout crédit ; un crédit n'est jamais fait deux fois.
- Webhook signé (HMAC, 5 min de tolérance) et rejoué une seule fois ; 10 tentatives de paiement par 10 minutes et par compte.
- Tests automatiques sans clé : `supabase/functions/_shared/fedapay.test.ts` (environnement, signature, enveloppe).
