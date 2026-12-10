// Account statement: opening and closing balance, totals by category, every movement; CSV and printable PDF.
import { T } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { mrpc } from "@/lib/mobility";
import { downloadCsv, esc, printHtml } from "@/lib/exporting";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Download, Loader2, Printer } from "lucide-react";

type Statement = {
  from: string; to: string; name: string; opening: number; closing: number;
  totals: Record<string, { amount: number; count: number }>;
  rows: { date: string; type: string; label: string | null; amount: number; status: string; reference: string | null }[];
};
const CAT: Record<string, string> = {
  earnings: "Gains", commissions: "Commissions", spending: "Achats et dépenses", refunds: "Remboursements", deposits: "Recharges",
  withdrawals: "Retraits", bonuses: "Bonus et fidélité", other: "Autres",
};
const STATUS: Record<string, string> = { completed: "Effectué", pending: "En attente", failed: "Échoué", cancelled: "Annulé" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const fr = (d: string) => new Date(d).toLocaleDateString("fr-FR");
const frt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Statements() {
  const { user } = useAuth();
  const now = new Date();
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(iso(now));
  const [s, setS] = useState<Statement | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setBusy(true);
    mrpc<Statement>("my_statement", { p_from: from, p_to: to }).then(setS).catch((e) => toast.error(errMsg(e))).finally(() => setBusy(false));
  };
  useEffect(() => { if (user) load(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const preset = (months: number) => {
    const a = new Date(now.getFullYear(), now.getMonth() - months, 1);
    const b = months === 0 ? now : new Date(now.getFullYear(), now.getMonth() - months + 1, 0);
    setFrom(iso(a)); setTo(iso(b));
  };
  const csv = () => s && downloadCsv(`releve-miyashi-${s.from}-${s.to}`, ["Date", "Libellé", "Type", "Montant (FCFA)", "Statut", "Référence"],
    s.rows.map((r) => [frt(r.date), r.label ?? "", r.type, r.amount, STATUS[r.status] ?? r.status, r.reference ?? ""]));
  const pdf = () => {
    if (!s) return;
    const ok = printHtml(`Relevé MIYASHI ${s.from} ${s.to}`, `<p class="brand">MIYASHI</p><h1>Relevé de compte</h1>
      <p>${esc(s.name)} · du ${esc(fr(s.from))} au ${esc(fr(s.to))}</p>
      <div class="tot"><div>Solde au début : <b>${esc(fcfa(s.opening))}</b></div><div>Solde à la fin : <b>${esc(fcfa(s.closing))}</b></div>
      ${Object.entries(s.totals).map(([k, v]) => `<div>${esc(CAT[k] ?? k)} : <b>${esc(fcfa(v.amount))}</b> (${v.count})</div>`).join("")}</div>
      <table><thead><tr><th>Date</th><th>Libellé</th><th>Statut</th><th class="n">Montant</th></tr></thead><tbody>
      ${s.rows.map((r) => `<tr><td>${esc(frt(r.date))}</td><td>${esc(r.label ?? r.type)}</td><td>${esc(STATUS[r.status] ?? r.status)}</td><td class="n">${esc(fcfa(r.amount))}</td></tr>`).join("")}
      </tbody></table>`);
    if (!ok) toast.error("Autorisez les fenêtres pop-up pour imprimer le relevé");
  };

  return (
    <PageShell title="Relevés de compte" description="Tous les mouvements de votre portefeuille, à télécharger en CSV ou en PDF.">
      <Card className="mb-4"><CardContent className="flex flex-wrap items-end gap-3 p-4">
        <div><Label htmlFor="s-from"><T>Du</T></Label><Input id="s-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><Label htmlFor="s-to"><T>Au</T></Label><Input id="s-to" type="date" value={to} min={from} max={iso(now)} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => preset(0)}><T>Ce mois</T></Button>
          <Button size="sm" variant="ghost" onClick={() => preset(1)}><T>Mois dernier</T></Button>
          <Button size="sm" variant="ghost" onClick={() => { setFrom(`${now.getFullYear()}-01-01`); setTo(iso(now)); }}>Cette année</Button>
        </div>
        <Button onClick={load} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Afficher</Button>
      </CardContent></Card>

      {s && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Solde au {fr(s.from)}</p><p className="text-xl font-bold">{fcfa(s.opening)}</p></CardContent></Card>
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Solde au {fr(s.to)}</p><p className="text-xl font-bold">{fcfa(s.closing)}</p></CardContent></Card>
            {Object.entries(s.totals).slice(0, 6).map(([k, v]) => (
              <Card key={k}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{CAT[k] ?? k} ({v.count})</p><p className={`text-lg font-semibold ${v.amount < 0 ? "text-red-700 dark:text-red-300" : ""}`}>{fcfa(v.amount)}</p></CardContent></Card>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={csv} disabled={!s.rows.length}><Download className="mr-1 h-4 w-4" /><T>CSV (Excel)</T></Button>
            <Button variant="outline" onClick={pdf}><Printer className="mr-1 h-4 w-4" />PDF</Button>
          </div>
          <Card><CardContent className="p-0">
            {s.rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground"><T>Aucun mouvement sur cette période.</T></p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs"><tr><th className="p-2">Date</th><th className="p-2">Libellé</th><th className="p-2">Statut</th><th className="p-2 text-right">Montant</th></tr></thead>
                  <tbody>
                    {s.rows.slice().reverse().map((r, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="whitespace-nowrap p-2 text-xs">{frt(r.date)}</td>
                        <td className="p-2">{r.label ?? r.type}</td>
                        <td className="p-2 text-xs text-muted-foreground">{STATUS[r.status] ?? r.status}</td>
                        <td className={`whitespace-nowrap p-2 text-right font-medium ${r.amount < 0 ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>{r.amount > 0 ? "+" : ""}{fcfa(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent></Card>
        </div>
      )}
    </PageShell>
  );
}
