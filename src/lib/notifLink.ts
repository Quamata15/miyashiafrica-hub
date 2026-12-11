// Where a notification leads. The database stores the exact page in data.link (computed for each recipient);
// older or unusual notifications fall back to the notifications list.
export type NotifLike = { type?: string | null; data?: unknown };

export function notificationHref(n: NotifLike): string {
  const d = n.data && typeof n.data === "object" && !Array.isArray(n.data) ? (n.data as Record<string, unknown>) : {};
  const link = typeof d.link === "string" ? d.link : "";
  if (link.startsWith("/") && !link.startsWith("//")) return link;
  return "/dashboard?onglet=notifications";
}
