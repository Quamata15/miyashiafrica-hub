// Countries and cities with their own landing page (/marche/<place> and /marche/<place>/<category>).
// Shared by the website (src/pages/Landing.tsx), the crawler pages (api/seo.js) and the sitemap.
// `match` are the spellings found in product and shop locations.

/** @type {{ slug: string; code: string; name: string; in: string; pay: string; cities: string[] }[]} */
export const COUNTRIES = [
  { slug: "togo", code: "TG", name: "Togo", in: "au Togo", pay: "T-Money, Flooz dans l'app, même à la réception", cities: ["lome", "kara", "kpalime", "atakpame", "sokode", "tsevie", "aneho", "dapaong"] },
  { slug: "benin", code: "BJ", name: "Bénin", in: "au Bénin", pay: "MTN MoMo, Moov Money, Celtiis Cash dans l'app, même à la réception", cities: ["cotonou", "porto-novo", "abomey-calavi", "parakou", "ouidah"] },
  { slug: "cote-d-ivoire", code: "CI", name: "Côte d'Ivoire", in: "en Côte d'Ivoire", pay: "Orange Money, MTN MoMo, Moov Money, Wave dans l'app, même à la réception", cities: ["abidjan", "bouake", "yamoussoukro", "san-pedro"] },
  { slug: "senegal", code: "SN", name: "Sénégal", in: "au Sénégal", pay: "Wave, Orange Money, Free Money dans l'app, même à la réception", cities: ["dakar", "thies", "saint-louis", "touba"] },
  { slug: "ghana", code: "GH", name: "Ghana", in: "au Ghana", pay: "MTN MoMo, Telecel Cash, AirtelTigo Money dans l'app, même à la réception", cities: ["accra", "kumasi", "tamale"] },
  { slug: "burkina-faso", code: "BF", name: "Burkina Faso", in: "au Burkina Faso", pay: "Orange Money, Moov Money dans l'app, même à la réception", cities: ["ouagadougou", "bobo-dioulasso"] },
  { slug: "mali", code: "ML", name: "Mali", in: "au Mali", pay: "Orange Money, Moov Money dans l'app, même à la réception", cities: ["bamako"] },
  { slug: "niger", code: "NE", name: "Niger", in: "au Niger", pay: "mobile money dans l'app, même à la réception", cities: ["niamey"] },
  { slug: "guinee", code: "GN", name: "Guinée", in: "en Guinée", pay: "Orange Money, MTN MoMo dans l'app, même à la réception", cities: ["conakry"] },
  { slug: "nigeria", code: "NG", name: "Nigeria", in: "au Nigeria", pay: "mobile money, virement dans l'app, même à la réception", cities: ["lagos", "abuja"] },
];

/** @type {Record<string, { name: string; country: string; match: string[] }>} */
export const CITIES = {
  lome: { name: "Lomé", country: "togo", match: ["Lomé", "Lome", "Bè", "Tokoin", "Agoè", "Adidogomé", "Baguida", "Hédzranawoé"] },
  kara: { name: "Kara", country: "togo", match: ["Kara"] },
  kpalime: { name: "Kpalimé", country: "togo", match: ["Kpalimé", "Kpalime"] },
  atakpame: { name: "Atakpamé", country: "togo", match: ["Atakpamé", "Atakpame"] },
  sokode: { name: "Sokodé", country: "togo", match: ["Sokodé", "Sokode"] },
  tsevie: { name: "Tsévié", country: "togo", match: ["Tsévié", "Tsevie"] },
  aneho: { name: "Aného", country: "togo", match: ["Aného", "Aneho"] },
  dapaong: { name: "Dapaong", country: "togo", match: ["Dapaong"] },
  cotonou: { name: "Cotonou", country: "benin", match: ["Cotonou"] },
  "porto-novo": { name: "Porto-Novo", country: "benin", match: ["Porto-Novo", "Porto Novo"] },
  "abomey-calavi": { name: "Abomey-Calavi", country: "benin", match: ["Abomey-Calavi", "Calavi"] },
  parakou: { name: "Parakou", country: "benin", match: ["Parakou"] },
  ouidah: { name: "Ouidah", country: "benin", match: ["Ouidah"] },
  abidjan: { name: "Abidjan", country: "cote-d-ivoire", match: ["Abidjan", "Cocody", "Yopougon", "Plateau", "Marcory"] },
  bouake: { name: "Bouaké", country: "cote-d-ivoire", match: ["Bouaké", "Bouake"] },
  yamoussoukro: { name: "Yamoussoukro", country: "cote-d-ivoire", match: ["Yamoussoukro"] },
  "san-pedro": { name: "San-Pédro", country: "cote-d-ivoire", match: ["San-Pédro", "San Pedro", "San-Pedro"] },
  dakar: { name: "Dakar", country: "senegal", match: ["Dakar"] },
  thies: { name: "Thiès", country: "senegal", match: ["Thiès", "Thies"] },
  "saint-louis": { name: "Saint-Louis", country: "senegal", match: ["Saint-Louis"] },
  touba: { name: "Touba", country: "senegal", match: ["Touba"] },
  accra: { name: "Accra", country: "ghana", match: ["Accra"] },
  kumasi: { name: "Kumasi", country: "ghana", match: ["Kumasi"] },
  tamale: { name: "Tamale", country: "ghana", match: ["Tamale"] },
  ouagadougou: { name: "Ouagadougou", country: "burkina-faso", match: ["Ouagadougou", "Ouaga"] },
  "bobo-dioulasso": { name: "Bobo-Dioulasso", country: "burkina-faso", match: ["Bobo-Dioulasso", "Bobo"] },
  bamako: { name: "Bamako", country: "mali", match: ["Bamako"] },
  niamey: { name: "Niamey", country: "niger", match: ["Niamey"] },
  conakry: { name: "Conakry", country: "guinee", match: ["Conakry"] },
  lagos: { name: "Lagos", country: "nigeria", match: ["Lagos"] },
  abuja: { name: "Abuja", country: "nigeria", match: ["Abuja"] },
};

export const WEST_AFRICA = "afrique-de-l-ouest";

/**
 * Resolves a place slug.
 * @param {string} slug
 * @returns {{ kind: "region" | "country" | "city"; slug: string; name: string; in: string; pay: string; code?: string; country?: string; match: string[] } | null}
 */
export function placeOf(slug) {
  if (slug === WEST_AFRICA) return { kind: "region", slug, name: "Afrique de l'Ouest", in: "en Afrique de l'Ouest", pay: "mobile money dans l'app, même à la réception", match: [] };
  const c = COUNTRIES.find((x) => x.slug === slug);
  if (c) return { kind: "country", slug, name: c.name, in: c.in, pay: c.pay, code: c.code, match: c.cities.flatMap((k) => CITIES[k].match) };
  const city = CITIES[slug];
  if (city) {
    const co = COUNTRIES.find((x) => x.slug === city.country);
    return { kind: "city", slug, name: city.name, in: `à ${city.name}`, pay: co.pay, code: co.code, country: co.slug, match: city.match };
  }
  return null;
}

/** PostgREST filter on products for a place: one of its city names in the location
 * (the country column is not reliable: it defaults to TG). */
export function placeFilter(place) {
  if (!place || place.kind === "region") return "";
  const names = place.match.map((m) => `location.ilike.*${m.replace(/[,()*]/g, "")}*`);
  return `or=(${names.join(",")})`;
}

/**
 * Text of a landing page, identical for visitors and crawlers.
 * @param {ReturnType<typeof placeOf>} place
 * @param {{ name: string; slug: string } | null} cat
 * @param {number} count number of products found
 */
export function landingCopy(place, cat, count) {
  const what = cat ? cat.name.toLowerCase() : "produits et services";
  const title = cat ? `${cat.name} ${place.in} : achat en ligne et livraison` : `Achat et vente en ligne ${place.in}`;
  const h1 = cat ? `${cat.name} ${place.in}` : `Le marché en ligne ${place.in}`;
  const description = `${cat ? cat.name : "Produits, services et artisans"} ${place.in} : vendeurs vérifiés, paiement ${place.pay}, livraison au km.`;
  const intro = [
    `${count > 0 ? `${count} article${count > 1 ? "s" : ""} en vente` : "Les vendeurs arrivent"} ${place.in} sur MIYASHI${cat ? `, dans la catégorie ${cat.name}` : ""}. Comparez les prix, discutez avec le vendeur dans l'application et payez par ${place.pay}.`,
    `La livraison est calculée au kilomètre réel entre la boutique et votre adresse (moto, tricycle, voiture ou camionnette selon la taille de l'achat). Votre argent n'est versé au vendeur qu'une fois la commande reçue et vérifiée.`,
  ];
  const faq = [
    [`Comment acheter des ${what} ${place.in} sur MIYASHI ?`, `Choisissez l'article, ajoutez-le au panier, indiquez votre adresse : le prix de la livraison s'affiche avant de payer. Vous pouvez commander sans créer de compte.`],
    [`Quels moyens de paiement ${place.in} ?`, `${place.pay[0].toUpperCase()}${place.pay.slice(1)}. Tout se paie dans l'app MIYASHI, même à la réception : jamais d'espèces au livreur. L'argent est protégé jusqu'à ce que vous confirmiez la réception.`],
    [`Combien coûte la livraison ${place.in} ?`, `Le tarif dépend de la distance et du véhicule : à moto, 250 F CFA le kilomètre en ville, le double hors de la ville. Le véhicule conseillé dépend du poids et du volume de vos achats.`],
    [`Comment vendre ${cat ? `des ${what}` : ""} ${place.in} ?`.replace(/\s+/g, " "), `Créez votre boutique gratuitement, publiez vos articles avec photos et prix, et recevez vos paiements sur votre portefeuille MIYASHI.`],
  ];
  return { title, h1, description, intro, faq };
}
