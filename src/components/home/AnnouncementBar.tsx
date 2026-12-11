// Site-wide announcement, written by the team in the admin. It sits at the bottom of the screen (above the phone
// bar), never over the page title. Closing it hides it on this device and leaves a reminder in the notifications.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { addReminder } from "@/lib/reminders";

type Announcement = { enabled: boolean; text: string; href: string };
const SEEN = "miyashi_announce_closed";
const idOf = (a: Announcement) => `announce:${a.text.slice(0, 80)}`;

export default function AnnouncementBar() {
  const [a, setA] = useState<Announcement | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    supabase.from("site_content").select("value").eq("key", "announcement").maybeSingle().then(({ data }) => {
      const v = (data?.value as Announcement | null) ?? null;
      let seen = false;
      try { seen = !!v && localStorage.getItem(SEEN) === idOf(v); } catch { /* storage unavailable */ }
      setClosed(seen);
      setA(v);
    });
  }, []);
  if (!a?.enabled || !a.text || closed) return null;
  const close = () => {
    setClosed(true);
    try { localStorage.setItem(SEEN, idOf(a)); } catch { /* private mode */ }
    addReminder({ id: idOf(a), title: "Annonce MIYASHI", text: a.text, href: a.href || undefined });
  };
  const body = <span className="underline-offset-2">{a.text}</span>;
  return (
    <div role="status" className="no-print fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[45] mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground shadow-elevated md:bottom-4">
      <span className="min-w-0 flex-1">
        {a.href ? (a.href.startsWith("/") ? <Link to={a.href} className="underline">{body}</Link> : <a href={a.href} target="_blank" rel="noopener noreferrer" className="underline">{body}</a>) : body}
      </span>
      <button onClick={close} className="shrink-0 rounded-full p-1 hover:bg-white/15" aria-label="Fermer l'annonce"><X className="h-4 w-4" /></button>
    </div>
  );
}
