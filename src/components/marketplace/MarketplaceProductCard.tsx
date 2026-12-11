import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Heart, Eye, ShoppingCart, Star, MapPin, Package, CheckCircle } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { kmLabel } from "@/hooks/useNearMe";
import type { Tables } from "@/integrations/supabase/types";

type Product = Tables<"products">;

interface MarketplaceProductCardProps {
  product: Product;
  viewMode: "grid" | "list";
  isFavorite: boolean;
  toggleFavorite: (id: string) => void;
  addToCart: (id: string) => void;
  rating: number;
  isVerified: boolean;
  promotion?: { discount_type: string; discount_value: number };
  distanceKm?: number;
}

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0 },
};

const MarketplaceProductCard = ({
  product, viewMode, isFavorite: fav, toggleFavorite, addToCart,
  rating, isVerified, promotion, distanceKm,
}: MarketplaceProductCardProps) => {
  const navigate = useNavigate();

  return (
    <motion.div variants={item} layout whileHover={{ y: -4 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} onClick={() => navigate(`/product/${product.id}`)}>
      <Card data-spotlight="" className={cn(
        "overflow-hidden cursor-pointer group transition-all duration-300 hover:shadow-elevated border-0 shadow-card",
        viewMode === "list" && "flex flex-row"
      )}>
        <div className={cn(
          "relative bg-muted overflow-hidden",
          viewMode === "grid" ? "aspect-square" : "w-48 h-48"
        )}>
          {product.images && product.images[0] ? (
            <img src={product.images[0]} alt={product.title} loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Package className="h-12 w-12 text-muted-foreground" />
            </div>
          )}

          {/* Quick Actions Overlay */}
          <div className="absolute inset-0 bg-foreground/0 group-hover:bg-foreground/20 transition-all duration-300 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
            <Button size="icon" variant="secondary" className="rounded-full h-10 w-10" aria-label={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
              onClick={(e) => { e.stopPropagation(); toggleFavorite(product.id); }}>
              <Heart className={`h-4 w-4 ${fav ? "fill-destructive text-destructive" : ""}`} />
            </Button>
            <Button size="icon" variant="secondary" className="rounded-full h-10 w-10" aria-label="Voir le produit"
              onClick={() => navigate(`/product/${product.id}`)}>
              <Eye className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="hero" className="rounded-full h-10 w-10" aria-label="Ajouter au panier"
              onClick={(e) => { e.stopPropagation(); addToCart(product.id); }}>
              <ShoppingCart className="h-4 w-4" />
            </Button>
          </div>

          {/* Stock Badge */}
          {product.stock && product.stock <= 5 && !promotion && (
            <Badge className="absolute top-3 left-3 bg-secondary text-secondary-foreground">
              Plus que {product.stock}
            </Badge>
          )}

          {(product as { is_featured?: boolean }).is_featured && (
            <Badge className="absolute top-3 right-3 bg-primary text-primary-foreground">★ Vedette</Badge>
          )}

          {/* Promo Badge */}
          {promotion && (
            <Badge className="absolute top-3 left-3 bg-destructive text-destructive-foreground font-bold">
              {promotion.discount_type === "percentage"
                ? `-${promotion.discount_value}%`
                : `-${promotion.discount_value.toLocaleString("fr-FR")}F`}
            </Badge>
          )}
        </div>

        <div className={cn("flex-1", viewMode === "list" && "p-4")}>
          <CardContent className={cn(viewMode === "grid" && "p-3 sm:p-4")}>
            {rating > 0 ? (
              <div className="flex items-center gap-1 mb-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star key={star} className={`h-3 w-3 ${star <= Math.round(rating) ? "fill-primary text-primary" : "text-muted"}`} />
                ))}
                <span className="text-xs text-muted-foreground ml-1">{rating.toFixed(1)}</span>
              </div>
            ) : (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-500">
                <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" /></span>
                {Date.now() - new Date(product.created_at).getTime() < 30 * 86400000 ? "Nouveau" : "Disponible"}
              </div>
            )}
            <div className="flex items-center gap-1.5 mb-1">
              <h3 className="font-semibold text-sm sm:text-base text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                {product.title}
              </h3>
              {isVerified && (
                <Badge variant="secondary" className="shrink-0 gap-0.5 text-[10px] px-1 sm:px-1.5 py-0 h-5" aria-label="Vendeur vérifié">
                  <CheckCircle className="h-3 w-3 text-primary" /><span className="hidden sm:inline">Vérifié</span>
                </Badge>
              )}
            </div>
            <p className={cn("text-sm text-muted-foreground line-clamp-2 mb-3", viewMode === "grid" && "hidden sm:block")}>{product.description}</p>
            {product.location && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3" /> {product.location}{distanceKm != null ? ` · ${kmLabel(distanceKm)}` : ""}
              </div>
            )}
          </CardContent>
          <CardFooter className={cn(
            "flex flex-wrap justify-between items-center gap-x-2 gap-y-1",
            viewMode === "grid" ? "px-3 pb-3 sm:px-4 sm:pb-4" : "p-0"
          )}>
            {promotion ? (
              <div className="flex flex-col">
                <span className="text-xs text-muted-foreground line-through">
                  {product.price.toLocaleString("fr-FR")} FCFA
                </span>
                <span className="text-base sm:text-xl font-bold text-destructive">
                  {(promotion.discount_type === "percentage"
                    ? Math.round(product.price * (1 - promotion.discount_value / 100))
                    : Math.max(0, product.price - promotion.discount_value)
                  ).toLocaleString("fr-FR")} <span className="text-sm font-normal">FCFA</span>
                </span>
              </div>
            ) : (
              <span className="text-base sm:text-xl font-bold text-primary">
                {product.price.toLocaleString("fr-FR")} <span className="text-sm font-normal">FCFA</span>
              </span>
            )}
            <Badge variant="outline" className="text-[11px] sm:text-xs">Stock : {product.stock}</Badge>
          </CardFooter>
        </div>
      </Card>
    </motion.div>
  );
};

export default MarketplaceProductCard;
