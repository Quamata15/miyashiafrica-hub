// Product feed for Google Merchant Center (free listings + Shopping ads) and the Meta catalog
// (Facebook / Instagram shops and Advantage+ catalog ads). Both read this RSS 2.0 format with g: fields.
// URLs: /feeds/produits.xml (all countries) and /feeds/produits-<country>.xml (one country, e.g. togo).
import { SITE, esc, rest } from "./_supabase.js";
import { COUNTRIES, placeOf, placeFilter } from "./_places.js";

const GOOGLE_CATEGORY = {
  "mode-textile": "Apparel & Accessories",
  electronique: "Electronics",
  "maison-deco": "Home & Garden",
  alimentation: "Food, Beverages & Tobacco",
  agriculture: "Food, Beverages & Tobacco > Food Items",
  "beaute-sante": "Health & Beauty",
  artisanat: "Arts & Entertainment > Hobbies & Creative Arts > Arts & Crafts",
  vehicules: "Vehicles & Parts",
};

export default async function handler(req, res) {
  const country = String(req.query.country || "").toLowerCase();
  const place = country ? placeOf(country) : null;
  if (country && (!place || place.kind !== "country")) { res.status(404).send("Pays inconnu"); return; }
  const filter = placeFilter(place);
  const products = (await rest(`products?is_active=eq.true&deleted_at=is.null&price=gt.0${filter ? `&${filter}` : ""}&select=id,title,description,price,stock,images,location,country,condition,seller_id,category:categories(name,slug)&order=updated_at.desc&limit=5000`)) ?? [];
  const sellers = [...new Set(products.map((p) => p.seller_id))];
  const shops = sellers.length ? ((await rest(`shops?owner_id=in.(${sellers.join(",")})&select=owner_id,name`)) ?? []) : [];
  const shopOf = Object.fromEntries(shops.map((s) => [s.owner_id, s.name]));
  const countryOf = (p) => {
    const loc = (p.location || "").toLowerCase();
    return COUNTRIES.find((c) => placeOf(c.slug).match.some((m) => loc.includes(m.toLowerCase())))?.code || p.country || "TG";
  };

  const items = products.filter((p) => p.images?.[0]).map((p) => {
    const desc = (p.description || p.title).replace(/\s+/g, " ").slice(0, 4900);
    const cat = p.category?.slug;
    return `<item>
<g:id>${esc(p.id)}</g:id>
<g:title>${esc(p.title.slice(0, 150))}</g:title>
<g:description>${esc(desc)}</g:description>
<g:link>${SITE}/product/${esc(p.id)}</g:link>
<g:image_link>${esc(p.images[0])}</g:image_link>
${(p.images ?? []).slice(1, 10).map((i) => `<g:additional_image_link>${esc(i)}</g:additional_image_link>`).join("")}
<g:availability>${(p.stock ?? 0) > 0 ? "in_stock" : "out_of_stock"}</g:availability>
<g:price>${Number(p.price).toFixed(0)} XOF</g:price>
<g:condition>${/occasion|used/i.test(p.condition || "") ? "used" : /recond|refurb/i.test(p.condition || "") ? "refurbished" : "new"}</g:condition>
<g:brand>${esc(shopOf[p.seller_id] || "MIYASHI")}</g:brand>
<g:identifier_exists>no</g:identifier_exists>
${cat && GOOGLE_CATEGORY[cat] ? `<g:google_product_category>${esc(GOOGLE_CATEGORY[cat])}</g:google_product_category>` : ""}
${p.category?.name ? `<g:product_type>${esc(p.category.name)}</g:product_type>` : ""}
<g:shipping><g:country>${countryOf(p)}</g:country><g:service>Livraison MIYASHI au km</g:service></g:shipping>
${p.location ? `<g:custom_label_0>${esc(p.location)}</g:custom_label_0>` : ""}
</item>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>
<title>MIYASHI${place ? ` — ${esc(place.name)}` : ""}</title><link>${SITE}</link>
<description>Produits des vendeurs MIYASHI${place ? ` ${esc(place.in)}` : " en Afrique de l'Ouest"}</description>
${items.join("\n")}
</channel></rss>`;
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).send(xml);
}
