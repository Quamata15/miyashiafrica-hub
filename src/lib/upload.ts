import { supabase } from "@/integrations/supabase/client";

// Accepted file types, each saved with a fixed extension (the name typed by the user is never trusted).
// The storage buckets enforce the same types and size limits on the server.
export const FILE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "application/pdf": "pdf", "text/plain": "txt",
  "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
const MAX_MB: Record<string, number> = { avatars: 5, "review-photos": 5, "delivery-proofs": 5, "chat-attachments": 20, "product-media": 50, portfolios: 50 };

// First bytes of the formats we can recognise: a renamed file (e.g. a script called photo.jpg) is refused.
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/gif": (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46,
  "image/webp": (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45,
  "application/pdf": (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46,
};

/** "audio/webm;codecs=opus" → "audio/webm" (voice notes carry codec details). */
export const baseType = (file: Blob) => (file.type || "").split(";")[0].trim().toLowerCase();

/** Checks type, size and content of a file before upload. Returns the extension to use, or throws a clear message. */
export async function checkFile(file: File, bucket: string): Promise<string> {
  const type = baseType(file);
  const ext = FILE_TYPES[type];
  if (!ext) throw new Error("Ce type de fichier n'est pas accepté (photos, PDF, documents, audio ou vidéo).");
  const max = MAX_MB[bucket] ?? 10;
  if (file.size > max * 1024 * 1024) throw new Error(`Fichier trop lourd : ${max} Mo maximum.`);
  const test = MAGIC[type];
  if (test) {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!test(head)) throw new Error("Le contenu du fichier ne correspond pas à son type.");
  }
  return ext;
}

/** Uploads a file to a bucket under the user's folder and returns its public URL (or the path for private buckets). */
export async function uploadFile(bucket: string, userFolder: string, input: File, opts: { publicUrl?: boolean } = { publicUrl: true }) {
  const file = await compressImage(input);
  const ext = await checkFile(file, bucket);
  const path = `${userFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: baseType(file) });
  if (error) throw error;
  return opts.publicUrl === false ? path : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** Resizes a photo (longest side <= max px) and re-encodes it as WebP (JPEG fallback). Videos and PDFs pass through.
 *  Re-encoding through a canvas always drops EXIF data (GPS position, phone model, date), so the re-encoded copy is kept even when it is a bit larger. */
export async function compressImage(file: File, max = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
    const blob = (await toBlob("image/webp")) ?? (await toBlob("image/jpeg"));
    if (!blob) return file;
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + ext, { type: blob.type });
  } catch {
    return file;
  }
}

/** Stamps an identity photo with a diagonal "MIYASHI · vérification uniquement · date" watermark so a leaked copy
 *  cannot be reused elsewhere (another site, a fake account). PDFs and failures pass through unchanged. */
export async function watermarkImage(file: File, label = "MIYASHI · vérification d'identité uniquement"): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const text = `${label} · ${new Date().toLocaleDateString("fr-FR")}`;
    const size = Math.max(14, Math.round(Math.min(canvas.width, canvas.height) / 22));
    ctx.font = `600 ${size}px sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.38)";
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = Math.max(1, size / 14);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-Math.PI / 6);
    const step = size * 4;
    const span = Math.hypot(canvas.width, canvas.height);
    for (let y = -span / 2; y < span / 2; y += step) {
      ctx.strokeText(text, -span / 2, y); ctx.fillText(text, -span / 2, y);
      ctx.strokeText(text, -span / 2 + ctx.measureText(text).width + size * 2, y); ctx.fillText(text, -span / 2 + ctx.measureText(text).width + size * 2, y);
    }
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
