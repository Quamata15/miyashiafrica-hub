// Lot 16 · registre public des traitements de données personnelles.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import PageShell from "@/components/layout/PageShell";
import { Card, CardContent } from "@/components/ui/card";
import { T } from "@/lib/i18n";

type Row = { id: string; activity: string; purpose: string; legal_basis: string; data_categories: string; data_subjects: string; recipients: string; retention: string; transfers: string; security: string; updated_at: string };

export default function ProcessingRegister() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { supabase.from("processing_register").select("*").order("sort").then(({ data }) => setRows((data as Row[]) ?? [])); }, []);
  const F = ({ k, v }: { k: string; v: string }) => <p><span className="font-medium"><T>{k}</T> : </span>{v}</p>;
  return (
    <PageShell title="Registre des traitements" description="Ce que MIYASHI fait de vos données, pourquoi, combien de temps et avec qui.">
      <p className="mb-4 text-sm text-muted-foreground">
        <T>Ce registre liste chaque usage de vos données personnelles. Vous pouvez à tout moment consulter, corriger, exporter ou supprimer vos données depuis</T>{" "}
        <Link to="/confidentialite" className="text-primary underline"><T>la politique de confidentialité</T></Link>.
      </p>
      <div className="space-y-3">
        {rows === null && <p className="text-sm text-muted-foreground">…</p>}
        {rows?.map((r) => (
          <Card key={r.id}><CardContent className="space-y-1 p-4 text-sm">
            <h2 className="text-base font-semibold">{r.activity}</h2>
            <F k="Pourquoi" v={r.purpose} />
            <F k="Base légale" v={r.legal_basis} />
            <F k="Données" v={r.data_categories} />
            <F k="Personnes concernées" v={r.data_subjects} />
            <F k="Qui y a accès" v={r.recipients} />
            <F k="Durée de conservation" v={r.retention} />
            <F k="Hébergement" v={r.transfers} />
            <F k="Sécurité" v={r.security} />
          </CardContent></Card>
        ))}
      </div>
    </PageShell>
  );
}
