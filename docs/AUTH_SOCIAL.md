# Connexion Google, Facebook, LinkedIn et e-mails d'authentification

Ce guide liste ce qu'il reste à régler hors du code. Le code est déjà en place.

## Ce que fait le code

| Exigence | Où |
|---|---|
| Page avec 3 boutons (Google « Gmail », Facebook, LinkedIn) + formulaire e-mail/mot de passe | `src/pages/Auth.tsx`. Chaque bouton apparaît dès que son fournisseur est activé dans Supabase (`src/lib/auth-methods.ts`). |
| Jeton du fournisseur vérifié côté serveur, jamais dans le navigateur | Supabase Auth, sur `https://decycxufopbagjdpejul.supabase.co/auth/v1/callback`. **Google et LinkedIn (OpenID Connect)** : signature du jeton d'identité contrôlée avec les clés publiques du fournisseur (JWKS), puis émetteur (`iss`), audience (`aud` = votre client ID), expiration (`exp`) et nonce. **Facebook (OAuth 2)** : le code est échangé de serveur à serveur avec le secret de l'app, puis le profil est lu sur l'API Graph. |
| Colonnes `provider` (google, facebook, linkedin, email…) et `provider_id` | Migration `supabase/migrations/20261203140000_social_auth_providers.sql`. Elle ajoute `profiles.provider` / `profiles.provider_id` (méthode d'inscription) et la table `user_auth_providers` (une ligne par méthode liée). Un déclencheur sur `auth.identities` les tient à jour. |
| Même e-mail = même compte, pas de doublon | Supabase Auth relie l'identité sociale au compte existant qui a la même adresse **vérifiée**. Le déclencheur ajoute alors une ligne dans `user_auth_providers` et garde le `provider` d'origine. |
| Comptes sociaux sans mot de passe local : pas d'e-mail de réinitialisation classique | `supabase/functions/auth-email` : une demande de réinitialisation pour un compte Google/Facebook/LinkedIn reçoit un e-mail « Votre compte n'a pas de mot de passe, connectez-vous avec Google… », sans lien de réinitialisation. La page Profil masque « Changer le mot de passe » pour ces comptes. Le formulaire « mot de passe oublié » répond pareil pour toutes les adresses. |
| Même jeton de session qu'une connexion classique | La session Supabase : JWT d'accès + jeton de rafraîchissement, identiques à une connexion e-mail/mot de passe. Les règles RLS et les edge functions marchent sans changement. |

Choix techniques (les plus standard) :
- **Fournisseurs natifs de Supabase** (`google`, `facebook`, `linkedin_oidc`) plutôt qu'un serveur OAuth maison : la vérification des jetons est faite et maintenue par Supabase Auth.
- **LinkedIn via OpenID Connect** (« Sign In with LinkedIn using OpenID Connect ») : l'ancienne API OAuth de LinkedIn n'est plus ouverte aux nouvelles apps.
- **Flux implicite conservé** : PKCE casserait les liens e-mail ouverts sur un autre appareil que celui de l'inscription.

## 1. Variables et secrets

Rien de neuf côté Vercel : le site utilise déjà `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY`.

| Où | Nom | Valeur |
|---|---|---|
| Supabase → Authentication → Providers → Google | Client ID, Client Secret | Fournis par Google Cloud (étape 2) |
| Supabase → Authentication → Providers → Facebook | Facebook client ID (App ID), Secret | Fournis par Meta (étape 3) |
| Supabase → Authentication → Providers → LinkedIn (OIDC) | Client ID, Client Secret | Fournis par LinkedIn (étape 4) |
| Supabase → Edge Functions → Secrets | `RESEND_API_KEY` | Clé API Resend (étape 5) |
| Supabase → Edge Functions → Secrets | `EMAIL_FROM` | `MIYASHI <compte@votre-domaine.com>`, sur un domaine vérifié dans Resend |
| Supabase → Edge Functions → Secrets (facultatif) | `SITE_URL` | `https://miyashiafrica-hub.vercel.app`, ou votre domaine |

Ne collez jamais une clé ou un secret dans une conversation, un ticket ou le dépôt Git. Saisissez-les seulement dans ces écrans.

Supabase → Authentication → URL Configuration est déjà réglé :
- Site URL : `https://miyashiafrica-hub.vercel.app`
- Redirect URLs : le site, les aperçus Vercel et `http://localhost:8080`

Si vous passez sur votre propre domaine, ajoutez-le à ces deux champs.

**URL de rappel à donner aux 3 consoles :** `https://decycxufopbagjdpejul.supabase.co/auth/v1/callback`

## 2. Google Cloud Console (Gmail)

1. Sur https://console.cloud.google.com, créez un projet (ou choisissez-en un).
2. **APIs & Services → OAuth consent screen** (ou « Google Auth Platform → Branding ») :
   - Type « External », nom de l'app MIYASHI, e-mail d'assistance, logo.
   - Domaine autorisé : `supabase.co`, plus votre domaine.
   - Liens vers la politique de confidentialité (`/confidentialite`) et les conditions (`/terms`).
3. **Data access / Scopes** : `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Ces scopes ne demandent pas de vérification Google.
4. **Credentials → Create credentials → OAuth client ID → Web application** :
   - Authorized JavaScript origins : `https://miyashiafrica-hub.vercel.app`, plus votre domaine.
   - Authorized redirect URIs : `https://decycxufopbagjdpejul.supabase.co/auth/v1/callback`
5. Copiez le Client ID et le Client Secret dans Supabase → Providers → Google, puis activez.
6. Dans l'écran de consentement, cliquez sur **Publish app** (« In production »). Sinon, seuls les comptes de test peuvent se connecter.

## 3. Meta for Developers (Facebook)

1. Sur https://developers.facebook.com, ouvrez **My Apps → Create app**, cas d'usage « Authenticate and request data from users with Facebook Login ».
2. **Use cases → Facebook Login → Customize** :
   - Ajoutez la permission `email`. `public_profile` est incluse par défaut.
3. **Facebook Login → Settings** :
   - Valid OAuth Redirect URIs : `https://decycxufopbagjdpejul.supabase.co/auth/v1/callback`
   - Gardez « Client OAuth login » et « Web OAuth login » activés, avec « Enforce HTTPS ».
4. **App settings → Basic** :
   - Renseignez l'URL de la politique de confidentialité et l'URL de suppression des données (`/confidentialite`), l'icône et la catégorie.
   - Copiez l'**App ID** et l'**App Secret** dans Supabase → Providers → Facebook, puis activez.
5. Passez l'app en mode **Live** (Publish). En mode développement, seuls les administrateurs et testeurs de l'app peuvent se connecter.
6. Certains comptes Facebook n'ont pas d'e-mail (inscription par téléphone). Supabase refuse alors la connexion avec « Error getting user email from external provider ». C'est voulu : il faut une adresse pour relier les comptes sans doublon.

## 4. LinkedIn Developers

1. Sur https://www.linkedin.com/developers/apps, cliquez sur **Create app**. Une page entreprise LinkedIn est demandée : celle de MIYASHI, à faire valider par un de ses administrateurs.
2. Onglet **Products** : demandez **Sign In with LinkedIn using OpenID Connect**. L'accès est immédiat.
3. Onglet **Auth** :
   - Authorized redirect URLs : `https://decycxufopbagjdpejul.supabase.co/auth/v1/callback`
   - Les scopes affichés doivent être `openid`, `profile` et `email`.
4. Copiez le Client ID et le Primary Client Secret dans Supabase → Providers → **LinkedIn (OIDC)**, puis activez. Ne choisissez pas l'ancien « LinkedIn ».

## 5. E-mails d'authentification (Resend)

Les e-mails d'inscription, de réinitialisation, de lien magique et de changement d'adresse partent en français par Resend. Le chemin est le suivant :

1. Le « Send Email Hook » de Supabase Auth appelle la fonction de base de données `public.send_email_hook`.
2. Cette fonction applique les limites : 6 e-mails par heure et par adresse, 500 par heure au total.
3. Elle appelle ensuite la fonction `auth-email`.

Mise en route :

1. Sur https://resend.com → **Domains → Add domain**, ajoutez votre domaine. Copiez les enregistrements DNS (SPF, DKIM, éventuellement MX) chez votre registrar, puis attendez « Verified ».
   - Sans domaine vérifié, Resend n'envoie qu'à l'adresse du propriétaire du compte Resend : vos clients ne recevraient rien.
2. **API Keys → Create API key**, avec la permission « Sending access » limitée à ce domaine.
3. Dans Supabase → Edge Functions → Secrets, ajoutez `RESEND_API_KEY` et `EMAIL_FROM` (par exemple `MIYASHI <compte@votre-domaine.com>`).
4. Vérifiez : `https://decycxufopbagjdpejul.supabase.co/functions/v1/auth-email` doit répondre `{"configured":true}`.
5. Dans Supabase → **Authentication → Hooks → Send Email**, l'URI `pg-functions://postgres/public/send_email_hook` est déjà renseignée. Cliquez sur **Enable**.
   - Le hook reste désactivé tant que la clé n'est pas en place. Sinon plus aucun e-mail ne partirait, même ceux que l'expéditeur Supabase par défaut envoie aujourd'hui aux membres de l'équipe.

## 6. Vérifier

- **Page `/auth`** : les boutons Google, Facebook et LinkedIn apparaissent dès que le fournisseur est activé. Aucun nouveau déploiement n'est nécessaire.
- **Connexion Google avec l'adresse d'un compte e-mail déjà confirmé** : on retrouve le même compte, avec les mêmes commandes et le même portefeuille.
  - `select provider, email from user_auth_providers where user_id = '<id>'` doit montrer `email` et `google`.
- **« Mot de passe oublié » avec l'adresse d'un compte Google seul** : l'e-mail reçu explique de se connecter avec Google, sans lien de réinitialisation.
- **Profil d'un compte social** : le bloc « Connexion » indique le fournisseur, sans formulaire de mot de passe.

## Limites à connaître

- **La liaison automatique exige une adresse vérifiée des deux côtés.** Un compte e-mail jamais confirmé n'est pas relié. Supabase crée alors un compte distinct pour protéger contre la prise de compte par quelqu'un qui aurait inscrit votre adresse sans la confirmer.
- **Une liaison est définitive tant que l'utilisateur ne la supprime pas.** Aucune interface de « dissociation » n'est prévue.
- **Cookies tiers bloqués** : un utilisateur qui coupe les cookies tiers peut voir l'erreur « Unable to exchange external code » chez Facebook. Il suffit de réessayer.
