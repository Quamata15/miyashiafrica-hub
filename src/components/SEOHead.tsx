import { Helmet } from "react-helmet-async";

interface SEOHeadProps {
  title?: string;
  description?: string;
  canonical?: string;
  type?: string;
  image?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown>;
  price?: number;
  currency?: string;
  availability?: "InStock" | "OutOfStock" | "PreOrder";
  ratingValue?: number;
  reviewCount?: number;
  breadcrumbs?: Array<{ name: string; url: string }>;
}

const SITE_NAME = "MIYASHI";
// Account and transactional pages: never in search results.
const PRIVATE = ["/dashboard", "/profile", "/messages", "/checkout", "/wallet", "/admin", "/settings", "/favorites", "/alerts", "/driver-dashboard",
  "/select-driver", "/provider-space", "/boost", "/campaigns", "/order-success", "/disputes", "/savings", "/offers", "/addresses", "/shop", "/bookings",
  "/quotes", "/entretien", "/entretien-ia", "/facture", "/invoice", "/pickup-partner", "/caisse", "/tickets", "/paiements", "/courses", "/ma-marque",
  "/expeditions", "/agent", "/colis", "/suivi", "/recu", "/ticket", "/devis", "/create", "/support", "/reset-password", "/oauth", "/rejoindre", "/user", "/immobilier/publier", "/immobilier/mon-espace", "/immobilier/gestion", "/restaurants/commandes", "/restaurants/gestion", "/restaurants/cuisine"];
const DEFAULT_DESC = "Le marché en ligne du Togo, du Bénin, de Côte d'Ivoire, du Sénégal et du Ghana : produits, services, artisans et freelances. Paiement 100 % dans l'app, mobile money, livraison au km.";
const BASE_URL = (import.meta.env.VITE_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/$/, "");
const DEFAULT_OG_IMAGE = "/og-image.jpg";

const SEOHead = ({
  title,
  description = DEFAULT_DESC,
  canonical,
  type = "website",
  image,
  noindex = false,
  jsonLd,
  price,
  currency = "XOF",
  availability,
  ratingValue,
  reviewCount,
  breadcrumbs,
}: SEOHeadProps) => {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} · Achat, vente et livraison au Togo et en Afrique de l'Ouest`;
  // Without an explicit canonical, the page's own path (never the home page, which would hide it from Google).
  const path = canonical ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const url = `${BASE_URL}${path === "/" ? "/" : path.replace(/\/$/, "")}`;
  const privateArea = PRIVATE.some((p) => path === p || path.startsWith(`${p}/`));
  const ogImage = image || `${BASE_URL}${DEFAULT_OG_IMAGE}`;

  // Build JSON-LD for products
  const productJsonLd = type === "product" && price ? {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": title,
    "description": description,
    "image": image,
    "url": url,
    "sku": canonical?.split("/").pop(),
    "brand": { "@type": "Brand", "name": SITE_NAME },
    "offers": {
      "@type": "Offer",
      "url": url,
      "price": price,
      "priceCurrency": currency,
      "availability": availability ? `https://schema.org/${availability}` : "https://schema.org/InStock",
      "itemCondition": "https://schema.org/NewCondition",
      "hasMerchantReturnPolicy": { "@type": "MerchantReturnPolicy", "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow", "merchantReturnDays": 7, "returnFees": "https://schema.org/FreeReturn" },
    },
    ...(ratingValue && reviewCount ? {
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": ratingValue,
        "reviewCount": reviewCount,
      }
    } : {}),
  } : null;

  // Build breadcrumb JSON-LD
  const breadcrumbJsonLd = breadcrumbs?.length ? {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": breadcrumbs.map((bc, i) => ({
      "@type": "ListItem",
      "position": i + 1,
      "name": bc.name,
      "item": `${BASE_URL}${bc.url}`,
    })),
  } : null;

  // Organization JSON-LD for homepage
  const orgJsonLd = type === "website" && path === "/" ? {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": SITE_NAME,
    "url": BASE_URL,
    "logo": `${BASE_URL}/pwa-icon-512.png`,
    "description": DEFAULT_DESC,
    "areaServed": ["TG", "BJ", "CI", "SN", "GH", "BF", "ML", "NE", "GN", "NG"],
  } : null;

  const finalJsonLd = jsonLd || productJsonLd || orgJsonLd;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      {(noindex || privateArea) && <meta name="robots" content="noindex,follow" />}

      {/* Open Graph */}
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:type" content={type === "product" ? "product" : "website"} />
      <meta property="og:url" content={url} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:locale" content="fr_FR" />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={ogImage} />

      {/* JSON-LD */}
      {finalJsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(finalJsonLd)}
        </script>
      )}
      {breadcrumbJsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(breadcrumbJsonLd)}
        </script>
      )}
    </Helmet>
  );
};

export default SEOHead;
