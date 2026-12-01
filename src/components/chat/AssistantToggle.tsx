// For an owner whose shop assistant is on: take over a conversation, or hand it back.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Bot, Hand } from "lucide-react";

export default function AssistantToggle({ conversationId }: { conversationId: string }) {
  const { user } = useAuth();
  const [on, setOn] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!user) return;
    supabase.from("shop_assistants").select("enabled").eq("owner_id", user.id).maybeSingle().then(({ data }) => setOn(!!data?.enabled));
    supabase.from("conversations").select("assistant_paused_until").eq("id", conversationId).maybeSingle()
      .then(({ data }) => setPaused(!!data?.assistant_paused_until && new Date(data.assistant_paused_until) > new Date()));
  }, [user, conversationId]);
  if (!on) return null;
  const toggle = async () => {
    const { error } = await supabase.rpc("set_assistant_pause", { p_conversation: conversationId, p_minutes: paused ? 0 : 60 * 24 });
    if (error) return toast.error(error.message);
    setPaused(!paused);
    toast.success(paused ? "L'assistant répond de nouveau dans cette conversation" : "Vous avez la main pour 24 h");
  };
  return (
    <Button size="sm" variant="outline" onClick={toggle} title={paused ? "Rendre la conversation à l'assistant" : "Répondre vous-même"}>
      {paused ? <Bot className="h-4 w-4 sm:mr-1" /> : <Hand className="h-4 w-4 sm:mr-1" />}<span className="hidden sm:inline">{paused ? "Rendre à l'assistant" : "Prendre la main"}</span>
    </Button>
  );
}
