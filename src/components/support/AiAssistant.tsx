// Help assistant on the Support page: same conversation as the floating panel.
import { usePlatformAssistant } from "@/lib/assistant";
import AssistantChat from "@/components/assistant/AssistantChat";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkles } from "lucide-react";

export default function AiAssistant() {
  const settings = usePlatformAssistant();
  if (!settings?.enabled) return null;
  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b bg-gradient-to-br from-primary/10 to-transparent pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-primary to-amber-600 text-primary-foreground"><Sparkles className="h-4 w-4" /></span>{settings.name}</CardTitle>
      </CardHeader>
      <CardContent className="p-3"><AssistantChat settings={settings} className="h-[26rem]" /></CardContent>
    </Card>
  );
}
