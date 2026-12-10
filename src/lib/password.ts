// Mirrors the Supabase Auth policy: 8+ characters with lower case, upper case and a digit.
export function passwordProblems(pw: string): string[] {
  const p: string[] = [];
  if (pw.length < 8) p.push("8 caractères minimum");
  if (!/[a-z]/.test(pw)) p.push("une minuscule");
  if (!/[A-Z]/.test(pw)) p.push("une majuscule");
  if (!/[0-9]/.test(pw)) p.push("un chiffre");
  return p;
}

/**
 * Leaked-password check (k-anonymity): only the first 5 characters of the SHA-1 hash leave the device,
 * the password itself never does. No key needed. Returns how many times it appeared in known leaks
 * (0 = not found, or the check could not run — it never blocks a sign-up because of the network).
 */
export async function pwnedCount(pw: string, timeoutMs = 3500): Promise<number> {
  try {
    if (!pw || typeof crypto === "undefined" || !crypto.subtle) return 0;
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(pw));
    const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal: ctrl.signal, referrerPolicy: "no-referrer" });
    clearTimeout(t);
    if (!r.ok) return 0;
    const suffix = hex.slice(5);
    for (const line of (await r.text()).split("\n")) {
      const [s, n] = line.trim().split(":");
      if (s === suffix) return Number(n) || 0;
    }
    return 0;
  } catch {
    return 0;
  }
}
