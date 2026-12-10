// Lot 16 · empreinte visuelle d'une photo (64 nombres entre 0 et 1), calculée dans le navigateur :
// 4×4 zones × couleur moyenne (48) + 4×4 zones × quantité de contours (16). Comparée en base avec pgvector.
import { supabase } from "@/integrations/supabase/client";

const SIZE = 32;

/** Fingerprint from raw RGBA pixels of a SIZE×SIZE image (exported for tests). */
export function vectorFromPixels(px: Uint8ClampedArray | number[], size = SIZE): number[] {
  const cell = size / 4;
  const color = new Array(48).fill(0), edges = new Array(16).fill(0);
  const lum = (x: number, y: number) => { const i = (y * size + x) * 4; return (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = Math.floor(y / cell) * 4 + Math.floor(x / cell), i = (y * size + x) * 4;
    color[c * 3] += px[i]; color[c * 3 + 1] += px[i + 1]; color[c * 3 + 2] += px[i + 2];
    if (x < size - 1 && y < size - 1) edges[c] += Math.abs(lum(x + 1, y) - lum(x, y)) + Math.abs(lum(x, y + 1) - lum(x, y));
  }
  const n = cell * cell;
  const maxEdge = Math.max(...edges, 1e-6);
  return [...color.map((v) => Math.min(1, v / n / 255)), ...edges.map((v) => Math.min(1, v / maxEdge))].map((v) => Math.round(v * 1000) / 1000);
}

function loadImage(src: string | Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => res(img); img.onerror = () => rej(new Error("Image illisible"));
    img.src = typeof src === "string" ? src : URL.createObjectURL(src);
  });
}

/** Fingerprint of a photo (file from the camera, or an image URL that allows CORS). Centre crop, like product photos. */
export async function visualVector(src: string | Blob): Promise<number[]> {
  const img = await loadImage(src);
  const c = document.createElement("canvas"); c.width = c.height = SIZE;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const s = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, SIZE, SIZE);
  if (typeof src !== "string") URL.revokeObjectURL(img.src);
  return vectorFromPixels(ctx.getImageData(0, 0, SIZE, SIZE).data);
}

/** Computes and stores the fingerprint of a product's first photo. Silent on failure (search simply skips it). */
export async function indexProductPhoto(productId: string, image?: string | null) {
  if (!image) return false;
  try {
    const v = await visualVector(image);
    const { error } = await supabase.rpc("set_product_visual", { p_product: productId, p_vec: v });
    return !error;
  } catch { return false; }
}
