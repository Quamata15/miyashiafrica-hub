// Performance budget (#45): fails CI when the first-load JavaScript/CSS or any single chunk grows past its limit.
// Sizes are gzip, the way phones on 3G receive them. Raise a limit only on purpose, in the same pull request.
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const BUDGET_KB = { initialJs: 380, initialCss: 40, largestChunk: 110, totalJs: 1500 };
const dist = process.argv[2] ?? "dist";
const gz = (f) => gzipSync(readFileSync(join(dist, f))).length / 1024;

const html = readFileSync(join(dist, "index.html"), "utf8");
const initial = [...new Set(html.match(/assets\/[^"']+\.(?:js|css)/g) ?? [])];
const initialJs = initial.filter((f) => f.endsWith(".js")).reduce((s, f) => s + gz(f), 0);
const initialCss = initial.filter((f) => f.endsWith(".css")).reduce((s, f) => s + gz(f), 0);
const chunks = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js")).map((f) => ({ f, kb: gz(join("assets", f)) }));
const largest = chunks.reduce((a, b) => (b.kb > a.kb ? b : a), { f: "-", kb: 0 });
const totalJs = chunks.reduce((s, c) => s + c.kb, 0);

const rows = [
  ["JS au premier chargement", initialJs, BUDGET_KB.initialJs],
  ["CSS au premier chargement", initialCss, BUDGET_KB.initialCss],
  [`Plus gros morceau (${largest.f})`, largest.kb, BUDGET_KB.largestChunk],
  ["JS total", totalJs, BUDGET_KB.totalJs],
];
let failed = false;
for (const [name, kb, max] of rows) {
  const ok = kb <= max;
  failed ||= !ok;
  console.log(`${ok ? "OK  " : "TROP"} ${name}: ${kb.toFixed(1)} KB gzip (limite ${max} KB)`);
}
if (failed) { console.error("Budget de performance dépassé."); process.exit(1); }
