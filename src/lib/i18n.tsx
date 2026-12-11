// Site language (#20). French is the source language; each French string is the key of its
// English translation, so untranslated text simply stays in French.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { EN_MORE } from "./i18n-more";
import { EN_LOT17 } from "./i18n-lot17";
import { EN_FOOD } from "./i18n-food";
import { EN_LOT18 } from "./i18n-lot18";

export type Lang = "fr" | "en" | "ee" | "fon" | "wo" | "ha" | "yo";
/** Local languages: strings come from the admin-editable ui_translations table; missing ones stay in French. */
export const LOCAL_LANGS: { code: Lang; label: string }[] = [
  { code: "ee", label: "Eʋegbe (Ewe)" }, { code: "fon", label: "Fɔngbe (Fon)" }, { code: "wo", label: "Wolof" },
  { code: "ha", label: "Hausa" }, { code: "yo", label: "Yorùbá" },
];
const KNOWN = new Set<string>(["fr", "en", ...LOCAL_LANGS.map((l) => l.code)]);

const EN: Record<string, string> = {
  // navigation
  "Accueil": "Home", "Produits": "Products", "Services": "Services", "Freelance": "Freelance",
  "Rechercher produits, services…": "Search products, services…", "Se connecter": "Sign in", "S'inscrire": "Sign up", "+ Créer": "+ Create",
  "Mon Compte": "My account", "Tableau de bord": "Dashboard", "Fil d'actualité": "Feed", "Mon Profil": "My profile", "Mon Portefeuille": "My wallet",
  "Mes achats": "My purchases", "Ma boutique": "My shop", "Préférences": "Settings", "Mes Espaces": "My spaces", "Prestataire": "Provider",
  "Livreur": "Driver", "Booster": "Boost", "Point relais": "Pickup point", "Messages": "Messages", "Alertes recherche": "Search alerts",
  "Litiges": "Disputes", "Administration": "Admin", "Aide": "Help", "Centre d'aide": "Help center", "FAQ": "FAQ", "Contact": "Contact",
  "Support": "Support", "Se déconnecter": "Sign out", "Offres et marchandage": "Offers & haggling", "Épargne": "Savings", "Rendez-vous": "Appointments",
  "Devis": "Quotes", "Adresses": "Addresses", "Comparateur": "Compare",
  // footer
  "Explorer": "Explore", "Espaces Pro": "Pro spaces", "Aide & Support": "Help & support", "Tous les produits": "All products",
  "Freelance & Emploi": "Freelance & jobs", "Devenir livreur": "Become a driver", "Devenir point relais": "Become a pickup point",
  "Portefeuille": "Wallet", "Mes Favoris": "Favorites", "Créer une annonce": "Post a listing", "Espace Prestataire": "Provider space",
  "Espace Livreur": "Driver space", "Nous contacter": "Contact us", "Conditions d'utilisation": "Terms of use", "Installer l'app": "Install the app",
  "Politique de confidentialité": "Privacy policy", "Mentions légales": "Legal notice", "État du service": "Service status",
  "Préférences et cookies": "Settings & cookies", "Restez informé des dernières offres": "Get the latest deals",
  "Inscrivez-vous à notre newsletter pour recevoir les meilleures opportunités.": "Subscribe to our newsletter for the best opportunities.",
  "S'abonner": "Subscribe", "Votre adresse email": "Your email address",
  // home
  "Le grand marché d'Afrique de l'Ouest, dans votre poche": "West Africa's great market, in your pocket",
  "Tout s'achète.": "Buy anything.", "Tout se vend.": "Sell anything.",
  "Produits, services, talents et livraison au même endroit. Vous payez en mobile money, l'argent reste bloqué jusqu'à ce que vous ayez reçu votre commande.":
    "Products, services, talent and delivery in one place. Pay with mobile money; the money stays locked until you receive your order.",
  "Que cherchez-vous aujourd'hui ?": "What are you looking for today?", "Je cherche…": "I'm looking for…", "Chercher": "Search", "Ouvrir ma boutique gratuitement": "Open my shop for free",
  "Les allées du marché": "Market aisles", "Un marché,": "One market,", "mille étals": "a thousand stalls",
  "Du sac d'igname au dernier smartphone, du coiffeur au développeur : chaque allée est à portée de doigt.": "From a sack of yams to the latest smartphone, from hairdressers to developers: every aisle at your fingertips.",
  "Zéro arnaque": "Zero scams", "Acheter devient": "Buying becomes", "sans risque": "risk-free",
  "Chaque paiement transite par le séquestre MIYASHI. L'argent ne bouge qu'une fois la commande reçue.": "Every payment goes through MIYASHI escrow. Money only moves once the order is received.",
  "Trouvez": "Find", "Payez": "Pay", "Séquestre": "Escrow", "Recevez": "Receive",
  "Cherchez un produit, un service ou un talent près de chez vous.": "Look for a product, a service or a talent near you.",
  "Mobile money ou carte via FedaPay, en quelques secondes.": "Mobile money or card via FedaPay, in seconds.",
  "Votre argent est bloqué chez MIYASHI, pas chez le vendeur.": "Your money is held by MIYASHI, not by the seller.",
  "Vous confirmez la réception : le vendeur est payé.": "You confirm receipt: the seller gets paid.",
  "Votre place au": "Your place at the", "marché": "market", "vous attend": "is waiting",
  "Populaires en ce moment": "Popular right now", "Vus récemment": "Recently viewed", "Recommandé pour vous": "Recommended for you",
  "Comme sous l'arbre à palabres : des règles claires, une parole tenue.": "Like under the palaver tree: clear rules, promises kept.",
  "Acheter": "Buy", "Vendre": "Sell", "Colis": "Parcel", "Mon espace": "My space", "Entrer": "Sign in",
  "Que voulez-vous faire ?": "What do you want to do?",
  "J'achète": "I buy", "Je vends": "I sell", "J'envoie un colis": "I send a parcel", "Je cherche un artisan": "I need a craftsman", "Je livre": "I deliver", "Je cherche du travail": "I want a job", "Je me déplace": "I need a ride", "Je loue une voiture": "I rent a car",
};

Object.assign(EN, EN_MORE, EN_LOT17, EN_FOOD, EN_LOT18);

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (fr: string) => string };
const I18n = createContext<Ctx>({ lang: "fr", setLang: () => undefined, t: (s) => s });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try { const v = localStorage.getItem("miyashi_ui_lang"); if (v && KNOWN.has(v)) return v as Lang; } catch { /* ignore */ }
    return "fr";   // French by default; English only when chosen
  });
  const [local, setLocal] = useState<Record<string, string>>({});
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    if (lang === "fr" || lang === "en") { setLocal({}); return; }
    let live = true;
    import("@/integrations/supabase/client").then(({ supabase }) =>
      supabase.from("ui_translations").select("key, value").eq("lang", lang).then(({ data }) => {
        if (live) setLocal(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
      }));
    return () => { live = false; };
  }, [lang]);
  const setLang = useCallback((l: Lang) => { setLangState(l); try { localStorage.setItem("miyashi_ui_lang", l); } catch { /* ignore */ } }, []);
  const value = useMemo<Ctx>(() => ({ lang, setLang, t: (fr: string) => (lang === "en" ? EN[fr] ?? fr : lang === "fr" ? fr : local[fr] ?? fr) }), [lang, setLang, local]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useT = () => useContext(I18n);

/** Translates a French text node: <T>Annuler</T>. */
export function T({ children }: { children?: string | null }) {
  const { t } = useContext(I18n);
  return <>{children ? t(children) : children}</>;
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useT();
  return (
    <button type="button" onClick={() => setLang(lang === "fr" ? "en" : "fr")} className={`h-9 px-2 rounded-xl text-xs font-semibold border border-foreground/15 hover:border-primary/50 ${className}`}
      aria-label={lang === "fr" ? "Switch to English" : "Passer en français"} title={lang === "fr" ? "English" : "Français"}>
      {lang === "fr" ? "EN" : "FR"}
    </button>
  );
}
