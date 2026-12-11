// Repair invoices backing a deposit retention (housing and vehicle rentals). Private files: the owner uploads them in the
// folder of the deal or trip, the tenant / renter and the MIYASHI team open them through a short-lived link.
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, FileText, Loader2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { uploadFile } from "@/lib/upload";
import { Button } from "@/components/ui/button";

export const INVOICE_BUCKET = "repair-invoices";

/** Opens a private invoice in a new tab (link valid 5 minutes). */
export function InvoiceLink({ path, label = "Voir la facture" }: { path: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    const { data, error } = await supabase.storage.from(INVOICE_BUCKET).createSignedUrl(path, 300);
    setBusy(false);
    if (error || !data?.signedUrl) { toast.error("Facture indisponible"); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };
  return (
    <Button type="button" size="sm" variant="outline" onClick={open} disabled={busy}>
      {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileText className="mr-1 h-4 w-4" />}{label}
    </Button>
  );
}

/** Uploads the repair invoice (photo or PDF) into `<uid>/<folder>/` and returns its path. */
export function InvoicePicker({ folder, value, onChange }: { folder: string; value: string | null; onChange: (path: string | null) => void }) {
  const { user } = useAuth();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    if (!file || !user) return;
    setBusy(true);
    try { onChange(await uploadFile(INVOICE_BUCKET, `${user.id}/${folder}`, file, { publicUrl: false })); toast.success("Facture jointe"); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  };
  return (
    <div className="flex items-center gap-2">
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <Button type="button" size="sm" variant={value ? "secondary" : "outline"} disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : value ? <CheckCircle2 className="mr-1 h-4 w-4 text-emerald-600" /> : <Upload className="mr-1 h-4 w-4" />}
        {value ? "Facture jointe (changer)" : "Joindre la facture des réparations"}
      </Button>
    </div>
  );
}
