// Lot 16 · console de protection : gels de portefeuille, comptes liés, rotation des secrets, test de restauration.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { errMsg } from "@/lib/ai";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { DatabaseBackup, KeyRound, Link2, Snowflake } from "lucide-react";

type Freeze = { id: string; user_id: string; full_name: string | null; reason: string; frozen_at: string; lifted_at: string | null; note: string | null };
type Linked = { fp_hash: string; accounts: number; users: { user_id: string; name: string | null }[]; last_seen: string };
type Secret = { name: string; location: string; last_rotated: string; max_age_days: number; age_days: number; overdue: boolean; notes: string | null };
type Drill = { ok: boolean; issues: string[]; backup: string | null };

const day = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });

export default function AdminShield() {
  const [freezes, setFreezes] = useState<Freeze[]>([]);
  const [linked, setLinked] = useState<Linked[] | null>(null);
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    supabase.rpc("admin_wallet_freezes", { p_active: false }).then(({ data }) => setFreezes((data as Freeze[]) ?? []));
    supabase.rpc("admin_linked_accounts", { p_days: 90 }).then(({ data, error }) => setLinked(error ? [] : (data as unknown as Linked[]) ?? []));
    supabase.rpc("admin_secret_rotation").then(({ data }) => setSecrets((data as Secret[]) ?? []));
  }, []);
  useEffect(load, [load]);

  const unfreeze = async (userId: string) => {
    const note = window.prompt("Note de vérification (visible dans le journal)") ?? "";
    const { error } = await supabase.rpc("admin_wallet_unfreeze", { p_user: userId, p_note: note || undefined });
    if (error) return toast.error(errMsg(error));
    toast.success("Portefeuille débloqué"); load();
  };
  const freeze = async (userId: string) => {
    const reason = window.prompt("Raison du gel");
    if (!reason) return;
    const { error } = await supabase.rpc("admin_wallet_freeze", { p_user: userId, p_reason: reason });
    if (error) return toast.error(errMsg(error));
    toast.success("Portefeuille gelé"); load();
  };
  const rotated = async (name: string) => {
    if (!window.confirm(`Confirmer que « ${name} » vient d'être renouvelé ?`)) return;
    const { error } = await supabase.rpc("admin_mark_secret_rotated", { p_name: name });
    if (error) return toast.error(errMsg(error));
    toast.success("Date de rotation enregistrée"); load();
  };
  const runDrill = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("backup_restore_drill");
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    setDrill(data as unknown as Drill);
  };
  const active = freezes.filter((f) => !f.lifted_at);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Snowflake className="h-4 w-4" />Portefeuilles gelés <Badge variant={active.length ? "destructive" : "outline"}>{active.length}</Badge></CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-xs text-muted-foreground">Gel automatique quand l'argent part vers trop de destinataires ou bien plus vite que d'habitude. Vérifiez avec le client avant de débloquer.</p>
          {freezes.length === 0 && <p className="text-muted-foreground">Aucun gel.</p>}
          {freezes.slice(0, 30).map((f) => (
            <div key={f.id} className="rounded-lg border p-2">
              <p className="font-medium">{f.full_name ?? f.user_id.slice(0, 8)} {f.lifted_at ? <Badge variant="outline">levé</Badge> : <Badge variant="destructive">actif</Badge>}</p>
              <p className="text-xs text-muted-foreground">{f.reason} · {day(f.frozen_at)}{f.note ? ` · ${f.note}` : ""}</p>
              {!f.lifted_at && <Button size="sm" variant="outline" className="mt-1" onClick={() => unfreeze(f.user_id)}>Débloquer</Button>}
            </div>
          ))}
          <ManualFreeze onFreeze={freeze} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Link2 className="h-4 w-4" />Comptes liés (même appareil)</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-xs text-muted-foreground">Plusieurs comptes utilisés depuis le même appareil sur 90 jours. Normal dans une famille ; suspect pour le parrainage ou un compte banni.</p>
          {linked === null ? <p className="text-muted-foreground">…</p> : linked.length === 0 ? <p className="text-muted-foreground">Rien de suspect.</p> : linked.slice(0, 30).map((l) => (
            <div key={l.fp_hash} className="rounded-lg border p-2">
              <p className="font-medium">{l.accounts} comptes · vu le {day(l.last_seen)}</p>
              <p className="text-xs text-muted-foreground">{l.users.map((u) => u.name ?? u.user_id.slice(0, 8)).join(", ")}</p>
              <div className="mt-1 flex flex-wrap gap-1">{l.users.map((u) => <Button key={u.user_id} size="sm" variant="ghost" className="h-7 text-xs" onClick={() => freeze(u.user_id)}>Geler {u.name ?? u.user_id.slice(0, 6)}</Button>)}</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4" />Rotation des secrets (90 jours)</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          <p className="text-xs text-muted-foreground">Seuls les noms sont suivis ici, jamais les valeurs. Renouvelez le secret à l'endroit indiqué, puis cliquez « Fait ».</p>
          {secrets.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-2 border-b border-foreground/5 py-1 last:border-0">
              <span><span className="font-medium">{s.name}</span> {s.overdue && <Badge variant="destructive">en retard</Badge>}
                <span className="block text-xs text-muted-foreground">{s.location} · il y a {s.age_days} j</span></span>
              <Button size="sm" variant="outline" onClick={() => rotated(s.name)}>Fait</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><DatabaseBackup className="h-4 w-4" />Sauvegardes et restauration</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-xs text-muted-foreground">Sauvegarde quotidienne chiffrée (AES-256, clé dans Supabase Vault), relue après écriture. Le test de restauration tourne chaque mois ; vous pouvez le lancer maintenant.</p>
          <Button size="sm" disabled={busy} onClick={runDrill}>{busy ? "…" : "Lancer le test de restauration"}</Button>
          {drill && (drill.ok
            ? <p className="text-emerald-700 dark:text-emerald-300">Test réussi · {drill.backup}</p>
            : <ul className="list-disc pl-5 text-destructive">{drill.issues.map((i) => <li key={i}>{i}</li>)}</ul>)}
        </CardContent>
      </Card>
    </div>
  );
}

function ManualFreeze({ onFreeze }: { onFreeze: (id: string) => void }) {
  const [id, setId] = useState("");
  const ok = /^[0-9a-f-]{36}$/i.test(id.trim());
  return (
    <div className="flex gap-2 pt-1">
      <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Identifiant du compte à geler" className="h-8 text-xs" />
      <Button size="sm" variant="outline" disabled={!ok} onClick={() => onFreeze(id.trim())}>Geler</Button>
    </div>
  );
}
