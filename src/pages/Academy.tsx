// Lot 16 · Académie (leçons courtes + quiz), badges et défis de la semaine, récompensés en points fidélité.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { errMsg } from "@/lib/ai";
import { LESSONS, type Lesson } from "@/lib/academy";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { GraduationCap, Trophy, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import BadgeRow from "@/components/gamification/BadgeRow";

type Challenge = { key: string; label: string; goal: number; points: number; progress: number; claimed: boolean };

function LessonCard({ l, passed, onPassed }: { l: Lesson; passed: boolean; onPassed: () => void }) {
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<number[]>(() => l.quiz.map(() => -1));
  const [wrong, setWrong] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    if (answers.includes(-1)) return toast.error("Répondez aux 3 questions.");
    setBusy(true);
    const { data, error } = await supabase.rpc("complete_lesson", { p_lesson: l.id, p_answers: answers });
    setBusy(false);
    if (error) return toast.error(errMsg(error));
    const r = data as { passed: boolean; points: number; wrong: number[] };
    setWrong(r.wrong ?? []);
    if (r.passed) {
      toast.success(r.points ? `Bravo ! +${r.points} points fidélité.` : "Bravo, leçon réussie !");
      onPassed();
    } else toast.error(`${r.wrong.length} réponse${r.wrong.length > 1 ? "s" : ""} à revoir.`);
  };
  return (
    <Card><CardContent className="space-y-2 p-4">
      <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div>
          <p className="font-semibold">{l.title}</p>
          <p className="text-xs text-muted-foreground">{l.minutes} min · {l.for}</p>
        </div>
        {passed ? <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Réussie</Badge> : <Badge variant="outline">+30 pts</Badge>}
      </button>
      {open && (
        <div className="space-y-3 pt-1">
          <ul className="list-disc space-y-1 pl-5 text-sm">{l.body.map((b) => <li key={b}>{b}</li>)}</ul>
          {l.quiz.map((q, i) => (
            <fieldset key={q.q} className={`rounded-lg border p-3 ${wrong.includes(i + 1) ? "border-destructive" : ""}`}>
              <legend className="px-1 text-sm font-medium">{i + 1}. {q.q}</legend>
              <div className="mt-1 space-y-1">
                {q.options.map((o, j) => (
                  <label key={o} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="radio" name={`${l.id}-${i}`} checked={answers[i] === j} onChange={() => { const a = [...answers]; a[i] = j; setAnswers(a); }} />{o}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Button onClick={check} disabled={busy}>{busy ? "…" : "Vérifier mes réponses"}</Button>
        </div>
      )}
    </CardContent></Card>
  );
}

export default function Academy() {
  const { user } = useAuth();
  const [done, setDone] = useState<string[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const load = useCallback(() => {
    if (!user) return;
    supabase.from("academy_progress").select("lesson").eq("user_id", user.id).eq("passed", true).then(({ data }) => setDone((data ?? []).map((d) => d.lesson)));
    supabase.rpc("my_challenges").then(({ data }) => setChallenges((data as Challenge[] | null) ?? []));
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const claim = async (c: Challenge) => {
    const { error } = await supabase.rpc("claim_challenge", { p_key: c.key });
    if (error) return toast.error(errMsg(error));
    toast.success(`+${c.points} points fidélité !`); load();
  };

  return (
    <PageShell title="Académie et défis" description="Des leçons de 2 minutes pour bien acheter, vendre et livrer, des badges et des défis récompensés.">
      {user ? (
        <div className="mb-5 grid gap-3 md:grid-cols-2">
          <Card><CardContent className="space-y-2 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><Trophy className="h-4 w-4 text-amber-500" />Défis de la semaine</h2>
            {!challenges.length && <p className="text-sm text-muted-foreground">Chargement…</p>}
            {challenges.map((c) => (
              <div key={c.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span>{c.label} <span className="text-muted-foreground">· {Math.min(c.progress, c.goal)}/{c.goal}</span></span>
                  {c.claimed ? <Badge variant="secondary">Reçu</Badge> : c.progress >= c.goal
                    ? <Button size="sm" onClick={() => claim(c)}>+{c.points} pts</Button>
                    : <span className="text-xs text-muted-foreground">+{c.points} pts</span>}
                </div>
                <Progress value={Math.min(100, (c.progress / c.goal) * 100)} aria-label={c.label} />
              </div>
            ))}
            <Link to="/wallet" className="text-xs text-primary underline">Voir mes points fidélité</Link>
          </CardContent></Card>
          <Card><CardContent className="space-y-2 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><GraduationCap className="h-4 w-4" />Mes badges</h2>
            <BadgeRow />
            <p className="text-xs text-muted-foreground">Leçons réussies : {done.length}/{LESSONS.length}. Les badges s'affichent sur votre profil public.</p>
          </CardContent></Card>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground"><Link to="/auth" className="text-primary underline">Connectez-vous</Link> pour gagner des points avec les leçons et les défis.</p>
      )}
      <div className="space-y-3">
        {LESSONS.map((l) => <LessonCard key={l.id} l={l} passed={done.includes(l.id)} onPassed={load} />)}
      </div>
    </PageShell>
  );
}
