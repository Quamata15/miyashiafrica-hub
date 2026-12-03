// Social sign-in through Supabase Auth (full setup: docs/AUTH_SOCIAL.md).
// The browser only starts the redirect. The provider's answer comes back to Supabase Auth
// (https://<project>.supabase.co/auth/v1/callback), which verifies it server-side before any session exists:
// - Google, LinkedIn (OpenID Connect): ID token signature against the provider's public keys (JWKS), issuer,
//   audience (= our client ID), expiry and nonce;
// - Facebook (OAuth 2): authorization code exchanged server-to-server with the app secret, profile read from the Graph API.
// Supabase then issues the same session JWT as an e-mail/password login, and links the identity to an existing
// account that has the same verified e-mail instead of creating a duplicate.
import { supabase } from "../supabase/client";

export type SocialProvider = "google" | "facebook" | "linkedin_oidc" | "apple";

type SignInOptions = {
  redirect_uri?: string;
  extraParams?: Record<string, string>;
};

export const socialAuth = {
  auth: {
    signInWithOAuth: async (provider: SocialProvider, opts?: SignInOptions) => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: opts?.redirect_uri ?? window.location.origin,
          queryParams: opts?.extraParams,
          // Facebook needs the e-mail permission asked explicitly; Google and LinkedIn (OIDC) default to "openid email profile".
          ...(provider === "facebook" ? { scopes: "email public_profile" } : {}),
        },
      });
      return { error, redirected: !error };
    },
  },
};
