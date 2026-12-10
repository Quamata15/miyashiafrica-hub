// Dynamic sitemap: public pages, landing pages by country / city / category (only those with products),
// active products and services, shops.
import { SITE, rest } from "./_supabase.js";
import { COUNTRIES, CITIES, WEST_AFRICA, placeOf } from "./_places.js";

const STATIC = ["/", "/marketplace", "/services", "/freelance", "/devenir-point-relais", "/driver-registration", "/expedier", "/formules", "/help", "/faq", "/contact", "/terms", "/confidentialite", "/status", "/direct", "/academie", "/install"];

export default async function handler(_req, res) {
  const [products, services, shops] = await Promise.all([
    rest("products?is_active=eq.true&deleted_at=is.null&select=id,updated_at,location,images,title,category:categories(slug)&order=updated_at.desc&limit=5000"),
    rest("services?is_active=eq.true&select=id,updated_at&order=updated_at.desc&limit=2000"),
    rest("shops?select=slug,updated_at&limit=2000"),
  ]);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
  const u = (loc, lastmod, pri, img) => `<url><loc>${SITE}${loc}</loc>${lastmod ? `<lastmod>${String(lastmod).slice(0, 10)}</lastmod>` : ""}<priority>${pri}</priority>${img ? `<image:image><image:loc>${esc(img)}</image:loc></image:image>` : ""}</url>`;

  // Landing pages: a place (or place + category) is listed when at least one product is there.
  const landing = new Map();
  const add = (path, date) => { if (!landing.has(path) || landing.get(path) < date) landing.set(path, date); };
  for (const p of products ?? []) {
    const loc = (p.location || "").toLowerCase();
    const cat = p.category?.slug;
    const places = [WEST_AFRICA];
    for (const [slug, c] of Object.entries(CITIES)) if (c.match.some((m) => loc.includes(m.toLowerCase()))) places.push(slug, c.country);
    for (const pl of new Set(places)) { add(`/marche/${pl}`, p.updated_at); if (cat) add(`/marche/${pl}/${cat}`, p.updated_at); }
  }
  for (const c of COUNTRIES.slice(0, 5)) if (placeOf(c.slug) && !landing.has(`/marche/${c.slug}`)) landing.set(`/marche/${c.slug}`, null);

  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${[
    ...STATIC.map((p) => u(p, null, p === "/" ? "1.0" : "0.7")),
    ...[...landing].map(([p, d]) => u(p, d, p.split("/").length > 3 ? "0.8" : "0.9")),
    ...(products ?? []).map((p) => u(`/product/${p.id}`, p.updated_at, "0.8", p.images?.[0])),
    ...(services ?? []).map((s) => u(`/service/${s.id}`, s.updated_at, "0.7")),
    ...(shops ?? []).map((s) => u(`/boutique/${s.slug}`, s.updated_at, "0.6")),
  ].join("")}</urlset>`;
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(xml);
}
