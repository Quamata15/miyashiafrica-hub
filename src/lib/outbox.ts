// Lot 16 · mode hors ligne des livreurs : les preuves de livraison (photo, signature, code) et la dernière
// position GPS sont gardées dans le téléphone (IndexedDB) et envoyées dès que le réseau revient.
// Règle anti-fraude : une remise n'est enregistrée hors ligne que si le paiement dans l'app était déjà
// confirmé la dernière fois que le téléphone était en ligne. Sinon, il faut attendre le réseau.
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type FileItem = { bucket: string; path: string; blob: Blob; type: string };
export type OutboxItem = { id: string; key?: string; created_at: number; fn: string; args: Record<string, unknown>; files?: FileItem[]; label: string; tries: number };

const DB = "miyashi-outbox", STORE = "items";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export const outboxList = () => tx<OutboxItem[]>("readonly", (s) => s.getAll() as IDBRequest<OutboxItem[]>);
const put = (i: OutboxItem) => tx("readwrite", (s) => s.put(i));
const del = (id: string) => tx("readwrite", (s) => s.delete(id));

/** Adds an action to send later. With `key`, a newer action replaces the older one (e.g. the latest GPS position). */
export async function enqueue(item: Omit<OutboxItem, "id" | "created_at" | "tries">) {
  const id = item.key ?? crypto.randomUUID();
  await put({ ...item, id, created_at: Date.now(), tries: 0 });
  window.dispatchEvent(new Event("miyashi-outbox"));
}

let flushing = false;
export async function flushOutbox() {
  if (flushing || !navigator.onLine || typeof indexedDB === "undefined") return;
  flushing = true;
  try {
    const items = (await outboxList()).sort((a, b) => a.created_at - b.created_at);
    for (const it of items) {
      try {
        for (const f of it.files ?? []) {
          const { error } = await supabase.storage.from(f.bucket).upload(f.path, f.blob, { contentType: f.type });
          // Already uploaded by an earlier try that was cut off: keep going.
          if (error && !/exists|duplicate/i.test(error.message)) throw error;
        }
        const { data, error } = await supabase.rpc(it.fn as never, it.args as never);
        if (error) throw error;
        const r = data as { success?: boolean; error?: string } | null;
        await del(it.id);
        if (r && r.success === false) toast.error(`${it.label} : ${r.error ?? "refusé"}`, { duration: 15000 });
        else if (!it.key) toast.success(`${it.label} : envoyé`);
      } catch (e) {
        const msg = (e as Error).message ?? "";
        // Network trouble: keep it for later. A refusal from the server: drop it after 3 tries and say why.
        if (/fetch|network|timeout/i.test(msg)) break;
        if (it.tries >= 2) { await del(it.id); toast.error(`${it.label} : ${msg}`, { duration: 15000 }); }
        else await put({ ...it, tries: it.tries + 1 });
      }
    }
  } finally {
    flushing = false;
    window.dispatchEvent(new Event("miyashi-outbox"));
  }
}

let started = false;
/** Starts sending queued actions now and every time the network comes back. */
export function startOutbox() {
  if (started || typeof window === "undefined" || typeof indexedDB === "undefined") return;
  started = true;
  window.addEventListener("online", () => { flushOutbox(); });
  setInterval(() => { flushOutbox(); }, 60000);
  flushOutbox();
}
