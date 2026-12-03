// Sends every Supabase Auth e-mail (sign-up confirmation, password reset, magic link, e-mail change,
// re-authentication) through Resend, in French.
// Flow: Supabase Auth "Send Email" hook -> public.send_email_hook (database: per-address limit)
//       -> this function (internal call, x-cron-secret).
// Secrets: RESEND_API_KEY (required), EMAIL_FROM (e.g. "MIYASHI <compte@votre-domaine.com>", domain verified in Resend).
// Rule: an account created with Google / Facebook / LinkedIn has no local password, so a password-reset
// request gets an e-mail explaining how to sign in instead of a reset link. The reply is the same for
// every address, so the reset form never reveals which sign-in method an account uses.
// GET (public): { configured } so the team can check the setup.
import { isInternal, json, serve } from "../_shared/http.ts";

type EmailData = {
  token: string; token_hash: string; redirect_to: string; email_action_type: string; site_url: string;
  token_new?: string; token_hash_new?: string;
};
type AuthUser = { id: string; email?: string; new_email?: string; app_metadata?: { provider?: string; providers?: string[] } };

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SITE = (Deno.env.get("SITE_URL") ?? "https://miyashiafrica-hub.vercel.app").replace(/\/$/, "");
const PROVIDER_LABEL: Record<string, string> = { google: "Google", facebook: "Facebook", linkedin_oidc: "LinkedIn", apple: "Apple" };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Link that Supabase Auth verifies (token hash + type) before redirecting to the site. */
function verifyUrl(tokenHash: string, type: string, redirectTo: string) {
  const redirect = redirectTo && /^https?:\/\//.test(redirectTo) ? redirectTo : SITE;
  return `${SUPABASE_URL}/auth/v1/verify?${new URLSearchParams({ token: tokenHash, type, redirect_to: redirect })}`;
}

function layout(title: string, intro: string, button?: { label: string; href: string }, code?: string, outro = "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.") {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f3ee;font-family:Arial,Helvetica,sans-serif;color:#17151f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0d0c14;padding:18px 24px;color:#ffc21a;font-weight:bold;font-size:20px;letter-spacing:1px">MIYASHI</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 22px">${intro}</p>
${button ? `<a href="${esc(button.href)}" style="display:inline-block;background:#ffc21a;color:#0d0c14;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${esc(button.label)}</a>` : ""}
${code ? `<p style="font-size:14px;margin:22px 0 0">Ou saisissez ce code : <b style="font-size:18px;letter-spacing:3px">${esc(code)}</b></p>` : ""}
<p style="font-size:12px;color:#6b6878;margin:26px 0 0">${esc(outro)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

type Mail = { to: string; subject: string; html: string; text: string };

function build(user: AuthUser, d: EmailData): Mail[] {
  const email = user.email ?? "";
  const providers = user.app_metadata?.providers ?? [];
  const link = (hash = d.token_hash) => verifyUrl(hash, d.email_action_type, d.redirect_to);
  const one = (to: string, subject: string, title: string, intro: string, label: string, href: string, code: string): Mail =>
    ({ to, subject: `${subject} — MIYASHI`, html: layout(title, esc(intro), { label, href }, code), text: `${title}\n\n${intro}\n\n${href}\n\nCode : ${code}` });

  switch (d.email_action_type) {
    case "signup":
      return [one(email, "Confirmez votre adresse e-mail", "Bienvenue sur MIYASHI", "Il ne reste qu'une étape : confirmez votre adresse e-mail pour activer votre compte. Le lien est valable 1 heure.", "Confirmer mon adresse", link(), d.token)];
    case "invite":
      return [one(email, "Vous êtes invité", "Rejoignez MIYASHI", "Vous avez été invité à créer votre compte MIYASHI. Le lien est valable 1 heure.", "Accepter l'invitation", link(), d.token)];
    case "magiclink":
      return [one(email, "Votre lien de connexion", "Connexion à MIYASHI", "Cliquez sur le bouton pour vous connecter. Le lien est valable 1 heure.", "Me connecter", link(), d.token)];
    case "reauthentication":
      return [{ to: email, subject: "Votre code de confirmation — MIYASHI", html: layout("Confirmez qu'il s'agit bien de vous", "Saisissez ce code dans MIYASHI pour continuer.", undefined, d.token), text: `Votre code MIYASHI : ${d.token}` }];
    case "recovery": {
      if (providers.length > 0 && !providers.includes("email") && !providers.includes("phone")) {
        // Google / Facebook / LinkedIn / Apple only: no local password, so no reset link (no classic reset e-mail).
        const via = providers.map((p) => PROVIDER_LABEL[p] ?? p).join(" ou ") || "votre fournisseur de connexion";
        const intro = `Vous avez demandé un nouveau mot de passe, mais votre compte MIYASHI n'en a pas : vous vous connectez avec ${esc(via)}. Revenez sur MIYASHI et choisissez « ${esc(via)} » sur la page de connexion.`;
        return [{ to: email, subject: "Comment vous connecter — MIYASHI", html: layout("Votre compte n'a pas de mot de passe", intro, { label: "Aller à la connexion", href: `${SITE}/auth` }),
          text: `Votre compte MIYASHI n'a pas de mot de passe : connectez-vous avec ${via} sur ${SITE}/auth` }];
      }
      return [one(email, "Réinitialisez votre mot de passe", "Nouveau mot de passe", "Vous avez demandé à changer votre mot de passe. Cliquez sur le bouton pour en choisir un nouveau. Le lien est valable 1 heure.", "Choisir un nouveau mot de passe", link(), d.token)];
    }
    case "email_change": {
      // Field names are reversed upstream: token_hash_new goes with the CURRENT address, token_hash with the NEW one.
      const mails: Mail[] = [];
      if (d.token_hash_new && email) mails.push(one(email, "Confirmez le changement d'adresse", "Changement d'adresse e-mail", `Confirmez que l'adresse de votre compte devient ${user.new_email ?? "la nouvelle adresse"}.`, "Confirmer le changement", link(d.token_hash_new), d.token));
      if (user.new_email) mails.push(one(user.new_email, "Confirmez votre nouvelle adresse", "Nouvelle adresse e-mail", "Confirmez que cette adresse devient celle de votre compte MIYASHI.", "Confirmer cette adresse", link(d.token_hash), d.token_new || d.token));
      return mails;
    }
    default:
      return [];
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method === "GET") return new Response(JSON.stringify({ configured: !!Deno.env.get("RESEND_API_KEY") }), { headers: { "Content-Type": "application/json" } });
  if (!(await isInternal(req))) return json({ error: "Unauthorized" }, 401);

  const { user, email_data } = await req.json().catch(() => ({})) as { user?: AuthUser; email_data?: EmailData };
  if (!user?.id || !email_data?.email_action_type) return json({ error: "bad request" }, 400);
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) { console.error("auth-email: RESEND_API_KEY missing"); return json({ sent: 0, reason: "not_configured" }, 503); }
  const from = Deno.env.get("EMAIL_FROM") ?? "MIYASHI <onboarding@resend.dev>";

  let sent = 0;
  for (const m of build(user, email_data)) {
    if (!m.to) continue;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
    });
    if (r.ok) sent++;
    else console.error("auth-email", email_data.email_action_type, `HTTP ${r.status}`);   // never log the address or the link
  }
  return json({ sent }, sent ? 200 : 502);
});
