// Guards for links that come from users (chat attachments, portfolios, assistant replies):
// only real https links are opened, and "internal" links can never jump to another site.
import { supabase } from "@/integrations/supabase/client";

/** The link itself if it is a plain https URL, otherwise undefined (blocks javascript:, data:, …). */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** A same-site path ("/checkout?…") from a full MIYASHI link, or null when it would leave the site. */
export function internalPath(url: string): string | null {
  const path = url.replace(/^https:\/\/[^/]+/, "");
  if (!path.startsWith("/") || /^\/[/\\]/.test(path)) return null;
  return path;
}

/** Opens a link in a new tab without giving that page access back to MIYASHI. */
export function openExternal(url: string | null | undefined) {
  const href = safeHref(url);
  if (href) window.open(href, "_blank", "noopener,noreferrer");
}

// Chat files are private: links saved in messages are re-signed for one hour when shown.
const SIGNED = /\/storage\/v1\/object\/sign\/chat-attachments\/([^?]+)/;
const cache = new Map<string, Promise<string | undefined>>();

/** A fresh, short-lived link for a chat attachment (falls back to the saved link). */
export function freshChatLink(url: string | null | undefined): Promise<string | undefined> {
  const safe = safeHref(url);
  const m = safe?.match(SIGNED);
  if (!safe || !m) return Promise.resolve(safe);
  const path = decodeURIComponent(m[1]);
  if (!cache.has(path)) {
    cache.set(path, supabase.storage.from("chat-attachments").createSignedUrl(path, 3600)
      .then(({ data }) => data?.signedUrl ?? safe, () => safe));
    setTimeout(() => cache.delete(path), 50 * 60_000);
  }
  return cache.get(path)!;
}
