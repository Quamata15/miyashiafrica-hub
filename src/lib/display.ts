// Per-device display and feedback options (#31 large text / high contrast, #49 vibrations and sounds).
// Stored in localStorage and applied as attributes on <html>, so CSS can react before React renders.
export type DisplayPrefs = { largeText: boolean; highContrast: boolean; haptics: boolean; sound: boolean };
const KEY = "miyashi_display";
const DEFAULTS: DisplayPrefs = { largeText: false, highContrast: false, haptics: true, sound: false };

export function readDisplay(): DisplayPrefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; }
}
export function applyDisplay(p: DisplayPrefs = readDisplay()) {
  const el = document.documentElement;
  el.toggleAttribute("data-large-text", p.largeText);
  el.toggleAttribute("data-high-contrast", p.highContrast);
}
export function writeDisplay(patch: Partial<DisplayPrefs>) {
  const next = { ...readDisplay(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  applyDisplay(next);
  return next;
}

/** Short vibration on success / error, when the phone supports it and the person kept it on. */
export function haptic(kind: "tap" | "success" | "error" = "tap") {
  if (!readDisplay().haptics || typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try { navigator.vibrate(kind === "error" ? [40, 60, 40] : kind === "success" ? [20, 40, 20] : 12); } catch { /* ignore */ }
}

let ctx: AudioContext | null = null;
/** Discreet two-note chime, off by default. */
export function chime(kind: "success" | "error" = "success") {
  if (!readDisplay().sound || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const notes = kind === "success" ? [660, 880] : [330, 247];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.frequency.value = f; o.type = "sine";
      const t = ctx!.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.2);
    });
  } catch { /* ignore */ }
}

/** Feedback for an action result: vibration + optional chime. */
export const feedback = (ok: boolean) => { haptic(ok ? "success" : "error"); chime(ok ? "success" : "error"); };
