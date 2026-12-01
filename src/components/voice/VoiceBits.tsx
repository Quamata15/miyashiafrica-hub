// Voice for people who prefer to speak or listen: record a short presentation of a product or
// service (in any language: éwé, fon, wolof…), and read a listing aloud.
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { uploadFile } from "@/lib/upload";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Mic, Square, Trash2, Volume2, VolumeX } from "lucide-react";

const MAX_SECONDS = 90;

/** Records up to 90 s, uploads it and returns the public URL. */
export function VoicePitchRecorder({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const { user } = useAuth();
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number>();
  useEffect(() => () => { window.clearInterval(timer.current); rec?.stream.getTracks().forEach((t) => t.stop()); }, [rec]);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return toast.error("L'enregistrement n'est pas pris en charge par ce navigateur");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
      const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(timer.current);
        const mime = (r.mimeType || "audio/webm").split(";")[0];
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        if (!user) return;
        setBusy(true);
        try { onChange(await uploadFile("product-media", user.id, new File([new Blob(chunks.current, { type: mime })], `voix.${ext}`, { type: mime }))); }
        catch { toast.error("Envoi de l'enregistrement impossible"); } finally { setBusy(false); setRec(null); }
      };
      r.start();
      setRec(r); setSecs(0);
      timer.current = window.setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) r.stop(); return s + 1; }), 1000);
    } catch { toast.error("Autorisez le micro pour enregistrer"); }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {rec ? <Button type="button" variant="destructive" size="sm" onClick={() => rec.stop()}><Square className="mr-1 h-4 w-4" />Arrêter ({secs} s)</Button>
          : <Button type="button" variant="outline" size="sm" onClick={start} disabled={busy}>{busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Mic className="mr-1 h-4 w-4" />}{value ? "Réenregistrer" : "Enregistrer une présentation vocale"}</Button>}
        {value && !rec && <>
          <audio src={value} controls className="h-9 max-w-[240px]" />
          <Button type="button" size="icon" variant="ghost" aria-label="Supprimer l'enregistrement" onClick={() => onChange(null)}><Trash2 className="h-4 w-4" /></Button>
        </>}
      </div>
      <p className="text-xs text-muted-foreground">Facultatif, {MAX_SECONDS} s maximum, dans la langue de vos clients. Ne donnez pas de numéro de téléphone.</p>
    </div>
  );
}

/** Reads a text aloud with the phone's voice (French by default). */
export function ListenButton({ text, lang = "fr-FR", className }: { text: string; lang?: string; className?: string }) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);
  if (!("speechSynthesis" in window) || !text.trim()) return null;
  const toggle = () => {
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(text.slice(0, 3000));
    u.lang = lang; u.rate = 0.95;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u); setSpeaking(true);
  };
  return (
    <Button type="button" variant="outline" size="sm" onClick={toggle} className={className} aria-pressed={speaking}>
      {speaking ? <VolumeX className="mr-1 h-4 w-4" /> : <Volume2 className="mr-1 h-4 w-4" />}{speaking ? "Arrêter" : "Écouter"}
    </Button>
  );
}

/** Seller's voice presentation on a listing. */
export function VoicePitch({ url, label = "Présentation du vendeur" }: { url: string | null | undefined; label?: string }) {
  if (!url) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border bg-card/60 p-2 text-sm">
      <Mic className="h-4 w-4 text-primary" /><span>{label}</span>
      <audio src={url} controls preload="none" className="h-9 max-w-full flex-1" />
    </div>
  );
}
