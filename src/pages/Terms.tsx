import SEOHead from "@/components/SEOHead";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import SimpleMarkdown from "@/components/admin/SimpleMarkdown";
import { COUNTRY_OPTIONS } from "@/components/commerce/ProductExtras";

type Doc = { id: string; country: string; doc_type: string; version: string; title: string; content: string; published_at: string };
const DOC_LABEL: Record<string, string> = { terms: "Conditions d'utilisation", sales: "Conditions de vente", privacy: "Confidentialité", cookies: "Cookies" };

const Terms = () => {
  const sections = [
    { title: "1. Objet", content: "Les présentes conditions générales d'utilisation régissent l'accès et l'utilisation de la plateforme MIYASHI, un service de marketplace, livraison et freelance opéré par ASHIZAN Group." },
    { title: "2. Inscription", content: "L'inscription sur la plateforme est gratuite. L'utilisateur s'engage à fournir des informations exactes et à jour. Tout utilisateur peut être acheteur, vendeur, prestataire de services, freelance, employeur ou livreur. La vérification KYC (au moins 2 pièces d'identité) est requise pour les transactions financières." },
    { title: "3. Paiements & Escrow", content: "Les paiements en ligne (mobile money ou carte via un prestataire de paiement agréé : FedaPay, CinetPay ou Flutterwave selon le pays) sont versés au vendeur dès la commande ; une commande annulée avant l'envoi est remboursée, et tout litige est tranché par MIYASHI. Lorsque la protection séquestre est activée par MIYASHI, les paiements sont bloqués puis versés au vendeur après confirmation de la réception, ou automatiquement 24 heures après la livraison en l'absence de réclamation faite dans ce délai. La commission MIYASHI est de 1 à 2 % sur les ventes de produits (selon la formule du vendeur), 3 à 5 % sur les petites prestations, 5 à 10 % pour les grandes prestations et entreprises. S'y ajoutent les frais du prestataire de paiement (environ 3 % du montant pour le mobile money ou la carte, rien pour le paiement à la livraison). Pour les produits, commission et frais sont partagés à parts égales : la moitié est ajoutée au prix payé par l'acheteur (ligne « frais de service » affichée avant le paiement), l'autre moitié est retenue sur le montant versé au vendeur. Pour les prestations, ils sont entièrement retenus sur le montant versé au prestataire. Le paiement à la livraison (jusqu'à 150 000 FCFA, si le vendeur l'accepte et si le livreur choisi accepte d'encaisser) se fait contre le code de remise à 6 chiffres de l'acheteur. Le paiement par épargne (petits dépôts ou 2 à 5 tranches) n'engage le vendeur que s'il l'accepte ; il réserve alors l'article jusqu'à la date limite." },
    { title: "3 bis. Paiements et échanges sur la plateforme uniquement", content: "Toute commande de produit et toute prestation (y compris quand le prestataire se déplace) se paie sur MIYASHI : l'argent reste en séquestre jusqu'à la remise ou jusqu'à la fin de la prestation. Les numéros de téléphone, e-mails et liens WhatsApp, Telegram ou réseaux sociaux ne s'échangent pas entre acheteurs et vendeurs, prestataires, freelances ou recruteurs : ils sont masqués dans la messagerie et refusés dans les annonces. Un achat fait directement en boutique par un client qui l'a découverte sur MIYASHI n'est pas concerné. Toute transaction détournée hors de la plateforme est sanctionnée : avertissement, retrait des annonces, suspension ou fermeture du compte, et poursuites en cas de fraude ou d'arnaque." },
    { title: "4. Livraisons", content: "Les tarifs de livraison sont calculés par kilomètre selon le véhicule. Pour un trajet dans la même ville, entre le vendeur (ou l'expéditeur) et l'acheteur (ou le destinataire) : Moto 250 F/km, Tricycle 450 F/km, Voiture 700 F/km, Camionnette 900 F/km, dont 20 % pour MIYASHI (50 F/km à moto) ; le livreur reçoit le reste. Quand le trajet sort de la ville, le prix au kilomètre est multiplié par 2 ; la nuit (19 h - 6 h) il est majoré de 50 % en ville et de 85 % hors ville. Avec ces majorations, le prix au kilomètre est plafonné : Moto 550 F/km (dont 150 F pour MIYASHI), Tricycle 990 F/km, Voiture 1 540 F/km, Camionnette 1 980 F/km. Les mêmes tarifs s'appliquent aux livraisons de commandes et aux expéditions de colis. Le véhicule conseillé dépend du format, du poids et de la quantité des articles ; le prix exact est affiché avant la commande. Ces tarifs peuvent évoluer : ceux affichés au moment de la commande s'appliquent. Les livreurs sont évalués après chaque livraison sur la politesse, le temps de livraison et l'état du produit." },
    { title: "5. Abonnements Prestataires", content: "Les prestataires de services sont tenus de souscrire un abonnement annuel : Petite entreprise (10 000 FCFA), Moyenne (20 000 FCFA), Grande (35 000 FCFA). Le montant varie selon la taille de l'entreprise et la zone géographique." },
    { title: "6. Boostage & Promotions", content: "Les utilisateurs peuvent booster leurs produits, services ou profils pour une meilleure visibilité. Les prix de boostage sont compris entre 2 500 FCFA et 25 000 FCFA selon la durée et le rayon géographique choisi." },
    { title: "7. Responsabilités", content: "MIYASHI agit en tant qu'intermédiaire. La plateforme n'est pas responsable de la qualité des produits ou services vendus par les utilisateurs. Tout litige doit être signalé via le système de support." },
    { title: "8. Protection des données", content: "Les données personnelles sont traitées conformément à la politique de confidentialité (page Confidentialité et cookies) et aux lois de protection des données de chaque pays où MIYASHI est utilisée. Les documents KYC sont stockés de manière sécurisée et ne sont accessibles qu'aux administrateurs autorisés. L'inscription est réservée aux personnes de 18 ans ou plus." },
    { title: "9. Modification", content: "MIYASHI se réserve le droit de modifier les présentes conditions à tout moment. Les utilisateurs seront notifiés de toute modification substantielle." },
    { title: "10. Données & cookies", content: "Le stockage du navigateur sert à la session, au panier et aux préférences. La mesure des produits consultés (statistiques vendeurs, recommandations) n'a lieu qu'avec votre accord. Vous pouvez télécharger toutes vos données depuis Préférences et confidentialité, exercer vos droits (accès, rectification, effacement, opposition, portabilité) depuis la page Confidentialité et cookies, et supprimer votre compte depuis votre profil." },
    { title: "11. Droit applicable", content: "Les présentes conditions sont régies par le droit togolais. Tout litige sera soumis aux tribunaux compétents de Lomé, Togo." },
  ];

  const [docs, setDocs] = useState<Doc[]>([]);
  const [country, setCountry] = useState(() => { try { return localStorage.getItem("miyashi_country") || "TG"; } catch { return "TG"; } });
  useEffect(() => {
    supabase.from("legal_documents").select("*").eq("is_active", true).in("country", ["ALL", country]).order("published_at", { ascending: false })
      .then(({ data }) => {
        const best: Record<string, Doc> = {};
        for (const d of (data ?? []) as Doc[]) if (!best[d.doc_type] || (best[d.doc_type].country === "ALL" && d.country !== "ALL")) best[d.doc_type] = d;
        setDocs(Object.values(best));
      });
  }, [country]);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-warm">
      <SEOHead title="Conditions d'Utilisation" description="Conditions générales d'utilisation de la plateforme MIYASHI." canonical="/terms" />
      <Header />
      <main className="flex-1 pt-header pb-10">
        <div className="container mx-auto px-4 max-w-3xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-4xl font-display font-bold mb-2">Conditions d'Utilisation</h1>
            <p className="text-muted-foreground mb-8">Dernière mise à jour : décembre 2026 · <a href="/confidentialite" className="text-primary underline">Confidentialité et cookies</a></p>

            <label className="flex items-center gap-2 text-sm mb-6">Pays :
              <select value={country} onChange={(e) => setCountry(e.target.value)} className="bg-transparent border border-foreground/15 rounded-lg px-2 py-1">
                {COUNTRY_OPTIONS.map(([c, n]) => <option key={c} value={c} className="bg-background">{n}</option>)}
              </select>
            </label>
            {docs.map((d) => (
              <section key={d.id} className="mb-10 rounded-2xl border border-foreground/10 p-6">
                <p className="text-xs uppercase tracking-widest text-primary mb-1">{DOC_LABEL[d.doc_type]} · version {d.version} · {new Date(d.published_at).toLocaleDateString("fr-FR")}</p>
                <h2 className="text-2xl font-display font-bold mb-3">{d.title}</h2>
                <div className="text-muted-foreground leading-relaxed"><SimpleMarkdown text={d.content} /></div>
              </section>
            ))}
            <div className="space-y-8">
              {!docs.some((d) => d.doc_type === "terms") && sections.map((s, i) => (
                <motion.section key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <h2 className="text-xl font-display font-bold text-foreground mb-2">{s.title}</h2>
                  <p className="text-muted-foreground leading-relaxed">{s.content}</p>
                </motion.section>
              ))}
            </div>
          </motion.div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Terms;
