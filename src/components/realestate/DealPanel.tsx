// One contract (lease, stay or sale) seen by the tenant / buyer or by the owner / agency: payment in the app, keys,
// rent, check-in / check-out reports, notice, deposit and disputes. Nothing is ever paid in cash.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, FileText, KeyRound, Loader2, Plus, Receipt, ShieldAlert, Trash2, Upload, Wallet } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { fcfa } from "@/lib/prefs";
import { uploadFile } from "@/lib/upload";
import { DEAL_KIND, DEAL_STATUS, rrpc, type Deal, type Inspection } from "@/lib/realestate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { T, useT } from "@/lib/i18n";
import { InvoiceLink, InvoicePicker } from "@/components/RepairInvoice";
import { useSync } from "@/lib/sync";

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");
const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

export default function DealPanel({ dealId, onChanged }: { dealId: string; onChanged?: () => void }) {
  const { t: trUi } = useT();
  const [d, setD] = useState<Deal | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { rrpc<Deal>("re_deal_detail", { p_deal: dealId }).then(setD).catch((e) => toast.error(errMsg(e))); }, [dealId]);
  useSync(() => load());
  useEffect(load, [load]);

  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await rrpc(fn, { p_deal: dealId, ...args }); toast.success(ok); load(); onChanged?.(); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setBusy(false); }
  };

  if (!d) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  const tenant = d.role === "tenant", host = d.role === "host";
  const moveIn = d.inspections.find((i) => i.phase === "move_in"), moveOut = d.inspections.find((i) => i.phase === "move_out");
  const rentDue = d.kind === "lease" && ["active", "ending"].includes(d.status) && d.next_rent_due && new Date(d.next_rent_due) <= new Date(Date.now() + 31 * 864e5)
    && !(d.notice_end_date && d.next_rent_due >= d.notice_end_date);

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">{DEAL_KIND[d.kind]} {d.ref}</p>
          <Link to={`/immobilier/annonce/${d.listing.ref}`} className="font-semibold hover:underline">{d.listing.title}</Link>
          <p className="text-xs text-muted-foreground">{d.listing.district}, {d.listing.city}{d.listing.landmark && d.status !== "awaiting_payment" ? ` · ${d.listing.landmark}` : ""}</p>
          <p className="text-xs text-muted-foreground">{tenant ? `Avec ${d.host_name ?? "le propriétaire"}` : `Locataire / acheteur : ${d.tenant_name ?? "—"}`}</p>
        </div>
        <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium">{DEAL_STATUS[d.status]}</span>
      </div>

      <div className="grid gap-2 rounded-xl bg-muted/50 p-3 sm:grid-cols-2">
        {d.kind === "lease" && <>
          <p><T>{"Loyer :"}</T>{" "}<b>{fcfa(d.monthly_rent)}</b> {" "}<T>{"/ mois"}</T></p>
          <p><T>{"Entrée :"}</T>{" "}{day(d.start_date)}</p>
          <p><T>{"Avance :"}</T>{" "}{fcfa(d.advance_amount)} ({d.advance_months} {" "}<T>{"mois)"}</T></p>
          <p><T>{"Caution :"}</T>{" "}{fcfa(d.deposit_amount)}{d.deposit_held > 0 ? trUi(" (bloquée par MIYASHI)") : ""}</p>
          {d.fee_amount > 0 && <p><T>{"Frais d'agence :"}</T>{" "}{fcfa(d.fee_amount)}</p>}
          {d.next_rent_due && ["active", "ending"].includes(d.status) && <p><T>{"Prochain loyer :"}</T>{" "}<b>{day(d.next_rent_due)}</b></p>}
          {d.notice_end_date && <p><T>{"Fin prévue :"}</T>{" "}{day(d.notice_end_date)}</p>}
        </>}
        {d.kind === "stay" && <><p><T>{"Séjour :"}</T>{" "}{day(d.start_date)} → {day(d.end_date)}</p><p><T>{"Montant :"}</T>{" "}<b>{fcfa(d.stay_amount)}</b></p></>}
        {d.kind === "sale" && <><p><T>{"Prix convenu :"}</T>{" "}<b>{fcfa(d.sale_price)}</b></p><p><T>{"Acompte (10 %) :"}</T>{" "}{fcfa(d.sale_deposit)}</p>
          {d.fee_amount > 0 && <p><T>{"Frais d'agence :"}</T>{" "}{fcfa(d.fee_amount)}</p>}
          <p className="sm:col-span-2 text-xs text-muted-foreground"><T>{"Le solde se règle chez le notaire. L'acompte reste bloqué par MIYASHI jusqu'à ce que vous confirmiez tous les deux la signature."}</T></p></>}
        {d.escrow_held > 0 && <p className="sm:col-span-2 text-emerald-700 dark:text-emerald-300">{fcfa(d.escrow_held)} {" "}<T>{"en séquestre MIYASHI"}</T></p>}
      </div>

      {/* Tenant / buyer actions */}
      {tenant && d.status === "awaiting_payment" && (
        <div className="space-y-2 rounded-xl border border-primary/40 p-3">
          <p className="font-semibold"><T>{"À payer dans l'app :"}</T>{" "}{fcfa(d.to_pay)}</p>
          <p className="text-xs text-muted-foreground"><T>{"L'argent est bloqué par MIYASHI et versé"}</T>{" "}{d.kind === "sale" ? trUi("à la signature") : trUi("à la remise des clés")}<T>{". Ne payez jamais en espèces ni par téléphone : en cas de problème, vous êtes remboursé."}</T></p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => act("re_pay_deal", {}, "Paiement effectué, montant en séquestre")}><Wallet className="mr-1 h-4 w-4" /><T>{"Payer avec mon portefeuille"}</T></Button>
            <Button variant="outline" asChild><Link to="/wallet"><T>{"Recharger"}</T></Link></Button>
            <Button variant="ghost" disabled={busy} onClick={() => act("re_cancel_deal", { p_reason: "Annulé par le locataire" }, "Contrat annulé")}><T>{"Annuler"}</T></Button>
          </div>
        </div>
      )}
      {d.status === "paid" && d.kind !== "sale" && tenant && (
        <div className="space-y-2 rounded-xl border p-3">
          <p className="font-semibold"><KeyRound className="mr-1 inline h-4 w-4" /><T>{"Vous avez reçu les clés ?"}</T></p>
          <p className="text-xs text-muted-foreground"><T>{"Vérifiez l'état des lieux d'entrée puis confirmez : le propriétaire est payé. Sans réponse, le versement se fait 3 jours après la date d'entrée, sauf litige."}</T></p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => act("re_confirm_entry", {}, "Remise des clés confirmée")}><T>{"Oui, j'ai les clés"}</T></Button>
            <DisputeButton busy={busy} onSend={(r) => act("re_open_dispute", { p_reason: r }, "Litige ouvert : MIYASHI garde l'argent bloqué")} />
          </div>
        </div>
      )}
      {d.status === "paid" && d.kind === "sale" && (
        <div className="space-y-2 rounded-xl border p-3">
          <p className="font-semibold"><FileText className="mr-1 inline h-4 w-4" /><T>{"Acte signé chez le notaire ?"}</T></p>
          <p className="text-xs text-muted-foreground"><T>{"L'acheteur et le vendeur confirment tous les deux."}</T>{" "}{(tenant ? d.tenant_done : d.host_done) ? trUi("Vous avez confirmé, en attente de l'autre partie.") : ""}</p>
          <div className="flex flex-wrap gap-2">
            {!(tenant ? d.tenant_done : d.host_done) && <Button disabled={busy} onClick={() => act("re_confirm_entry", {}, "Signature confirmée")}><T>{"Je confirme la signature"}</T></Button>}
            <DisputeButton busy={busy} onSend={(r) => act("re_open_dispute", { p_reason: r }, "Litige ouvert")} />
          </div>
        </div>
      )}
      {d.status === "paid" && host && <Button variant="ghost" size="sm" disabled={busy} onClick={() => act("re_cancel_deal", { p_reason: "Annulé par le propriétaire" }, "Contrat annulé, le locataire est remboursé")}><T>{"Annuler et rembourser"}</T></Button>}

      {tenant && rentDue && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 p-3">
          <p className="flex-1"><T>{"Loyer de"}</T>{" "}{new Date(d.next_rent_due!).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })} : <b>{fcfa(d.monthly_rent)}</b></p>
          <Button disabled={busy} onClick={() => act("re_pay_rent", {}, "Loyer payé, quittance disponible")}><Wallet className="mr-1 h-4 w-4" /><T>{"Payer le loyer"}</T></Button>
        </div>
      )}
      {d.kind === "lease" && d.status === "active" && (tenant || host) && <NoticeForm host={host} busy={busy} onSend={(date) => act("re_give_notice", { p_end: date }, "Préavis envoyé")} />}

      {/* Reports */}
      {d.kind !== "sale" && (
        <div className="space-y-2">
          <p className="font-semibold"><T>{"États des lieux"}</T></p>
          {[["move_in", moveIn, ["paid", "active"]], ["move_out", moveOut, ["active", "ending"]]].map(([phase, ins, allowed]) => (
            <InspectionBlock key={phase as string} phase={phase as Inspection["phase"]} ins={ins as Inspection | undefined}
              canEdit={host && (allowed as string[]).includes(d.status) && !(ins as Inspection | undefined)?.tenant_at}
              canSign={tenant && !!ins && (ins as Inspection).tenant_ok === null} busy={busy} dealId={d.id} onDone={() => { load(); onChanged?.(); }} />
          ))}
        </div>
      )}

      {/* Deposit at the end */}
      {host && d.deposit_held > 0 && (d.status === "ending" || (d.kind === "stay" && d.status === "active")) && d.deposit_withheld == null && (
        <DepositForm dealId={d.id} max={d.deposit_held} busy={busy} onSend={(w, r, path, amount) => act("re_propose_deposit_return", { p_withheld: w, p_reason: r, p_invoice_path: path, p_invoice_amount: amount }, "Proposition envoyée au locataire")} />
      )}
      {d.deposit_withheld != null && d.status === "ending" && (
        <div className="space-y-2 rounded-xl border p-3">
          <p className="font-semibold"><T>{"Caution :"}</T>{" "}{fcfa(d.deposit_held - d.deposit_withheld)} {" "}<T>{"rendus"}</T>{d.deposit_withheld > 0 ? `, ${fcfa(d.deposit_withheld)} retenus` : ""}</p>
          {d.withheld_reason && <p className="text-xs text-muted-foreground"><T>{"Dégâts réparés :"}</T>{" "}{d.withheld_reason}</p>}
          {d.deposit_invoice_path && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><T>{"Facture des réparations :"}</T>{" "}{fcfa(d.deposit_invoice_amount ?? 0)}<InvoiceLink path={d.deposit_invoice_path} /></div>}
          {tenant ? <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => act("re_answer_deposit_return", { p_accept: true }, "Caution rendue dans votre portefeuille")}><T>{"J'accepte"}</T></Button>
            <DisputeButton label="Je conteste" busy={busy} onSend={(r) => act("re_answer_deposit_return", { p_accept: false, p_reason: r }, "Contestation envoyée à MIYASHI")} />
          </div> : <p className="text-xs text-muted-foreground"><T>{"En attente de la réponse du locataire."}</T></p>}
        </div>
      )}
      {["active", "ending"].includes(d.status) && (d.escrow_held + d.deposit_held > 0) && d.deposit_withheld == null &&
        <DisputeButton busy={busy} onSend={(r) => act("re_open_dispute", { p_reason: r }, "Litige ouvert : MIYASHI garde l'argent bloqué")} />}
      {d.status === "disputed" && <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-900/30 dark:text-amber-100"><ShieldAlert className="h-4 w-4 shrink-0" /><T>{"Litige en cours :"}</T>{" "}{d.dispute_reason}<T>{". L'équipe MIYASHI tranche et répartit le montant bloqué."}</T></p>}
      {d.resolution && d.status !== "disputed" && <p className="text-xs text-muted-foreground"><T>{"Décision / motif :"}</T>{" "}{d.resolution}</p>}

      {d.rents.length > 0 && (
        <div>
          <p className="mb-1 font-semibold"><Receipt className="mr-1 inline h-4 w-4" /><T>{"Quittances ("}</T>{d.rents.length})</p>
          <ul className="divide-y rounded-xl border">
            {d.rents.map((r) => <li key={r.period} className="flex justify-between px-3 py-2"><span><T>{"Loyer"}</T>{" "}{new Date(r.period).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</span><span>{fcfa(r.amount)} {" "}<T>{"· payé le"}</T>{" "}{day(r.paid_at)}</span></li>)}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground"><T>{"Questions : écrivez dans la messagerie MIYASHI. Tout paiement se fait dans l'app."}</T></p>
    </div>
  );
}

function DisputeButton({ busy, onSend, label = "Signaler un problème" }: { busy: boolean; onSend: (r: string) => void; label?: string }) {
  const { t: trUi } = useT();
  const [open, setOpen] = useState(false), [r, setR] = useState("");
  if (!open) return <Button variant="outline" size="sm" disabled={busy} onClick={() => setOpen(true)}><ShieldAlert className="mr-1 h-4 w-4" /><T>{label}</T></Button>;
  return (
    <div className="w-full space-y-2">
      <Textarea value={r} onChange={(e) => setR(e.target.value)} placeholder={trUi("Décrivez le problème (10 caractères minimum)")} rows={2} />
      <div className="flex gap-2"><Button size="sm" variant="destructive" disabled={busy || r.trim().length < 10} onClick={() => onSend(r)}><T>{"Envoyer"}</T></Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}><T>{"Fermer"}</T></Button></div>
    </div>
  );
}

function NoticeForm({ host, busy, onSend }: { host: boolean; busy: boolean; onSend: (d: string) => void }) {
  const min = inDays(host ? 90 : 30);
  const [date, setDate] = useState(min), [open, setOpen] = useState(false);
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}><T>{"Donner un préavis"}</T></Button>;
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border p-3">
      <div><Label className="text-xs"><T>{"Date de fin ("}</T>{host ? "90" : "30"} {" "}<T>{"jours minimum)"}</T></Label><Input type="date" min={min} value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <Button size="sm" disabled={busy} onClick={() => onSend(date)}><T>{"Envoyer le préavis"}</T></Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}><T>{"Fermer"}</T></Button>
    </div>
  );
}

function DepositForm({ dealId, max, busy, onSend }: { dealId: string; max: number; busy: boolean; onSend: (w: number, r: string, path: string | null, amount: number | null) => void }) {
  const { t: trUi } = useT();
  const [w, setW] = useState(0), [r, setR] = useState("");
  const [inv, setInv] = useState<string | null>(null), [amount, setAmount] = useState(0);
  const ready = w === 0 || (r.trim().length >= 10 && !!inv && amount >= w);
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <p className="font-semibold"><T>{"Restitution de la caution ("}</T>{fcfa(max)})</p>
      <p className="text-xs text-muted-foreground"><T>{"La caution ne peut être retenue que pour des dégâts réparés : état des lieux de sortie et facture des réparations obligatoires, retenue au plus égale à la facture. Le locataire accepte ou conteste ; en cas de désaccord, MIYASHI tranche."}</T></p>
      <div className="flex flex-wrap items-end gap-2">
        <div><Label className="text-xs"><T>{"Retenue (FCFA)"}</T></Label><Input type="number" min={0} max={max} value={w} onChange={(e) => setW(Math.max(0, Math.min(max, Number(e.target.value) || 0)))} className="w-36" /></div>
        {w > 0 && <Input value={r} onChange={(e) => setR(e.target.value)} placeholder={trUi("Dégâts réparés : peinture du salon, porte cassée…")} className="min-w-48 flex-1" />}
      </div>
      {w > 0 && <div className="flex flex-wrap items-end gap-2">
        <InvoicePicker folder={`re-${dealId}`} value={inv} onChange={setInv} />
        <div><Label className="text-xs"><T>{"Montant de la facture (FCFA)"}</T></Label><Input type="number" min={0} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} className="w-40" /></div>
        {inv && amount > 0 && amount < w && <p className="text-xs text-destructive"><T>{"La retenue dépasse la facture."}</T></p>}
      </div>}
      <div className="flex flex-wrap items-end gap-2">
        <Button size="sm" disabled={busy || !ready} onClick={() => onSend(w, r, w > 0 ? inv : null, w > 0 ? amount : null)}><T>{"Proposer :"}</T>{" "}{fcfa(max - w)} {" "}<T>{"rendus"}</T></Button>
      </div>
    </div>
  );
}

function InspectionBlock({ phase, ins, canEdit, canSign, busy, dealId, onDone }: { phase: Inspection["phase"]; ins?: Inspection; canEdit: boolean; canSign: boolean; busy: boolean; dealId: string; onDone: () => void }) {
  const { t: trUi } = useT();
  const { user } = useAuth();
  const [edit, setEdit] = useState(false);
  const [rooms, setRooms] = useState<{ name: string; state: string }[]>(ins?.rooms?.length ? ins.rooms : [{ name: "Salon", state: "" }, { name: "Chambre 1", state: "" }, { name: "Cuisine", state: "" }, { name: "Salle d'eau", state: "" }]);
  const [water, setWater] = useState(ins?.meters?.eau ?? ""), [power, setPower] = useState(ins?.meters?.electricite ?? "");
  const [keys, setKeys] = useState(ins?.keys_count ?? 1), [photos, setPhotos] = useState<string[]>(ins?.photos ?? []), [remarks, setRemarks] = useState(ins?.remarks ?? "");
  const [note, setNote] = useState(""), [saving, setSaving] = useState(false);
  const title = phase === "move_in" ? "Entrée" : "Sortie";

  const upload = async (files: FileList | null) => {
    if (!files || !user) return;
    setSaving(true);
    try { const urls = await Promise.all(Array.from(files).slice(0, 30 - photos.length).map((f) => uploadFile("product-media", user.id, f))); setPhotos((p) => [...p, ...urls]); }
    catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  const save = async () => {
    setSaving(true);
    try {
      await rrpc("re_save_inspection", { p_deal: dealId, p_phase: phase, p: { rooms: rooms.filter((r) => r.name.trim()), meters: { eau: water, electricite: power }, keys_count: keys, photos, remarks } });
      toast.success("État des lieux enregistré, le locataire doit le signer"); setEdit(false); onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  const sign = async (ok: boolean) => {
    setSaving(true);
    try { await rrpc("re_sign_inspection", { p_deal: dealId, p_phase: phase, p_ok: ok, p_note: note }); toast.success(ok ? "État des lieux signé" : "Contestation envoyée"); onDone(); }
    catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <div className="rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium"><T>{title}</T> {ins ? (ins.tenant_ok ? <span className="text-emerald-600"><CheckCircle2 className="inline h-4 w-4" /> {" "}<T>{"signé"}</T></span> : ins.tenant_ok === false ? <span className="text-red-600"><T>{"contesté"}</T></span> : <span className="text-amber-600"><T>{"à signer par le locataire"}</T></span>) : <span className="text-muted-foreground"><T>{"non fait"}</T></span>}</p>
        {canEdit && !edit && <Button size="sm" variant="outline" onClick={() => setEdit(true)}>{ins ? trUi("Modifier") : trUi("Faire l'état des lieux")}</Button>}
      </div>
      {ins && !edit && (
        <div className="mt-2 space-y-1 text-xs">
          <ul className="grid gap-1 sm:grid-cols-2">{ins.rooms.map((r, i) => <li key={i}><b>{r.name}</b> : {r.state || "—"}</li>)}</ul>
          <p><T>{"Compteurs : eau"}</T>{" "}{ins.meters?.eau || "—"} {" "}<T>{"· électricité"}</T>{" "}{ins.meters?.electricite || "—"} · {ins.keys_count ?? 0} {" "}<T>{"clé(s)"}</T></p>
          {ins.remarks && <p><T>{"Remarques :"}</T>{" "}{ins.remarks}</p>}
          {ins.photos.length > 0 && <div className="flex flex-wrap gap-1">{ins.photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" loading="lazy" className="h-14 w-14 rounded object-cover" /></a>)}</div>}
          {ins.tenant_note && <p className="text-red-600"><T>{"Locataire :"}</T>{" "}{ins.tenant_note}</p>}
        </div>
      )}
      {edit && (
        <div className="mt-2 space-y-2">
          {rooms.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Input value={r.name} onChange={(e) => setRooms(rooms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="w-32" aria-label={trUi("Pièce")} />
              <Input value={r.state} onChange={(e) => setRooms(rooms.map((x, j) => (j === i ? { ...x, state: e.target.value } : x)))} placeholder={trUi("État : murs, sol, prises, fenêtres…")} aria-label={trUi("État")} />
              <Button size="icon" variant="ghost" aria-label={trUi("Retirer")} onClick={() => setRooms(rooms.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {rooms.length < 30 && <Button size="sm" variant="ghost" onClick={() => setRooms([...rooms, { name: "", state: "" }])}><Plus className="mr-1 h-4 w-4" /><T>{"Pièce"}</T></Button>}
          <div className="grid gap-2 sm:grid-cols-3">
            <div><Label className="text-xs"><T>{"Compteur d'eau"}</T></Label><Input value={water} onChange={(e) => setWater(e.target.value)} /></div>
            <div><Label className="text-xs"><T>{"Compteur électrique"}</T></Label><Input value={power} onChange={(e) => setPower(e.target.value)} /></div>
            <div><Label className="text-xs"><T>{"Nombre de clés"}</T></Label><Input type="number" min={0} max={50} value={keys} onChange={(e) => setKeys(Number(e.target.value) || 0)} /></div>
          </div>
          <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={trUi("Remarques générales")} rows={2} />
          <div className="flex flex-wrap items-center gap-2">
            {photos.map((p) => <button key={p} type="button" onClick={() => setPhotos(photos.filter((x) => x !== p))} title={trUi("Retirer")}><img src={p} alt="" className="h-14 w-14 rounded object-cover" /></button>)}
            <label className="flex h-14 w-14 cursor-pointer items-center justify-center rounded border border-dashed"><Upload className="h-4 w-4" /><input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => upload(e.target.files)} /></label>
          </div>
          <div className="flex gap-2"><Button size="sm" disabled={saving} onClick={save}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}<T>{"Enregistrer"}</T></Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}><T>{"Annuler"}</T></Button></div>
        </div>
      )}
      {canSign && (
        <div className="mt-2 space-y-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={trUi("Si quelque chose ne correspond pas, expliquez-le ici")} rows={2} />
          <div className="flex gap-2">
            <Button size="sm" disabled={saving || busy} onClick={() => sign(true)}><T>{"Je signe, c'est conforme"}</T></Button>
            <Button size="sm" variant="outline" disabled={saving || busy || note.trim().length < 5} onClick={() => sign(false)}><T>{"Je conteste"}</T></Button>
          </div>
        </div>
      )}
    </div>
  );
}
