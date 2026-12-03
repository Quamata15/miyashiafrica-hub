// Driver photo: mandatory to accept runs and on the badge (the seller checks the face before the hand-over).
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { uploadFile } from "@/lib/upload";
import { errMsg } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Camera, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";

export default function DriverPhoto({ photoUrl, avatarUrl, onSaved, compact = false }: {
  photoUrl?: string | null; avatarUrl?: string | null; onSaved: (url: string) => void; compact?: boolean;
}) {
  const { user } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const save = async (url: string) => {
    const { error } = await supabase.rpc("set_driver_photo", { p_url: url });
    if (error) throw error;
    onSaved(url);
    toast.success("Photo enregistrée");
  };
  const pick = async (f?: File | null) => {
    if (!f || !user) return;
    if (!f.type.startsWith("image/")) return toast.error("Choisissez une photo");
    setBusy(true);
    try { await save(await uploadFile("avatars", user.id, f)); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const ownAvatar = avatarUrl && user && avatarUrl.includes(`/avatars/${user.id}/`) ? avatarUrl : null;

  return (
    <div className={`flex items-center gap-3 ${compact ? "" : "rounded-2xl border border-amber-500/40 bg-amber-500/[0.06] p-4"}`}>
      {photoUrl ? <img loading="lazy" decoding="async" src={photoUrl} alt="Ma photo de livreur" className="h-16 w-16 shrink-0 rounded-full object-cover" />
        : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-muted"><UserRound className="h-8 w-8 text-muted-foreground" /></span>}
      <div className="min-w-0 flex-1 space-y-2">
        {!photoUrl && !compact && <p className="text-sm"><b>Photo obligatoire.</b> Le vendeur vérifie votre visage avant de vous remettre un colis. Sans photo, vous ne pouvez pas accepter de course ni obtenir votre badge.</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Camera className="mr-1.5 h-4 w-4" />}{photoUrl ? "Changer la photo" : "Prendre ma photo"}
          </Button>
          {!photoUrl && ownAvatar && <Button size="sm" variant="outline" disabled={busy} onClick={() => save(ownAvatar).catch((e) => toast.error(errMsg(e)))}>Utiliser ma photo de profil</Button>}
        </div>
        <p className="text-[11px] text-muted-foreground">Visage de face, bien éclairé, sans lunettes de soleil ni casque.</p>
      </div>
      <input ref={input} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
