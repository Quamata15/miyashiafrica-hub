// Lot 16 · protections visibles par l'utilisateur : mode coffre, gel préventif, nouvel appareil,
// gros retraits annulables et journal d'activité complet.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useStepUp } from "@/components/security/StepUp";
import { EVENT_LABEL, secError } from "@/lib/security";
import { fcfa } from "@/lib/prefs";
import { T } from "@/lib/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Activity, AlertOctagon, Clock, Lock, Smartphone } from "lucide-react";

type Shield = { vault?: boolean; frozen?: string | null; new_device?: boolean; new_device_cap?: number; has_mfa?: boolean };
type Pending = { id: string; amount: number; phone_masked: string | null; created_at: string; release_at: string | null };
type Act = { at: string; category: string; label: string; detail: Record<string, unknown> };

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export function useShield() {
  const [s, setS] = useState<Shield | null>(null);
  const load = useCallback(() => { supabase.rpc("my_security_status").then(({ data }) => setS((data as Shield) ?? null)); }, []);
  useEffect(load, [load]);
  return { shield: s, reload: load };
}

/** Bandeaux d'alerte : portefeuille gelé, appareil récent. */
export function ShieldBanners({ shield }: { shield: Shield | null }) {
  if (!shield) return null;
  return (
    <>
      {shield.frozen && (
        <div role="alert" className="mb-4 flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <p><b><T>Portefeuille gelé par précaution.</T></b> {shield.frozen}. <T>Écrivez au support depuis l'app : nous débloquons après vérification.</T></p>
        </div>
      )}
      {shield.new_device && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p><T>Nouvel appareil : pendant 24 h, vos sorties d'argent sont limitées à</T> <b>{fcfa(shield.new_device_cap ?? 25000)}</b>. <T>C'est une protection si quelqu'un a volé votre mot de passe.</T></p>
        </div>
      )}
    </>
  );
}

/** Mode coffre : bloque retraits et paiements QR ; se désactive seulement avec la double authentification. */
export function VaultCard({ shield, onChange }: { shield: Shield | null; onChange: () => void }) {
  const { ask, dialog } = useStepUp();
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    setBusy(true);
    const call = () => supabase.rpc("set_wallet_vault", { p_on: on });
    let { error } = await call();
    if (error && secError(error).code === "SEC_REAUTH" && (await ask())) ({ error } = await call());
    setBusy(false);
    if (error) return toast.error(secError(error).text);
    toast.success(on ? "Mode coffre activé : votre argent ne peut plus sortir" : "Mode coffre désactivé");
    onChange();
  };
  return (
    <Card>
      {dialog}
      <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Lock className="h-5 w-5 text-primary" /><T>Mode coffre</T></CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        <label className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground"><T>Bloque les retraits et les paiements QR tant que vous ne le désactivez pas avec votre code de double authentification. Idéal pour une épargne.</T></span>
          <Switch checked={!!shield?.vault} disabled={busy || !shield} onCheckedChange={toggle} aria-label="Mode coffre" />
        </label>
        {shield && !shield.has_mfa && <p className="text-xs text-amber-700 dark:text-amber-300"><T>Activez d'abord la double authentification.</T></p>}
      </CardContent>
    </Card>
  );
}

/** Retraits en attente : un gros retrait part après 24 h et peut être annulé jusque-là. */
export function PendingWithdrawals({ onChange }: { onChange?: () => void }) {
  const [rows, setRows] = useState<Pending[]>([]);
  const load = useCallback(() => { supabase.rpc("my_pending_withdrawals").then(({ data }) => setRows((data as Pending[]) ?? [])); }, []);
  useEffect(load, [load]);
  if (!rows.length) return null;
  const cancel = async (id: string) => {
    if (!window.confirm("Annuler ce retrait ? L'argent revient tout de suite dans votre portefeuille.")) return;
    const { error } = await supabase.rpc("cancel_my_withdrawal", { p_tx: id });
    if (error) return toast.error(secError(error).text);
    toast.success("Retrait annulé : l'argent est revenu dans votre portefeuille");
    load(); onChange?.();
  };
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Clock className="h-4 w-4 text-primary" /><T>Retraits en attente</T></CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
            <span><b>{fcfa(Number(r.amount))}</b> {r.phone_masked ? `→ ${r.phone_masked}` : ""}
              {r.release_at && new Date(r.release_at) > new Date() && <span className="block text-xs text-muted-foreground">Délai de sécurité : part le {fmt(r.release_at)}</span>}
            </span>
            <Button size="sm" variant="outline" onClick={() => cancel(r.id)}>Ce n'est pas moi, annuler</Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

const CAT: Record<string, string> = { security: "Sécurité", login: "Connexion", money: "Argent", staff: "Équipe MIYASHI" };
const MONEY: Record<string, string> = { withdrawal: "Retrait", withdrawal_reversal: "Retrait annulé ou refusé", qr_payment: "Paiement QR", purchase: "Achat", refund: "Remboursement", escrow_release: "Vente encaissée", topup: "Recharge", deposit: "Recharge" };
const EXTRA_EVENTS: Record<string, string> = {
  wallet_frozen: "Portefeuille gelé par précaution", wallet_unfrozen: "Portefeuille débloqué", vault_on: "Mode coffre activé", vault_off: "Mode coffre désactivé",
  withdrawal_cancelled: "Retrait annulé", session_hijack_blocked: "Session suspecte fermée", session_network_changed: "Session sur un autre réseau",
};

/** Journal complet : tout ce qui s'est passé sur le compte, y compris les actions de l'équipe. */
export function ActivityLog() {
  const [rows, setRows] = useState<Act[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => { supabase.rpc("my_activity_log", { p_limit: all ? 300 : 40 }).then(({ data }) => setRows((data as Act[]) ?? [])); }, [all]);
  const label = (a: Act) => a.category === "security" ? (EVENT_LABEL[a.label] ?? EXTRA_EVENTS[a.label] ?? a.label)
    : a.category === "money" ? `${MONEY[a.label] ?? a.label} : ${fcfa(Number(a.detail.amount ?? 0))}${a.detail.status === "pending" ? " (en attente)" : ""}`
    : a.category === "login" ? `Appareil connecté : ${a.label}` : `Action de l'équipe : ${a.label}`;
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Activity className="h-5 w-5 text-primary" /><T>Journal d'activité</T></CardTitle></CardHeader>
      <CardContent>
        {!rows ? <p className="text-sm text-muted-foreground">…</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground"><T>Rien à signaler.</T></p> : (
          <ul className="max-h-96 space-y-1.5 overflow-y-auto text-sm">
            {rows.map((a, i) => (
              <li key={i} className="flex justify-between gap-3 border-b border-foreground/5 pb-1.5 last:border-0">
                <span><span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide">{CAT[a.category] ?? a.category}</span>{label(a)}</span>
                <span className="shrink-0 text-muted-foreground">{fmt(a.at)}</span>
              </li>
            ))}
          </ul>
        )}
        {!all && rows && rows.length >= 40 && <Button variant="link" className="px-0" onClick={() => setAll(true)}>Tout afficher</Button>}
      </CardContent>
    </Card>
  );
}
