// One photo per space, used by the dashboard banner and the space switcher.
import { PHOTOS, type Photo } from "@/lib/photos";
import type { SpaceKey } from "./guides";

export const SPACE_PHOTO: Record<SpaceKey, Photo> = {
  acheteur: PHOTOS.tomatoSeller, vendeur: PHOTOS.lomeWax, livreur: PHOTOS.motoGoods,
  prestataire: PHOTOS.tailors, freelance: PHOTOS.laptopWoman, recruteur: PHOTOS.laptopPro,
  conducteur: PHOTOS.zemStreet, restaurateur: PHOTOS.jollofFish, immobilier: PHOTOS.ibadanHomes,
};
