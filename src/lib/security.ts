// Security helpers shared by the wallet, the security page and the admin console.

/** Server errors carry a code before "|": SEC_REAUTH|Confirmez votre identité… */
export type SecError = { code: string; text: string };

export function secError(e: unknown): SecError {
  const msg = typeof e === "string" ? e : (e as { message?: string } | null)?.message ?? "";
  const m = msg.match(/^(SEC_[A-Z_]+|APPROVAL_REQUIRED|PAY_IN_APP|CASH_DISABLED)\|([\s\S]*)$/);
  return m ? { code: m[1], text: m[2].trim() } : { code: "", text: msg };
}

export const EVENT_LABEL: Record<string, string> = {
  password_changed: "Mot de passe modifié",
  email_changed: "Adresse e-mail modifiée",
  phone_changed: "Numéro de téléphone modifié",
  mfa_added: "Double authentification activée",
  mfa_removed: "Double authentification retirée",
  recovery_codes_created: "Codes de secours créés",
  recovery_code_used: "Code de secours utilisé",
  payout_added: "Numéro de retrait ajouté",
  new_device: "Connexion depuis un nouvel appareil",
  session_revoked: "Un appareil a été déconnecté",
  sessions_revoked: "Tous les autres appareils déconnectés",
  not_me: "« Ce n'est pas moi » : connexions coupées",
  wallet_frozen: "Portefeuille gelé par précaution",
  wallet_unfrozen: "Portefeuille débloqué",
  vault_on: "Mode coffre activé",
  vault_off: "Mode coffre désactivé",
  withdrawal_cancelled: "Retrait annulé",
  session_hijack_blocked: "Session suspecte fermée",
  session_network_changed: "Une session a changé de réseau",
};

/** Browsers able to create and use passkeys (fingerprint, face, phone PIN). */
export const passkeySupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;
