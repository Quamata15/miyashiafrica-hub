// Speak instead of typing: a microphone button that writes what you say into a field (French by default).
// For people who are more at ease speaking than writing.
import { useRef, useState } from "react";
import { Mic } from "lucide-react";
import { toast } from "sonner";

type Rec = { start: () => void; stop: () => void; lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void };
type RecCtor = new () => Rec;

const getCtor = (): RecCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const canDictate = () => !!getCtor();

/** Microphone button. Calls onText with what was said. Hidden where the browser cannot listen. */
export function DictateButton({ onText, label = "Parler au lieu d'écrire", lang = "fr-FR", className = "" }: { onText: (text: string) => void; label?: string; lang?: string; className?: string }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  const Ctor = getCtor();
  if (!Ctor) return null;
  const start = () => {
    const r = new Ctor();
    r.lang = lang; r.interimResults = false;
    r.onresult = (e) => { const t = e.results?.[0]?.[0]?.transcript; if (t) onText(t.trim()); };
    r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") toast.error("Le micro n'est pas disponible"); };
    r.onend = () => setOn(false);
    rec.current = r; setOn(true);
    try { r.start(); } catch { setOn(false); }
  };
  return (
    <button type="button" onClick={() => (on ? rec.current?.stop() : start())} aria-label={on ? "Arrêter" : label} title={label}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${on ? "border-destructive bg-destructive/10 text-destructive animate-pulse" : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"} ${className}`}>
      <Mic className="h-4 w-4" />
    </button>
  );
}

/** Reads a short text aloud with the phone's voice. */
export function speak(text: string, lang = "fr-FR") {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.slice(0, 1000));
  u.lang = lang; u.rate = 0.92;
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang.slice(0, 2)));
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
  return true;
}
