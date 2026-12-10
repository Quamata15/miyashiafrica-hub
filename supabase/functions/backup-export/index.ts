// Daily logical backup (#49): exports the business tables as gzipped JSON to the private
// "backups" bucket, then re-downloads the file and checks the row counts (a tested backup).
// Exports are encrypted with AES-256-GCM (key kept in Supabase Vault, "backup_encryption_key").
// Keeps the last 8 exports. Supabase's own daily backups still apply on paid plans.
// Body {"mode":"restore_drill"} (weekly cron): real restore exercise — the latest export is downloaded,
// decrypted, decompressed and every table is reloaded into a temporary copy of the real table
// (same columns, defaults and constraints) by _restore_drill_table, then compared with live rows.
import { adminClient, json, isInternal, serve } from "../_shared/http.ts";

const TABLES = ["profiles", "user_roles", "categories", "products", "product_variants", "product_price_tiers", "services", "shops", "shop_members",
  "orders", "order_codes", "payments", "escrow_transactions", "wallets", "wallet_transactions", "fedapay_transactions", "pending_checkouts",
  "delivery_requests", "driver_profiles", "disputes", "dispute_events", "reviews", "messages", "conversations", "notifications",
  "addresses", "price_offers", "savings_goals", "group_buys", "group_buy_participants", "bookings", "provider_availability", "quotes",
  "portfolio_items", "invoices", "kyc_documents", "promo_codes", "boosts", "delivery_zones", "pickup_points", "feature_flags",
  "site_banners", "site_content", "legal_documents", "faq_items", "favorites", "reports", "support_tickets", "freelance_profiles", "jobs", "applications"];

const MAGIC = new TextEncoder().encode("MYB1");
async function aesKey(db: ReturnType<typeof adminClient>): Promise<CryptoKey | null> {
  const { data } = await db.rpc("_backup_key");
  if (!data) return null;
  const raw = Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(key: CryptoKey, plain: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const out = new Uint8Array(MAGIC.length + iv.length + ct.length);
  out.set(MAGIC, 0); out.set(iv, MAGIC.length); out.set(ct, MAGIC.length + iv.length);
  return out;
}
async function open(key: CryptoKey, sealed: Uint8Array): Promise<Uint8Array> {
  const iv = sealed.slice(MAGIC.length, MAGIC.length + 12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, sealed.slice(MAGIC.length + 12)));
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

type TableResult = { table: string; ok: boolean; expected?: number; restored?: number; still_live?: number | null; unchanged?: number | null; error?: string; dropped_columns?: string[] };

async function restoreDrill(db: ReturnType<typeof adminClient>) {
  const started = Date.now();
  const { data: last } = await db.from("backup_runs").select("id, path").not("finished_at", "is", null).is("error", null).eq("verified", true)
    .not("path", "is", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!last?.path) {
    await db.rpc("record_restore_drill", { p_backup: null, p_ok: false, p_detail: { error: "Aucune sauvegarde vérifiée" } });
    return json({ ok: false, error: "no backup" }, 200);
  }
  try {
    const dl = await db.storage.from("backups").download(last.path);
    if (dl.error) throw dl.error;
    let bytes = new Uint8Array(await dl.data.arrayBuffer());
    const encrypted = last.path.endsWith(".enc");
    if (encrypted) {
      const key = await aesKey(db);
      if (!key) throw new Error("clé de chiffrement introuvable");
      bytes = await open(key, bytes);
    }
    const back = JSON.parse(await gunzip(bytes)) as { created_at: string; tables: Record<string, unknown[]> };
    const tables: TableResult[] = [];
    for (const [table, rows] of Object.entries(back.tables)) {
      const agg: TableResult = { table, ok: true, expected: rows.length, restored: 0, still_live: 0, unchanged: 0 };
      for (let i = 0; i < rows.length; i += 500) {
        const { data, error } = await db.rpc("_restore_drill_table", { p_table: table, p_rows: rows.slice(i, i + 500) });
        const r = (data ?? {}) as TableResult;
        if (error || !r.ok) { agg.ok = false; agg.error = error?.message ?? r.error ?? "échec"; break; }
        agg.restored! += r.restored ?? 0;
        if (r.still_live != null) agg.still_live! += r.still_live;
        if (r.unchanged != null) agg.unchanged! += r.unchanged;
        if (r.dropped_columns?.length) agg.dropped_columns = r.dropped_columns;
      }
      tables.push(agg);
    }
    const ok = tables.every((t) => t.ok);
    const detail = {
      path: last.path, encrypted, backup_created_at: back.created_at, duration_ms: Date.now() - started,
      rows: tables.reduce((s, t) => s + (t.restored ?? 0), 0), failed: tables.filter((t) => !t.ok).map((t) => `${t.table}: ${t.error}`), tables,
    };
    await db.rpc("record_restore_drill", { p_backup: last.id, p_ok: ok, p_detail: detail });
    return json({ ok, path: last.path, rows: detail.rows, tables: tables.length, failed: detail.failed, duration_ms: detail.duration_ms });
  } catch (e) {
    const msg = String(e instanceof Error ? e.message : e).slice(0, 300);
    console.error("restore-drill", msg);
    await db.rpc("record_restore_drill", { p_backup: last.id, p_ok: false, p_detail: { path: last.path, error: msg } });
    return json({ ok: false, error: "restore drill failed" }, 500);
  }
}

serve(async (req) => {
  if (!(await isInternal(req))) return json({ error: "Unauthorized" }, 401);
  const db = adminClient();
  const body = await req.json().catch(() => ({})) as { mode?: string };
  if (body?.mode === "restore_drill") return await restoreDrill(db);
  const { data: run } = await db.from("backup_runs").insert({}).select("id").single();
  try {
    const dump: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    for (const t of TABLES) {
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from(t).select("*").range(from, from + 999);
        if (error) { if (error.code === "42P01") break; throw new Error(`${t}: ${error.message}`); }
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      dump[t] = rows; counts[t] = rows.length;
    }
    const raw = new TextEncoder().encode(JSON.stringify({ created_at: new Date().toISOString(), tables: dump }));
    const gz = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const key = await aesKey(db);
    const body = key ? await seal(key, gz) : gz;
    const path = `miyashi-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json.gz${key ? ".enc" : ""}`;
    const up = await db.storage.from("backups").upload(path, body, { contentType: "application/octet-stream" });
    if (up.error) throw up.error;

    // Verify: download, decompress, compare counts.
    const dl = await db.storage.from("backups").download(path);
    if (dl.error) throw dl.error;
    let bytes = new Uint8Array(await dl.data.arrayBuffer());
    if (key) bytes = await open(key, bytes);
    const back = JSON.parse(await gunzip(bytes));
    const verified = TABLES.every((t) => (back.tables[t]?.length ?? 0) === counts[t]);

    await db.from("backup_runs").update({ finished_at: new Date().toISOString(), path, size_bytes: body.byteLength, row_counts: { ...counts, _encrypted: !!key }, verified }).eq("id", run!.id);

    const { data: files } = await db.storage.from("backups").list("", { limit: 100, sortBy: { column: "name", order: "desc" } });
    const old = (files ?? []).filter((f) => f.name.startsWith("miyashi-")).slice(8).map((f) => f.name);
    if (old.length) await db.storage.from("backups").remove(old);
    return json({ path, size_bytes: body.byteLength, verified, encrypted: !!key });
  } catch (e) {
    console.error("backup-export", e instanceof Error ? e.message : "error");
    await db.from("backup_runs").update({ finished_at: new Date().toISOString(), error: String(e instanceof Error ? e.message : e).slice(0, 500) }).eq("id", run!.id);
    return json({ error: "backup failed" }, 500);
  }
});
