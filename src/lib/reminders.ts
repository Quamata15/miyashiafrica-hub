// Reminders: a notice the person closed (announcement, guide, e-mail to confirm…) leaves the screen and comes back
// as a reminder at the top of the notifications, counted on the bell, until it is done or removed.
// Kept on this device only (cleared at sign-out with the rest of the account data).
import { useEffect, useState } from "react";

export type Reminder = { id: string; title: string; text?: string; href?: string; at: number };
const KEY = "miyashi_reminders";
const EVENT = "miyashi:reminders";

export function getReminders(): Reminder[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(list: Reminder[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20))); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVENT));
}
export function addReminder(r: Omit<Reminder, "at">) { save([{ ...r, at: Date.now() }, ...getReminders().filter((x) => x.id !== r.id)]); }
export function removeReminder(id: string) { save(getReminders().filter((x) => x.id !== id)); }
export const hasReminder = (id: string) => getReminders().some((x) => x.id === id);

export function useReminders() {
  const [list, setList] = useState<Reminder[]>(getReminders);
  useEffect(() => {
    const h = () => setList(getReminders());
    window.addEventListener(EVENT, h);
    window.addEventListener("storage", h);
    return () => { window.removeEventListener(EVENT, h); window.removeEventListener("storage", h); };
  }, []);
  return list;
}
