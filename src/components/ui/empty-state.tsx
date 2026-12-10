// Useful empty state (#34): says why the list is empty and offers the next step.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type Action = { label: string; to?: string; onClick?: () => void };
export function EmptyState({ icon: Icon, title, text, action, secondary, children }: { icon: LucideIcon; title: string; text?: string; action?: Action; secondary?: Action; children?: ReactNode }) {
  const btn = (a: Action, variant: "default" | "outline") => a.to
    ? <Button asChild variant={variant}><Link to={a.to}>{a.label}</Link></Button>
    : <Button variant={variant} onClick={a.onClick}>{a.label}</Button>;
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-foreground/15 px-6 py-10 text-center">
      <span className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-7 w-7" /></span>
      <p className="font-display text-lg font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {children}
      {(action || secondary) && <div className="mt-4 flex flex-wrap justify-center gap-2">{action && btn(action, "default")}{secondary && btn(secondary, "outline")}</div>}
    </div>
  );
}
