// Per-type device notifications (#41): maps a notification type to the switch the user set in Settings.
export type PushKey = "push_order" | "push_wallet" | "push_message" | "push_promo" | "push_security";

const GROUPS: Record<PushKey, string[]> = {
  push_order: ["order", "delivery", "booking", "quote", "service_request", "rental", "zem", "dispute", "group_buy", "parcel"],
  push_wallet: ["wallet", "savings", "payment", "withdrawal", "qr_payment"],
  push_message: ["message", "chat"],
  push_promo: ["promotion", "offer", "promo", "newsletter", "reminder"],
  push_security: ["security", "warning"],
};

export function pushCategory(type: string | null | undefined): PushKey | null {
  const t = (type ?? "").toLowerCase();
  for (const [k, list] of Object.entries(GROUPS) as [PushKey, string[]][]) if (list.includes(t)) return k;
  return null;
}

/** Security alerts always show; promotions are opt-in; everything else is on unless switched off. */
export function shouldPush(type: string | null | undefined, prefs: Record<string, boolean> | null | undefined): boolean {
  const k = pushCategory(type);
  if (k === "push_security") return true;
  if (k === "push_promo") return prefs?.[k] === true;
  return k ? prefs?.[k] !== false : true;
}
