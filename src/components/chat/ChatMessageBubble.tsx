import { Check, CheckCheck, MapPin, Download, FileText, Video } from "lucide-react";
import { TranslateMessage } from "./ChatExtras";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { freshChatLink, internalPath, safeHref } from "@/lib/safe-url";

interface ChatMessageBubbleProps {
  message: {
    id: string;
    sender_id: string;
    content: string;
    message_type: string;
    attachment_url: string | null;
    attachment_name: string | null;
    location_data: any | null;
    is_read: boolean;
    created_at: string;
    is_ai?: boolean;
    risk?: string | null;
  };
  isOwn: boolean;
}

// Links to MIYASHI pages (order, booking) become clickable; other links stay plain text.
const OWN = /^https:\/\/(miyashiafrica-hub\.vercel\.app|miyashi\.africa)\//;
function linkify(text: string) {
  return text.split(/(https:\/\/\S+)/g).map((part, i) => {
    const own = OWN.test(part) || (typeof window !== "undefined" && part.startsWith(window.location.origin + "/"));
    const path = own ? internalPath(part) : null;
    return path
      ? <a key={i} href={path} className="font-medium underline">{part.includes("/checkout") ? "Commander maintenant" : part.includes("/service/") ? "Réserver" : part}</a>
      : part;
  });
}

// Warnings shown on messages the server flagged as a likely scam (never on your own messages).
const RISK_TEXT: Record<string, string> = {
  off_platform_payment: "Ce message demande de payer en dehors de MIYASHI. Ne le faites jamais : vous perdriez la protection de l'achat.",
  code_request: "On vous demande un code. MIYASHI ne demande jamais vos codes SMS, PIN ou de secours : ne les donnez à personne.",
  fake_prize: "Gain ou cadeau surprise : c'est très souvent une arnaque.",
  external_link: "Un lien externe a été masqué pour votre sécurité.",
};

const ChatMessageBubble = ({ message, isOwn }: ChatMessageBubbleProps) => {
  const risks = isOwn ? [] : (message.risk ?? "").split(",").filter((r) => RISK_TEXT[r]);
  // Only https links are shown; private chat files get a fresh one-hour link.
  const [att, setAtt] = useState(() => safeHref(message.attachment_url));
  useEffect(() => {
    let live = true;
    freshChatLink(message.attachment_url).then((u) => { if (live) setAtt(u); });
    return () => { live = false; };
  }, [message.attachment_url]);
  const renderContent = () => {
    switch (message.message_type) {
      case 'image':
        return (
          <div className="space-y-1">
            {att && (
              <a href={att} target="_blank" rel="noopener noreferrer">
                <img
                  src={att}
                  alt="Photo"
                  className="max-w-[240px] rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                  loading="lazy"
                />
              </a>
            )}
            {message.content && message.content !== '📷 Photo' && (
              <p className="text-sm">{message.content}</p>
            )}
          </div>
        );

      case 'file':
        return (
          <a
            href={att || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-3 p-2 rounded-lg transition-colors ${
              isOwn ? 'bg-primary-foreground/10 hover:bg-primary-foreground/20' : 'bg-background/50 hover:bg-background/80'
            }`}
          >
            <div className="h-10 w-10 rounded-lg bg-primary/20 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{message.attachment_name || 'Fichier'}</p>
              <p className="text-xs opacity-70">Télécharger</p>
            </div>
            <Download className="h-4 w-4 shrink-0 opacity-60" />
          </a>
        );

      case 'location': {
        const raw = message.location_data;
        const loc = raw && Number.isFinite(Number(raw.lat)) && Number.isFinite(Number(raw.lng))
          ? { lat: Number(raw.lat), lng: Number(raw.lng), label: typeof raw.label === "string" ? raw.label : "" } : null;
        if (!loc) return <p className="text-sm">{message.content}</p>;
        return (
          <a
            href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`block p-2 rounded-lg transition-colors ${
              isOwn ? 'bg-primary-foreground/10 hover:bg-primary-foreground/20' : 'bg-background/50 hover:bg-background/80'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <MapPin className="h-4 w-4 text-destructive" />
              <span className="text-sm font-medium">{loc.label || 'Position partagée'}</span>
            </div>
            <div className="rounded-md overflow-hidden bg-muted h-24 flex items-center justify-center">
              <img loading="lazy" decoding="async"
                src={`https://maps.googleapis.com/maps/api/staticmap?center=${loc.lat},${loc.lng}&zoom=15&size=300x120&markers=color:red%7C${loc.lat},${loc.lng}&key=`}
                alt="Map"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
              <div className="absolute text-xs text-muted-foreground">
                📍 {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}
              </div>
            </div>
          </a>
        );
      }
      case 'audio':
        return att ? (
          <audio controls preload="none" src={att} className="max-w-[240px] h-10" aria-label="Message vocal" />
        ) : <p className="text-sm">{message.content}</p>;

      case 'video_call':
        return (
          <a href={att || '#'} target="_blank" rel="noopener noreferrer"
            className={`flex items-center gap-3 p-2 rounded-lg ${isOwn ? 'bg-primary-foreground/10' : 'bg-background/50'}`}>
            <span className="h-10 w-10 rounded-lg bg-accent/20 flex items-center justify-center"><Video className="h-5 w-5 text-accent" /></span>
            <span className="text-sm font-medium">Appel vidéo<span className="block text-xs opacity-70">Rejoindre l'appel</span></span>
          </a>
        );

      case 'service_request':
      case 'quote':
        return (
          <div className={`rounded-lg p-2 ${isOwn ? 'bg-primary-foreground/10' : 'bg-background/50'}`}>
            <p className="text-sm whitespace-pre-line break-words">{message.content}</p>
            {message.message_type === 'quote' && (
              <Link to="/quotes" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline">
                <FileText className="h-3.5 w-3.5" />{isOwn ? 'Voir mes devis' : 'Lire les termes et payer en séquestre'}
              </Link>
            )}
          </div>
        );

      default:
        return (<>
          <p className="text-sm whitespace-pre-line break-words">{linkify(message.content)}</p>
          {!isOwn && message.content && message.content.length > 1 && <TranslateMessage messageId={message.id} />}
        </>);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex ${isOwn ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`max-w-[70%] rounded-2xl px-4 py-2.5 ${
          isOwn
            ? "bg-gradient-hero text-primary-foreground rounded-br-sm"
            : "bg-muted rounded-bl-sm"
        }`}
      >
        {message.is_ai && <p className={`mb-1 text-[11px] font-medium ${isOwn ? "text-primary-foreground/80" : "text-primary"}`}>🤖 Assistant IA de la boutique</p>}
        {renderContent()}
        {risks.length > 0 && (
          <div role="alert" className="mt-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-300">
            <p className="font-semibold">⚠️ Prudence</p>
            {risks.map((r) => <p key={r}>{RISK_TEXT[r]}</p>)}
            <a href="/securite" className="font-medium underline">Conseils de sécurité</a>
          </div>
        )}
        <div className={`flex items-center justify-end gap-1 mt-1 ${
          isOwn ? "text-primary-foreground/70" : "text-muted-foreground"
        }`}>
          <span className="text-xs">{format(new Date(message.created_at), "HH:mm")}</span>
          {isOwn && (
            message.is_read ? <CheckCheck className="h-3 w-3" /> : <Check className="h-3 w-3" />
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default ChatMessageBubble;
