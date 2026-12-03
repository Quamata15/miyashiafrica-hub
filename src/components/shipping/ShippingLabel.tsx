import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { QrCode, Printer, Package, MapPin, Shield, CheckCircle, Loader2, Gift, Star } from "lucide-react";
import { toast } from "sonner";
import QRCode from "qrcode";

interface ShippingLabelProps {
  orderId: string;
  orderRef: string;
  productTitle: string;
  quantity: number;
  sellerId: string;
  buyerId: string;
  pickupAddress?: string;
  deliveryAddress?: string;
}

const ShippingLabel = ({
  orderId,
  orderRef,
  productTitle,
  quantity,
  sellerId,
  buyerId,
  pickupAddress,
  deliveryAddress,
}: ShippingLabelProps) => {
  const { user } = useAuth();
  const [label, setLabel] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [qr, setQr] = useState("");

  const isSeller = user?.id === sellerId;

  const generateLabel = async () => {
    if (!user) return;
    setGenerating(true);

    const { data, error } = await (supabase as any)
      .from("shipping_labels")
      .insert({
        order_id: orderId,
        seller_id: sellerId,
        buyer_id: buyerId,
        pickup_address: pickupAddress || "À définir par le vendeur",
        delivery_address: deliveryAddress || "À définir par l'acheteur",
      })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        const { data: existing } = await (supabase as any)
          .from("shipping_labels")
          .select("*")
          .eq("order_id", orderId)
          .single();
        if (existing) setLabel(existing);
      } else {
        toast.error("Erreur lors de la génération de l'étiquette");
      }
    } else {
      setLabel(data);
      toast.success("Étiquette générée !");
    }
    setGenerating(false);
  };

  const fetchLabel = async () => {
    setLoading(true);
    const { data } = await (supabase as any)
      .from("shipping_labels")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();
    setLoading(false);
    if (data) setLabel(data);
    else if (isSeller) generateLabel(); // the QR code is created as soon as the seller opens the label
  };

  useEffect(() => { fetchLabel(); }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The QR code is a link: any phone camera opens the parcel page (driver, buyer, seller).
  const parcelUrl = label?.qr_token ? `${window.location.origin}/colis/${label.qr_token}` : "";
  useEffect(() => {
    if (!parcelUrl) return;
    QRCode.toDataURL(parcelUrl, { width: 320, margin: 1, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(""));
  }, [parcelUrl]);

  const handlePrint = async () => {
    // Product titles are typed by sellers: escape them before writing the print page.
    const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    const qrImg = parcelUrl ? await QRCode.toDataURL(parcelUrl, { width: 320, margin: 1, errorCorrectionLevel: "M" }) : "";

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Étiquette MIYASHI - ${esc(orderRef)}</title>
        <style>
          body { font-family: system-ui, sans-serif; padding: 20px; max-width: 400px; margin: 0 auto; }
          .label { border: 2px solid #000; border-radius: 12px; padding: 20px; }
          .header { text-align: center; border-bottom: 2px dashed #ccc; padding-bottom: 12px; margin-bottom: 12px; }
          .logo { font-size: 24px; font-weight: bold; color: #0d0c14; }
          .qr { text-align: center; margin: 16px 0; padding: 16px; background: #f5f5f5; border-radius: 8px; }
          .info { margin: 8px 0; }
          .info-label { font-size: 10px; text-transform: uppercase; color: #888; margin-bottom: 2px; }
          .info-value { font-size: 14px; font-weight: 500; }
          .tip { background: #ecfdf5; border: 1px solid #10b981; border-radius: 8px; padding: 10px; margin-top: 12px; font-size: 11px; text-align: center; }
          .footer { text-align: center; margin-top: 16px; font-size: 10px; color: #888; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="label">
          <div class="header">
            <div class="logo">📦 MIYASHI</div>
            <div style="font-size: 12px; color: #666;">Expédition sécurisée avec suivi</div>
          </div>
          <div class="qr">
            ${qrImg ? `<img src="${qrImg}" alt="QR code" width="220" height="220" style="display:block;margin:0 auto 8px" />` : ""}
            <div style="font-size: 12px; color: #333;"><strong>Livreur</strong> : scannez au retrait.<br/><strong>Client</strong> : scannez à la réception pour valider.</div>
          </div>
          <div class="info">
            <div class="info-label">Commande</div>
            <div class="info-value">#${esc(orderRef)}</div>
          </div>
          <div class="info">
            <div class="info-label">Article</div>
            <div class="info-value">${esc(productTitle)} × ${esc(quantity)}</div>
          </div>
          <div class="tip">
            💡 <strong>Astuce vendeur</strong> : L'étiquette MIYASHI permet au livreur d'accéder 
            aux adresses automatiquement. Pas besoin d'écrire quoi que ce soit sur le colis — 
            c'est plus simple et plus pro !
          </div>
          <div class="footer">
            MIYASHI — Livraison suivie & protégée
          </div>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  if (loading) {
    return (
      <Card className="border-0 shadow-card">
        <CardContent className="p-4 flex items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (!label && isSeller) {
    return (
      <Card className="border-2 border-dashed border-primary/30">
        <CardContent className="p-4 text-center space-y-3">
          <QrCode className="h-10 w-10 mx-auto text-primary/50" />
          <div>
            <p className="font-semibold text-sm">Étiquette d'expédition intelligente</p>
            <p className="text-xs text-muted-foreground">
              Générez une étiquette MIYASHI — le livreur recevra automatiquement les adresses. 
              Plus simple, plus rapide, plus professionnel ! ✨
            </p>
          </div>
          <div className="flex flex-wrap gap-2 justify-center">
            <Badge variant="outline" className="text-[10px] gap-1">
              <Gift className="h-3 w-3" /> Suivi en temps réel
            </Badge>
            <Badge variant="outline" className="text-[10px] gap-1">
              <Shield className="h-3 w-3" /> Protection vendeur
            </Badge>
            <Badge variant="outline" className="text-[10px] gap-1">
              <Star className="h-3 w-3" /> Image pro
            </Badge>
          </div>
          <Button onClick={generateLabel} disabled={generating} size="sm">
            {generating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <QrCode className="h-4 w-4 mr-2" />}
            Générer mon étiquette
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!label) return null;

  const maskedDeliveryAddress = isSeller
    ? (label.delivery_address?.split(",")[0] || "Adresse gérée par MIYASHI") + " ••••"
    : label.delivery_address;

  return (
    <Card className="border-0 shadow-card" id={`label-${orderId}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <QrCode className="h-4 w-4 text-primary" />
          Étiquette d'expédition
          {label.scanned_at && (
            <Badge className="bg-accent/10 text-accent text-[10px]">
              <CheckCircle className="h-3 w-3 mr-0.5" /> Scanné
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="bg-white rounded-xl p-3 text-center">
          {qr ? <img src={qr} alt="QR code du colis" className="mx-auto h-40 w-40" /> : <div className="mx-auto h-40 w-40 animate-pulse rounded bg-muted" />}
          <p className="mt-1 text-[11px] text-neutral-600">Le livreur le scanne au retrait, le client à la réception.</p>
        </div>

        <div className="space-y-2">
          <div className="flex items-start gap-2">
            <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <Package className="h-3 w-3 text-primary" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground">RETRAIT</p>
              <p className="text-xs font-medium">{label.pickup_address}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <div className="w-6 h-6 rounded-full bg-accent/10 flex items-center justify-center shrink-0 mt-0.5">
              <MapPin className="h-3 w-3 text-accent" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground">LIVRAISON</p>
              <p className="text-xs font-medium">{maskedDeliveryAddress}</p>
            </div>
          </div>
        </div>

        <Separator />

        {/* Positive tip instead of warning */}
        <div className="bg-primary/5 border border-primary/15 rounded-lg p-2.5">
          <p className="text-[10px] text-primary font-medium flex items-center gap-1">
            💡 Astuce pro
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            Avec l'étiquette MIYASHI, votre colis a un aspect professionnel et le livreur gère tout automatiquement. Vos clients apprécient !
          </p>
        </div>

        {isSeller && (
          <Button variant="outline" size="sm" className="w-full" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-2" />
            Imprimer l'étiquette
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

export default ShippingLabel;
