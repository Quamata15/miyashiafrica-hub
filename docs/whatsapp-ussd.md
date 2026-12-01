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

## Assistant IA des boutiques (fonction `shop-assistant`)
Nécessite le secret `ANTHROPIC_API_KEY`. Sans lui, l'assistant ne répond pas (les clients reçoivent les réponses du commerçant comme avant).
