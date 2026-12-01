# MIYASHI sans application : WhatsApp, USSD et SMS

## Bot WhatsApp (fonction `whatsapp-webhook`)
Les clients écrivent au numéro WhatsApp de MIYASHI : « riz 25 kg », « chambre Lomé », « TICKET K7M2QX ».
Le bot répond avec les produits et services et un lien pour commander sur MIYASHI (paiement et séquestre restent sur la plateforme).

1. Meta for Developers → application WhatsApp Business (Cloud API).
2. Secrets Supabase (tableau de bord → Edge Functions → Secrets) :
   `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` (mot de passe de votre choix), `WHATSAPP_APP_SECRET`.
3. Webhook : `https://decycxufopbagjdpejul.supabase.co/functions/v1/whatsapp-webhook`, jeton de vérification = `WHATSAPP_VERIFY_TOKEN`, abonnement « messages ».

## USSD et SMS (fonction `ussd`)
Menu : 1 solde, 2 commandes, 3 prix, 4 suivi de commande, 5 épargne (voir et payer la tranche), 6 suivi d'un ticket (pressing, réparation…).
SMS : SOLDE, CMD, PRIX <produit>, SUIVI <n°>, EPARGNE, PAYER, TICKET <code>.
À brancher chez un fournisseur USSD/SMS (Africa's Talking, etc.) avec l'URL de la fonction `ussd`.

## WhatsApp gratuit avec OpenWA (auto-hébergé)
[OpenWA](https://github.com/rmyndharis/OpenWA) relie un vrai numéro WhatsApp (scanné comme WhatsApp Web) à MIYASHI,
sans compte Meta. C'est un client **non officiel** : WhatsApp peut restreindre ou bannir le numéro. Utilisez un numéro
dédié (pas votre numéro personnel), gardez des volumes faibles, et gardez SMS / e-mail en secours.

Il doit tourner en permanence sur un serveur (VPS Linux avec Docker, 1 Go de RAM au moins) :

```bash
git clone https://github.com/rmyndharis/OpenWA.git && cd OpenWA
cp .env.example .env        # lisez les commentaires : clé ADMIN au premier démarrage
docker compose up -d
```

1. Ouvrez le tableau de bord OpenWA, créez une session et scannez le QR code avec le téléphone du numéro dédié.
2. Créez une clé d'API et un webhook pour la session :
   URL `https://decycxufopbagjdpejul.supabase.co/functions/v1/whatsapp-webhook?provider=openwa`,
   événement `message.received`, avec un secret de signature.
3. Dans Supabase → Edge Functions → Secrets : `OPENWA_URL` (adresse https du serveur), `OPENWA_API_KEY`,
   `OPENWA_SESSION` (identifiant de la session), `OPENWA_WEBHOOK_SECRET`.

Dès que ces secrets existent, les notifications WhatsApp (commande, livreur, épargne, devis…) partent par OpenWA,
et le bot répond aux messages reçus. Sans eux, rien ne change.

## IA gratuite (assistant des boutiques, aide, descriptions, traduction, modération)
Sans `ANTHROPIC_API_KEY`, MIYASHI utilise un « pool » d'IA gratuites inspiré de
[freellmpool](https://github.com/0xzr/freellmpool) (`supabase/functions/_shared/freellm.ts`) :
plusieurs fournisseurs compatibles OpenAI essayés l'un après l'autre.

- Sans aucune clé : points d'accès publics gratuits (OVHcloud AI Endpoints, LLM7, Pollinations, Kilo).
  Ils peuvent journaliser les requêtes : les données personnelles (CV, entretiens, solde, commandes) n'y vont jamais.
- Avec vos clés gratuites (meilleures limites, conditions plus claires), dans les secrets Supabase :
  `GROQ_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`.
  Elles débloquent aussi l'IA de recrutement et l'aide sur le compte.
- `FREE_AI=off` coupe le pool. Avec `ANTHROPIC_API_KEY`, Claude répond en priorité et le pool sert de secours.
- La recherche par photo demande Claude (les modèles gratuits utilisés ne lisent pas les images).

## Factures du quotidien
[Paymenter](https://github.com/Paymenter/Paymenter) est un logiciel de facturation d'abonnements pour hébergeurs :
il ne règle pas les factures d'électricité, d'eau ou de crédit. Pour automatiser « Factures et crédit », il faut un
agrégateur de paiement de factures (contrat commercial et API) dans chaque pays. En attendant, l'équipe règle
chaque paiement depuis l'onglet admin « Quotidien ».
