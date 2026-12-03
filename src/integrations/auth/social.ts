// Social sign-in through Supabase Auth.
// Enable the providers in Supabase → Authentication → Providers (Google, Facebook, Apple),
// and add the site URL to Authentication → URL Configuration → Redirect URLs.
import { supabase } from "../supabase/client";

export type SocialProvider = "google" | "facebook" | "apple";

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
          ...(provider === "facebook" ? { scopes: "email public_profile" } : {}),
        },
      });
      return { error, redirected: !error };
    },
  },
};
