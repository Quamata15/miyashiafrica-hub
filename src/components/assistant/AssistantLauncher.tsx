// Floating button bottom-right that opens the platform assistant on every page.
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { onOpenAssistant, usePlatformAssistant } from "@/lib/assistant";
import AssistantChat from "@/components/assistant/AssistantChat";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Sparkles } from "lucide-react";

// Pages with their own full-screen tools, where a floating button would get in the way.
const HIDDEN = [/^\/admin/, /^\/caisse/, /^\/entretien-ia/, /^\/auth/, /^\/support/, /^\/messages/];

export default function AssistantLauncher() {
  const settings = usePlatformAssistant();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState<string | undefined>();
  useEffect(() => onOpenAssistant((q) => { setQuestion(q); setOpen(true); }), []);

  if (!settings?.enabled) return null;
  const showButton = settings.floating && !HIDDEN.some((r) => r.test(pathname));
  return (
    <>
      {showButton && !open && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Ouvrir ${settings.name}`}
          className="no-print group fixed bottom-[5.5rem] right-4 z-50 flex items-center gap-2 rounded-full bg-gradient-to-br from-primary to-amber-600 p-3.5 text-primary-foreground shadow-elevated ring-4 ring-primary/15 transition hover:scale-105 md:bottom-6 md:right-6 sm:pr-5">
          <Sparkles className="h-5 w-5" />
          <span className="hidden text-sm font-semibold sm:inline">Une question ?</span>
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-background bg-emerald-500" aria-hidden />
        </button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b bg-gradient-to-br from-primary/15 via-transparent to-transparent p-4 text-left">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-primary to-amber-600 text-primary-foreground shadow-card"><Sparkles className="h-5 w-5" /></span>
              <div className="min-w-0">
                <SheetTitle className="font-display">{settings.name}</SheetTitle>
                <SheetDescription className="flex items-center gap-1.5 text-xs"><span className="h-2 w-2 rounded-full bg-emerald-500" />En ligne · répond en quelques secondes</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <AssistantChat settings={settings} initialQuestion={question} onNavigate={() => setOpen(false)} className="flex-1 p-3" />
          <div className="border-t px-4 py-2.5 text-xs text-muted-foreground">
            Vous vendez ou proposez un service ? <Link to="/assistants" onClick={() => setOpen(false)} className="font-medium text-primary underline">Créez votre assistant personnel</Link> pour répondre à vos clients 24 h/24.
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
