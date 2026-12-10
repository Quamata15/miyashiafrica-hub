// CSV download and printable pages (Save as PDF from the browser print dialog). No external service.

/** Escapes text for HTML. */
export const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]);

/** One CSV cell: quoted, and protected against spreadsheet formulas (=, +, -, @ at the start). */
export function csvCell(v: unknown): string {
  let s = String(v ?? "");
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
}

/** Downloads a CSV that opens correctly in Excel (UTF-8 with BOM, ";" separator). */
export function downloadCsv(name: string, headers: string[], rows: unknown[][]) {
  const blob = new Blob(["﻿" + toCsv(headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `${name.replace(/[^\w.-]+/g, "_")}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a clean printable page; the user chooses "Save as PDF". `body` must already be escaped HTML. */
export function printHtml(title: string, body: string) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body{font:13px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;margin:32px}
  h1{font-size:20px;margin:0 0 4px} .muted{color:#666} table{width:100%;border-collapse:collapse;margin-top:16px}
  th,td{border-bottom:1px solid #ddd;padding:6px 4px;text-align:left;vertical-align:top} th{background:#f5f5f5}
  td.n,th.n{text-align:right;white-space:nowrap} .tot{display:flex;gap:24px;flex-wrap:wrap;margin-top:12px}
  .tot div{border:1px solid #ddd;border-radius:6px;padding:8px 12px} .brand{color:#b45309;font-weight:700}
  @media print{body{margin:12mm} button{display:none}}
</style></head><body>${body}
<p class="muted" style="margin-top:24px">Document généré par MIYASHI le ${esc(new Date().toLocaleString("fr-FR"))}.</p>
<button id="miyashi-print" style="margin-top:12px;padding:8px 14px">Imprimer / Enregistrer en PDF</button>
</body></html>`);
  w.document.close();
  w.document.getElementById("miyashi-print")?.addEventListener("click", () => w.print());
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}
