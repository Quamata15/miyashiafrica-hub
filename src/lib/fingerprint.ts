// Lot 16 · empreinte d'appareil pour repérer les comptes multiples (fraude au parrainage, comptes bannis).
// Seul un hachage SHA-256 quitte le navigateur, et le serveur le hache encore : aucune donnée brute n'est stockée.
import { supabase } from "@/integrations/supabase/client";

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function canvasSignature(): string {
  try {
    const c = document.createElement("canvas");
    c.width = 200; c.height = 40;
    const g = c.getContext("2d");
    if (!g) return "";
    g.textBaseline = "top"; g.font = "16px Arial"; g.fillStyle = "#e8a317"; g.fillRect(0, 0, 100, 20);
    g.fillStyle = "#17151f"; g.fillText("MIYASHI ✓ 2026", 4, 12);
    return c.toDataURL().slice(-64);
  } catch { return ""; }
}

export async function deviceFingerprint(): Promise<string> {
  const n = navigator as Navigator & { deviceMemory?: number };
  const parts = [
    n.userAgent, n.language, (n.languages ?? []).join(","), n.platform, String(n.hardwareConcurrency ?? ""), String(n.deviceMemory ?? ""),
    `${screen.width}x${screen.height}x${screen.colorDepth}`, Intl.DateTimeFormat().resolvedOptions().timeZone, String(n.maxTouchPoints ?? 0), canvasSignature(),
  ];
  return sha256(parts.join("|"));
}

const KEY = "miyashi_fp_sent";
/** Envoie l'empreinte une fois par session et par compte. */
export async function registerDevice(userId: string): Promise<void> {
  try {
    if (!crypto?.subtle || sessionStorage.getItem(KEY) === userId) return;
    sessionStorage.setItem(KEY, userId);
    await supabase.rpc("register_device_fp", { p_fp: await deviceFingerprint() });
  } catch { /* best effort */ }
}
