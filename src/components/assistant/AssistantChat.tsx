// Conversation with the platform assistant (floating panel and Support page).
import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { aiAssist, AiNotConfigured } from "@/lib/ai";
import { linkify, type PlatformAssistant } from "@/lib/assistant";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string; error?: boolean };
const KEY = "miyashi-assistant-chat";
const read = (): Msg[] => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const write = (m: Msg[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(m.slice(-30))); } catch { /* private mode */ } };

function Rich({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  return (
    <>{text.split("\n").map((line, li) => (
      <p key={li} className={line.trim() ? "" : "h-2"}>
        {line.split(/(\*\*[^*]+\*\*)/g).map((part, pi) => {
          if (part.startsWith("**") && part.endsWith("**")) return <strong key={pi}>{part.slice(2, -2)}</strong>;
          return <Fragment key={pi}>{linkify(part).map((x, xi) => !x.href ? <Fragment key={xi}>{x.t}</Fragment>
            : x.href.startsWith("/") ? <Link key={xi} to={x.href} onClick={onNavigate} className="font-medium text-primary underline underline-offset-2">{x.t}</Link>
              : <a key={xi} href={x.href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">{x.t}</a>)}</Fragment>;
        })}
      </p>
    ))}</>
  );
}

export default function AssistantChat({ settings, initialQuestion, onNavigate, className = "" }: {
  settings: PlatformAssistant; initialQuestion?: string; onNavigate?: () => void; className?: string;
}) {
  const { user } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>(read);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const asked = useRef<string | undefined>(undefined);
  useEffect(() => { write(msgs); end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [msgs, busy]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy || !user) return;
    const next: Msg[] = [...msgs.filter((m) => !m.error), { role: "user", content: q }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const { answer } = await aiAssist<{ answer: string }>("support", { messages: next.map(({ role, content }) => ({ role, content })) });
      setMsgs([...next, { role: "assistant", content: answer }]);
    } catch (e) {
      if (e instanceof AiNotConfigured) setOff(true);
      setMsgs([...next, { role: "assistant", error: true, content: e instanceof AiNotConfigured
        ? "L'assistant n'est pas encore activé. Consultez la FAQ ou ouvrez un ticket depuis la page /support : l'équipe vous répondra."
        : `${(e as Error).message}. Réessayez dans un instant.` }]);
    } finally { setBusy(false); }
  };
  useEffect(() => {
    if (initialQuestion && initialQuestion !== asked.current && user) { asked.current = initialQuestion; ask(initialQuestion); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion, user]);

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-2" aria-live="polite">
        <div className="flex gap-2">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-amber-600 text-primary-foreground"><Sparkles className="h-3.5 w-3.5" /></span>
          <div className="rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5 text-sm">{settings.welcome}</div>
        </div>
        {!user ? (
          <div className="rounded-2xl border border-dashed border-primary/40 p-4 text-sm">
            <Link to={`/auth?next=${encodeURIComponent(window.location.pathname)}`} onClick={onNavigate} className="font-semibold text-primary underline">Connectez-vous</Link> pour poser vos questions : l'assistant peut alors suivre vos commandes et vos colis.
          </div>
        ) : !msgs.length && (
          <div className="flex flex-wrap gap-2 pl-9">
            {settings.suggestions.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-left text-xs font-medium hover:border-primary hover:bg-primary/10">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => m.role === "user" ? (
          <div key={i} className="flex justify-end"><div className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">{m.content}</div></div>
        ) : (
          <div key={i} className="flex gap-2">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-amber-600 text-primary-foreground"><Sparkles className="h-3.5 w-3.5" /></span>
            <div className={`max-w-[85%] space-y-1 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm ${m.error ? "border border-destructive/30 bg-destructive/5" : "bg-muted"}`}><Rich text={m.content} onNavigate={onNavigate} /></div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 pl-9" role="status" aria-label="L'assistant écrit">
            {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-primary/70" style={{ animationDelay: `${d * 150}ms` }} />)}
          </div>
        )}
        <div ref={end} />
      </div>
      {user && !off && (
        <form className="mt-2 flex items-end gap-2 rounded-2xl border bg-background p-1.5 focus-within:border-primary/60" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
          <Textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }}
            placeholder="Posez votre question…" aria-label="Votre question" className="max-h-32 min-h-[40px] resize-none border-0 bg-transparent shadow-none focus-visible:ring-0" />
          {msgs.length > 0 && <Button type="button" size="icon" variant="ghost" className="shrink-0 rounded-full" aria-label="Nouvelle conversation" title="Nouvelle conversation" onClick={() => setMsgs([])}><RotateCcw className="h-4 w-4" /></Button>}
          <Button type="submit" size="icon" className="shrink-0 rounded-full" disabled={busy || !input.trim()} aria-label="Envoyer"><ArrowUp className="h-4 w-4" /></Button>
        </form>
      )}
      <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">L'IA peut se tromper. Pour un remboursement ou un cas particulier, ouvrez un ticket ou un litige.</p>
    </div>
  );
}
