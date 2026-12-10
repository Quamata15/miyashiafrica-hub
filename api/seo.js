// Server-rendered pages for crawlers and link previews (Google, Bing, WhatsApp, Facebook, X…).
// vercel.json routes bot user-agents on /product/:id, /service/:id, /boutique/:slug, /marche/… and the public
// pages in STATIC here. The text is the same as what visitors see (no cloaking).
import { SITE, esc, rest } from "./_supabase.js";
import { COUNTRIES, CITIES, placeOf, placeFilter, landingCopy } from "./_places.js";

const DEFAULT_IMG = `${SITE}/og-image.jpg`;
const PHOTO = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&h=630&q=75`;

// Public pages that are not database records: their own title, description and preview image.
const STATIC = {
  "/": ["Achat, vente et livraison au Togo et en Afrique de l'Ouest", "Le marché en ligne du Togo, du Bénin, de Côte d'Ivoire, du Sénégal et du Ghana : produits, services, artisans et freelances. Paiement dans l'app (mobile money, portefeuille), même à la réception, livraison au km.", DEFAULT_IMG],
  "/marketplace": ["Marketplace : pagnes wax, artisanat, mode, électronique, alimentation", "Achetez auprès de vendeurs vérifiés du Togo, du Bénin, de Côte d'Ivoire, du Sénégal et du Ghana. Paiement dans l'app par mobile money ou portefeuille, jamais en espèces, livraison au km.", PHOTO("photo-1575303093127-18b3c4ef8c41")],
  "/services": ["Services et prestataires près de chez vous", "Couture, coiffure, réparation, événementiel, transport : trouvez un prestataire au Togo et en Afrique de l'Ouest, demandez un devis, réservez.", DEFAULT_IMG],
  "/freelance": ["Freelances et talents africains", "Développeurs, graphistes, traducteurs, community managers : publiez une mission ou proposez vos services.", DEFAULT_IMG],
  "/devenir-point-relais": ["Devenir point relais MIYASHI", "Boutiques, pharmacies, agences et entreprises de logistique : recevez et remettez les colis MIYASHI dans votre quartier. Conditions, pièces à fournir, vérifications et rémunération par colis.", PHOTO("photo-1587293852726-70cdb56c2866")],
  "/driver-registration": ["Devenir livreur MIYASHI", "Moto, tricycle, voiture ou camionnette : livrez les commandes MIYASHI, payé au kilomètre sur votre portefeuille mobile money.", DEFAULT_IMG],
  "/faq": ["Questions fréquentes", "Paiement, livraison, retours, mobile money, points relais : toutes les réponses.", DEFAULT_IMG],
  "/help": ["Centre d'aide", "Guides pour acheter, vendre, livrer et payer sur MIYASHI.", DEFAULT_IMG],
  "/contact": ["Contact", "Écrivez à l'équipe MIYASHI.", DEFAULT_IMG],
  "/direct": ["Ventes en direct", "Les vendeurs MIYASHI présentent leurs articles en vidéo : regardez, puis achetez dans l'app, paiement protégé.", DEFAULT_IMG],
  "/academie": ["Académie MIYASHI", "Des leçons de 2 minutes pour bien acheter, vendre, livrer et payer en sécurité dans l'app, récompensées en points fidélité.", DEFAULT_IMG],
  "/status": ["État du service", "Disponibilité en direct du site, des paiements et des notifications MIYASHI.", DEFAULT_IMG],
};

const ld = (j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`;
const breadcrumbs = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + p })) });

function page({ title, description, url, image, jsonLd, body, noindex }) {
  const list = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | MIYASHI</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ""}
<meta property="og:type" content="website"><meta property="og:site_name" content="MIYASHI"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">
${list.map(ld).join("")}
</head><body><main><h1>${esc(title)}</h1>${body}<p><a href="${esc(url)}">Voir sur MIYASHI</a></p></main></body></html>`;
}

const countryCodeOf = (location) =>
  (COUNTRIES.find((c) => placeOf(c.slug).match.some((x) => (location || "").toLowerCase().includes(x.toLowerCase()))) || COUNTRIES[0]).code;

async function productPage(id, path, url) {
  const [p] = (await rest(`products?id=eq.${id}&is_active=eq.true&select=id,title,description,price,images,stock,location,condition,seller_id,category:categories(name,slug)`)) ?? [];
  if (!p) return null;
  const desc = (p.description || `${p.title} à ${p.price} FCFA sur MIYASHI`).slice(0, 160);
  const [[shop], reviews] = await Promise.all([
    rest(`shops?owner_id=eq.${p.seller_id}&select=name,slug,city`).then((r) => r ?? []),
    rest(`reviews?product_id=eq.${p.id}&select=rating&limit=500`).then((r) => r ?? []),
  ]);
  const avg = reviews.length ? reviews.reduce((a, r) => a + (r.rating || 0), 0) / reviews.length : 0;
  const country = countryCodeOf(p.location);
  return page({ title: p.title, description: desc, url, image: p.images?.[0] || DEFAULT_IMG,
    jsonLd: [{ "@context": "https://schema.org", "@type": "Product", name: p.title, description: desc, image: p.images ?? [], sku: p.id,
      ...(p.category?.name ? { category: p.category.name } : {}), brand: { "@type": "Brand", name: shop?.name || "MIYASHI" },
      ...(reviews.length ? { aggregateRating: { "@type": "AggregateRating", ratingValue: avg.toFixed(1), reviewCount: reviews.length } } : {}),
      offers: { "@type": "Offer", price: p.price, priceCurrency: "XOF", url,
        availability: (p.stock ?? 0) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        itemCondition: /occasion/i.test(p.condition || "") ? "https://schema.org/UsedCondition" : "https://schema.org/NewCondition",
        seller: { "@type": "Organization", name: shop?.name || "MIYASHI" },
        shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: { "@type": "DefinedRegion", addressCountry: country },
          deliveryTime: { "@type": "ShippingDeliveryTime",
            handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
            transitTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 3, unitCode: "DAY" } } },
        hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: country,
          returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: 7,
          returnMethod: "https://schema.org/ReturnByMail", returnFees: "https://schema.org/FreeReturn" } } },
      breadcrumbs([["Accueil", "/"], ["Marketplace", "/marketplace"], ...(p.category ? [[p.category.name, `/marche/afrique-de-l-ouest/${p.category.slug}`]] : []), [p.title, path]])],
    body: `<p>${esc(p.price)} FCFA${p.location ? ` · ${esc(p.location)}` : ""}${shop ? ` · vendu par ${esc(shop.name)}` : ""}</p><p>${esc(desc)}</p>` });
}

async function landingPage(placeSlug, catSlug, path, url) {
  const place = placeOf(placeSlug);
  if (!place) return null;
  const cats = (await rest("categories?select=id,name,slug&order=name")) ?? [];
  const cat = catSlug ? cats.find((c) => c.slug === catSlug) : null;
  if (catSlug && !cat) return null;
  const f = placeFilter(place);
  const list = (await rest(`products?is_active=eq.true&deleted_at=is.null${f ? `&${f}` : ""}${cat ? `&category_id=eq.${cat.id}` : ""}&select=id,title,price,images,location&order=updated_at.desc&limit=60`)) ?? [];
  const copy = landingCopy(place, cat, list.length);
  const near = place.kind === "region" ? COUNTRIES.map((c) => [c.slug, c.name])
    : (COUNTRIES.find((c) => c.slug === (place.kind === "country" ? place.slug : place.country))?.cities ?? []).map((k) => [k, CITIES[k].name]);
  return page({ title: copy.title, description: copy.description, url, image: list[0]?.images?.[0] || DEFAULT_IMG, noindex: list.length === 0,
    jsonLd: [
      { "@context": "https://schema.org", "@type": "CollectionPage", name: copy.h1, description: copy.description, url,
        mainEntity: { "@type": "ItemList", numberOfItems: list.length,
          itemListElement: list.slice(0, 30).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/product/${p.id}`, name: p.title })) } },
      breadcrumbs([["Accueil", "/"], [place.name, `/marche/${place.slug}`], ...(cat ? [[cat.name, path]] : [])]),
    ],
    body: `${copy.intro.map((t) => `<p>${esc(t)}</p>`).join("")}
<ul>${list.map((p) => `<li><a href="${SITE}/product/${esc(p.id)}">${esc(p.title)}</a> — ${esc(p.price)} FCFA${p.location ? `, ${esc(p.location)}` : ""}</li>`).join("")}</ul>
<h2>Catégories ${esc(place.in)}</h2><ul>${cats.map((c) => `<li><a href="${SITE}/marche/${place.slug}/${esc(c.slug)}">${esc(c.name)} ${esc(place.in)}</a></li>`).join("")}</ul>
<h2>Autres lieux</h2><ul>${near.map(([k, n]) => `<li><a href="${SITE}/marche/${k}${cat ? `/${esc(cat.slug)}` : ""}">${esc(n)}</a></li>`).join("")}</ul>
<h2>Questions fréquentes</h2>${copy.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}` });
}

export default async function handler(req, res) {
  let path = String(req.query.path || "/").split("?")[0].slice(0, 200);
  if (!path.startsWith("/") || path.startsWith("//")) path = "/";
  const url = SITE + path;
  let html;
  try {
    let m;
    if ((m = path.match(/^\/product\/([0-9a-f-]{36})$/))) {
      html = await productPage(m[1], path, url);
    } else if ((m = path.match(/^\/marche\/([a-z-]{2,40})(?:\/([a-z-]{2,40}))?$/))) {
      html = await landingPage(m[1], m[2], path, url);
    } else if ((m = path.match(/^\/service\/([0-9a-f-]{36})$/))) {
      const [s] = (await rest(`services?id=eq.${m[1]}&is_active=eq.true&select=title,description,price,images`)) ?? [];
      if (s) {
        const desc = (s.description || s.title).slice(0, 160);
        html = page({ title: s.title, description: desc, url, image: s.images?.[0] || DEFAULT_IMG,
          jsonLd: { "@context": "https://schema.org", "@type": "Service", name: s.title, description: desc, areaServed: COUNTRIES.map((c) => c.name),
            provider: { "@type": "Organization", name: "MIYASHI" }, ...(s.price ? { offers: { "@type": "Offer", price: s.price, priceCurrency: "XOF" } } : {}) },
          body: `<p>${esc(desc)}</p>` });
      }
    } else if ((m = path.match(/^\/boutique\/([a-z0-9-]{3,40})$/))) {
      const [b] = (await rest(`shops?slug=eq.${m[1]}&select=name,description,logo_url,banner_url,city`)) ?? [];
      if (b) {
        const desc = (b.description || `Boutique ${b.name} sur MIYASHI${b.city ? `, ${b.city}` : ""}`).slice(0, 160);
        html = page({ title: b.name, description: desc, url, image: b.banner_url || b.logo_url || DEFAULT_IMG,
          jsonLd: { "@context": "https://schema.org", "@type": "Store", name: b.name, description: desc, url, ...(b.logo_url ? { logo: b.logo_url } : {}),
            ...(b.city ? { address: { "@type": "PostalAddress", addressLocality: b.city, addressCountry: countryCodeOf(b.city) } } : {}) },
          body: `<p>${esc(desc)}</p>` });
      }
    }
  } catch { /* fall through to the default page */ }
  const st = STATIC[path];
  if (!html && st) html = page({ title: st[0], description: st[1], url, image: st[2], body: `<p>${esc(st[1])}</p>` });
  html ??= page({ title: STATIC["/"][0], description: STATIC["/"][1], url, image: DEFAULT_IMG, body: "" });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=86400");
  res.status(200).send(html);
}
