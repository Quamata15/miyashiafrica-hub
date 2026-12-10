// Getting-started checklist for the transport and company spaces, ticked from real data (get_space_progress).
import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useRpc } from "./kit";
import { T } from "@/lib/i18n";

type Step = { key: string; title: string; why: string; href?: string; label?: string };

const CHECKLISTS: Record<"transport" | "entreprise", Step[]> = {
  transport: [
    { key: "vehicle", title: "Ajoutez votre véhicule", why: "Moto, taxi ou véhicule de location : c'est la première étape." },
    { key: "vehicle_photo", title: "Ajoutez une photo (plaque visible)", why: "Les clients reconnaissent votre véhicule à l'arrivée." },
    { key: "vehicle_approved", title: "Attendez la validation MIYASHI", why: "Chaque véhicule est vérifié avant d'être proposé aux clients." },
    { key: "documents", title: "Envoyez vos papiers (permis, assurance…)", why: "Badge « Papiers vérifiés » et rappel avant chaque expiration." },
    { key: "wallet", title: "Activez votre portefeuille", why: "Vos gains y sont versés à la fin de chaque course ou location.", href: "/wallet", label: "Portefeuille" },
    { key: "online", title: "Passez en ligne", why: "Les clients proches vous voient et vous envoient des demandes." },
    { key: "first_trip", title: "Faites votre première course", why: "Les bonnes notes vous font remonter dans les résultats." },
  ],
  entreprise: [
    { key: "company", title: "Créez le compte de votre entreprise", why: "Nom, numéro fiscal et ville : MIYASHI vérifie puis fixe votre plafond." },
    { key: "company_approved", title: "Attendez la validation", why: "Une fois validée, vos équipes réservent sans avancer d'argent." },
    { key: "team", title: "Invitez vos collaborateurs", why: "Envoyez-leur le lien d'invitation : il est valable 7 jours." },
    { key: "caps", title: "Fixez un plafond par personne", why: "Chaque collaborateur dépense au maximum le montant choisi chaque mois." },
    { key: "first_trip", title: "Première course facturée à l'entreprise", why: "Une seule facture par mois, payable depuis le portefeuille." },
  ],
};

const KEY = (s: string) => `miyashi_checklist_hidden_${s}`;

export default function Checklist({ space, title = "Bien démarrer" }: { space: "transport" | "entreprise"; title?: string }) {
  const { data } = useRpc<Record<string, boolean>>("get_space_progress", { p_space: space });
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem(KEY(space)) || 0) > Date.now(); } catch { return false; } });
  if (!data || hidden) return null;
  const steps = CHECKLISTS[space];
  const done = steps.filter((s) => data[s.key]).length;
  if (done === steps.length) return null;
  const hide = () => { try { localStorage.setItem(KEY(space), String(Date.now() + 7 * 864e5)); } catch { /* private mode */ } setHidden(true); };
  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/[0.08] to-transparent p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold"><T>{title}</T> · {done}/{steps.length}</p>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={hide} aria-label="Masquer pour l'instant" title="Plus tard"><X className="h-4 w-4" /></Button>
      </div>
      <Progress value={Math.round((done / steps.length) * 100)} className="h-2" aria-label={`Progression ${done} sur ${steps.length}`} />
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {steps.map((s) => {
          const ok = !!data[s.key];
          return (
            <li key={s.key} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${ok ? "border-emerald-500/20 bg-emerald-500/[0.04]" : "border-border"}`}>
              {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-label="Fait" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="À faire" />}
              <span className="min-w-0 flex-1"><span className={`block font-medium ${ok ? "text-muted-foreground line-through" : ""}`}><T>{s.title}</T></span><span className="text-xs text-muted-foreground"><T>{s.why}</T></span></span>
              {!ok && s.href && <Button size="sm" variant="outline" asChild><Link to={s.href}><T>{s.label ?? ""}</T></Link></Button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
