import { useState } from "react";
import { VoicePitchRecorder } from "@/components/voice/VoiceBits";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { FormHead, StickySubmit } from "./FormBits";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/ai";
import { Briefcase, Clock, DollarSign, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";

type Category = Tables<"categories">;

const serviceSchema = z.object({
  title: z.string().min(3, "Le titre doit contenir au moins 3 caractères").max(100),
  description: z.string().max(2000).optional(),
  price: z.number().min(0, "Le prix doit être positif").optional(),
  delivery_days: z.number().int().min(1, "Le délai minimum est 1 jour").optional(),
  price_type: z.enum(["fixed", "negotiable"]),
  category_id: z.string().uuid().optional(),
});

interface ServiceFormProps {
  categories: Category[];
  onSuccess?: () => void;
}

const ServiceForm = ({ categories, onSuccess }: ServiceFormProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    price: "",
    delivery_days: "",
    price_type: "fixed" as "fixed" | "negotiable",
    category_id: "",
  });
  // Kind: a service, a hotel room type (price per night, number of rooms) or a property listing.
  const [kind, setKind] = useState<"service" | "room" | "property">("service");
  const [room, setRoom] = useState({ units: "1", capacity: "2" });
  const [prop, setProp] = useState({ transaction: "location", property_type: "appartement", rooms: "", surface: "", district: "", furnished: false });
  const [audio, setAudio] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    
    const parsed = serviceSchema.safeParse({
      ...formData,
      price: formData.price ? parseFloat(formData.price) : undefined,
      delivery_days: formData.delivery_days ? parseInt(formData.delivery_days) : undefined,
      category_id: formData.category_id || undefined,
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      parsed.error.issues.forEach((err) => {
        if (err.path[0]) fieldErrors[err.path[0].toString()] = err.message;
      });
      setErrors(fieldErrors);
      return;
    }

    if (!user) {
      toast({ title: "Erreur", description: "Vous devez être connecté", variant: "destructive" });
      return;
    }

    setLoading(true);
    
    const { error } = await supabase.from("services").insert({
      title: formData.title,
      description: formData.description || null,
      price: formData.price ? parseFloat(formData.price) : null,
      delivery_days: formData.delivery_days ? parseInt(formData.delivery_days) : null,
      price_type: formData.price_type,
      category_id: formData.category_id || null,
      provider_id: user.id,
      kind, audio_url: audio,
      units: kind === "room" ? Math.max(1, parseInt(room.units) || 1) : 1,
      capacity: kind === "room" ? Math.max(1, parseInt(room.capacity) || 2) : null,
      attrs: kind === "property" ? { transaction: prop.transaction, property_type: prop.property_type, rooms: prop.rooms ? Number(prop.rooms) : undefined,
        surface: prop.surface ? Number(prop.surface) : undefined, district: prop.district.trim() || undefined, furnished: prop.furnished } : {},
    });

    setLoading(false);

    if (error) {
      toast({ title: "Erreur", description: errMsg(error), variant: "destructive" });
    } else {
      toast({ title: "Succès", description: "Service créé avec succès!" });
      onSuccess?.();
      navigate("/services");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <Card className="shadow-elevated border-0">
        <CardContent className="pt-4 sm:pt-5">
          <FormHead icon={Briefcase} title="Nouveau service" hint="Proposez vos services aux clients" tone="bg-secondary/10 text-secondary" />
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Type d'annonce">
              {([["service", "Service / prestation"], ["room", "Chambre (hôtel)"], ["property", "Annonce immobilière"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 text-sm ${kind === k ? "border-primary bg-primary/10 font-medium" : ""}`}>{l}</button>
              ))}
            </div>
            {kind === "room" && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border p-3">
                <div className="space-y-1.5"><Label htmlFor="rm-units">Nombre de chambres de ce type</Label><Input id="rm-units" type="number" min={1} max={500} value={room.units} onChange={(e) => setRoom({ ...room, units: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="rm-cap">Personnes max par chambre</Label><Input id="rm-cap" type="number" min={1} max={100} value={room.capacity} onChange={(e) => setRoom({ ...room, capacity: e.target.value })} /></div>
                <p className="col-span-2 text-xs text-muted-foreground">Le prix ci-dessous est le prix d'une nuit. Les clients réservent et paient en ligne ; l'argent vous est versé après le séjour.</p>
              </div>
            )}
            {kind === "property" && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border p-3">
                <div className="space-y-1.5"><Label htmlFor="pp-tr">Transaction</Label>
                  <select id="pp-tr" value={prop.transaction} onChange={(e) => setProp({ ...prop, transaction: e.target.value })} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="location">Location</option><option value="vente">Vente</option></select></div>
                <div className="space-y-1.5"><Label htmlFor="pp-ty">Bien</Label>
                  <select id="pp-ty" value={prop.property_type} onChange={(e) => setProp({ ...prop, property_type: e.target.value })} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    {["appartement", "maison", "villa", "chambre", "studio", "terrain", "bureau", "boutique", "entrepot"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
                  </select></div>
                <div className="space-y-1.5"><Label htmlFor="pp-ro">Pièces</Label><Input id="pp-ro" type="number" min={0} value={prop.rooms} onChange={(e) => setProp({ ...prop, rooms: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="pp-su">Surface (m²)</Label><Input id="pp-su" type="number" min={0} value={prop.surface} onChange={(e) => setProp({ ...prop, surface: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="pp-di">Quartier</Label><Input id="pp-di" value={prop.district} onChange={(e) => setProp({ ...prop, district: e.target.value })} placeholder="Bè, Lomé" /></div>
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={prop.furnished} onChange={(e) => setProp({ ...prop, furnished: e.target.checked })} />Meublé</label>
                <p className="col-span-2 text-xs text-muted-foreground">Prix : loyer mensuel ou prix de vente. Les visites sont demandées et confirmées dans l'application.</p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="title">Titre du service *</Label>
              <Input
                id="title"
                placeholder="Ex: Développement Web Full Stack"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className={errors.title ? "border-destructive" : ""}
              />
              {errors.title && <p className="text-sm text-destructive">{errors.title}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                placeholder="Décrivez votre service en détail, vos compétences, ce que vous proposez..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="min-h-[88px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="price" className="flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4" /> Prix (FCFA)
                </Label>
                <Input
                  id="price"
                  type="number"
                  placeholder="0"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  className={errors.price ? "border-destructive" : ""}
                />
                {errors.price && <p className="text-sm text-destructive">{errors.price}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="price_type">Type de prix</Label>
                <Select
                  value={formData.price_type}
                  onValueChange={(value: "fixed" | "negotiable") => 
                    setFormData({ ...formData, price_type: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Prix fixe</SelectItem>
                    <SelectItem value="negotiable">À négocier</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="delivery_days" className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Délai (jours)
                </Label>
                <Input
                  id="delivery_days"
                  type="number"
                  placeholder="7"
                  value={formData.delivery_days}
                  onChange={(e) => setFormData({ ...formData, delivery_days: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="category">Catégorie</Label>
                <Select
                  value={formData.category_id}
                  onValueChange={(value) => setFormData({ ...formData, category_id: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choisir" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <VoicePitchRecorder value={audio} onChange={setAudio} />

            <StickySubmit>
              <Button type="submit" variant="secondary" className="w-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Création en cours...
                  </>
                ) : (
                  "Publier le service"
                )}
              </Button>
            </StickySubmit>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default ServiceForm;
