// Branded document (invoice, quote, receipt, ticket): the professional's logo, colours and
// template, their footer and signature, and a small "Édité avec MIYASHI" mark.
import type { ReactNode } from "react";
import type { Brand } from "@/lib/brand";

const FONT: Record<string, string> = { sans: "ui-sans-serif, system-ui, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, 'Courier New', monospace" };

export default function DocumentFrame({ brand, name, issuerLines = [], title, meta, stamp, children, narrow }: {
  brand: Brand; name: string; issuerLines?: (string | null | undefined)[]; title: string; meta?: ReactNode; stamp?: ReactNode; children: ReactNode; narrow?: boolean;
}) {
  const t = brand.template;
  const lines = [brand.tagline, brand.address, ...issuerLines, brand.legal_ids].filter(Boolean) as string[];
  const logo = brand.logo_url ? <img loading="lazy" decoding="async" src={brand.logo_url} alt="" className={`${t === "compact" ? "h-10" : "h-14"} w-auto max-w-[140px] object-contain`} /> : null;
  return (
    <article className={`relative mx-auto overflow-hidden rounded-xl bg-white text-sm text-neutral-900 shadow-sm print:shadow-none ${narrow || t === "compact" ? "max-w-sm" : "max-w-3xl"}`}
      style={{ fontFamily: FONT[brand.font] ?? FONT.sans }}>
      {stamp}
      {/* faint MIYASHI watermark */}
      <span aria-hidden className="pointer-events-none absolute inset-0 flex select-none items-center justify-center text-[110px] font-black tracking-widest opacity-[0.025] -rotate-[25deg]">MIYASHI</span>

      {t === "moderne" && (
        <header className="flex flex-col gap-4 p-6 text-white sm:flex-row sm:items-start sm:justify-between sm:p-8" style={{ background: brand.primary_color }}>
          <div className="flex items-start gap-3">
            {logo && <span className="rounded-lg bg-white p-1.5">{logo}</span>}
            <div><p className="text-xl font-bold">{name}</p>{lines.map((l) => <p key={l} className="text-xs opacity-90">{l}</p>)}</div>
          </div>
          <div className="sm:text-right"><p className="text-2xl font-extrabold tracking-tight">{title}</p>{meta}</div>
        </header>
      )}
      {t === "classique" && (
        <header className="border-b-4 p-6 text-center sm:p-8" style={{ borderColor: brand.primary_color }}>
          {logo && <div className="mb-2 flex justify-center">{logo}</div>}
          <p className="text-2xl font-bold" style={{ color: brand.accent_color }}>{name}</p>
          {lines.map((l) => <p key={l} className="text-xs text-neutral-600">{l}</p>)}
          <p className="mt-4 text-xl font-extrabold tracking-[0.2em]">{title}</p>{meta}
        </header>
      )}
      {t === "elegant" && (
        <header className="mx-6 mt-8 flex flex-col gap-4 border-y py-5 sm:mx-10 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: brand.primary_color }}>
          <div className="flex items-center gap-3">{logo}<div><p className="text-lg font-semibold tracking-wide" style={{ color: brand.accent_color }}>{name}</p>{lines.map((l) => <p key={l} className="text-xs text-neutral-500">{l}</p>)}</div></div>
          <div className="sm:text-right"><p className="text-lg uppercase tracking-[0.3em]" style={{ color: brand.primary_color }}>{title}</p>{meta}</div>
        </header>
      )}
      {t === "compact" && (
        <header className="border-b border-dashed p-5 text-center">
          {logo && <div className="mb-1 flex justify-center">{logo}</div>}
          <p className="font-bold">{name}</p>{lines.map((l) => <p key={l} className="text-xs text-neutral-600">{l}</p>)}
          <p className="mt-2 font-semibold" style={{ color: brand.accent_color }}>{title}</p>{meta}
        </header>
      )}

      <div className={t === "compact" ? "p-5" : "p-6 sm:p-10"}>{children}</div>

      <footer className={`border-t text-xs text-neutral-500 ${t === "compact" ? "p-4 text-center" : "px-6 pb-6 pt-4 sm:px-10"}`} style={{ borderColor: `${brand.primary_color}66` }}>
        <div className={`flex gap-4 ${t === "compact" ? "flex-col items-center" : "items-end justify-between"}`}>
          {brand.doc_footer && <p className="whitespace-pre-line">{brand.doc_footer}</p>}
          {brand.signature_url && <img loading="lazy" decoding="async" src={brand.signature_url} alt="Signature" className="h-12 w-auto object-contain" />}
        </div>
        <p className="mt-3 flex items-center justify-center gap-1 text-[10px] text-neutral-400">
          <span className="font-black tracking-wider" style={{ color: "#F5B301" }}>MIYASHI</span> · Document édité avec MIYASHI · miyashi.africa
        </p>
      </footer>
    </article>
  );
}
