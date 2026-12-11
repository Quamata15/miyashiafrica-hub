// Admin console gate. The database decides (console_status); these tests check that each answer shows the right
// screen: 404 for visitors and ordinary accounts, the 2FA step, device registration, waiting for the primary admin,
// the 5-failure lock, and the open console. Supabase is mocked: nothing reaches the real database.
import type { Page } from "@playwright/test";
import { test, expect, mockSupabase, UID } from "./fixtures";

const status = (over: Record<string, unknown> = {}) => ({
  console: true, teams: ["admin"], aal: "aal2", device: "approved", device_label: "PC", code: "A1B2C3",
  locked_until: null, network_ok: true, network_rules: false, is_primary: true, has_primary: true, ...over,
});
const admin = (consoleStatus: unknown, extra: Record<string, unknown> = {}) => ({
  signedIn: true,
  tables: { user_roles: [{ role: "buyer", user_id: UID }, { role: "admin", user_id: UID }] },
  rpc: { get_space_options: { is_admin: false, limit: 3, used: 0, roles: [] }, verify_admin_access: false, my_staff_teams: [], console_status: consoleStatus, ...extra },
});
// a session that passed the 2FA code
const verified = (page: Page) => page.addInitScript(() => {
  const k = "sb-decycxufopbagjdpejul-auth-token";
  const s = JSON.parse(localStorage.getItem(k) ?? "null");
  if (s) { s.access_token = "x." + btoa(JSON.stringify({ sub: "1", aal: "aal2" })).replace(/=+$/, "") + ".x"; localStorage.setItem(k, JSON.stringify(s)); }
});
const notFound = (page: Page) => expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

test("the admin link is shown to an admin before the 2FA code", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the side menu is folded on phones");
  await mockSupabase(page, admin(status({ aal: "aal1", device: "none" })));
  await page.goto("/dashboard");
  await expect(page.locator('a[href="/admin"]').first()).toBeVisible();
});

test("/admin asks a team member for the 2FA step", async ({ page }) => {
  await mockSupabase(page, admin(status({ aal: "aal1", device: "none" })));
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Vérification en deux étapes" })).toBeVisible();
  await expect(page.getByText("Accès refusé")).toHaveCount(0);
});

test("/admin is an ordinary 404 for visitors and ordinary accounts", async ({ page }) => {
  await mockSupabase(page, {});
  await page.goto("/admin");
  await notFound(page);
  await expect(page).toHaveURL(/\/admin$/); // no redirect to the login page that would reveal the console
});

test("/admin is an ordinary 404 for a signed-in account without a team", async ({ page }) => {
  await mockSupabase(page, { signedIn: true, rpc: { console_status: { console: false } } });
  await page.goto("/admin");
  await notFound(page);
  await expect(page.getByText("Console d'administration")).toHaveCount(0);
});

test("a new device creates its token, sends it and asks the primary admin", async ({ page }) => {
  const calls: { rpc: string; body: unknown }[] = [];
  const headers: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/rpc/console_")) headers.push(r.headers()["x-miyashi-device"] ?? ""); });
  let registered = false;
  let seen = 0; // the first check comes before the token exists, the next ones carry it
  await mockSupabase(page, { ...admin(() => status(registered ? { device: "pending" } : { device: "none", code: seen++ ? "A1B2C3" : null }), {
    console_register_device: () => { registered = true; return { success: true, status: "pending", code: "A1B2C3" }; },
  }), calls });
  await verified(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Nouvel appareil" })).toBeVisible();
  const token = await page.evaluate(() => localStorage.getItem("miyashi_console_device"));
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(headers.at(-1)).toBe(token);
  await page.getByRole("textbox", { name: "Nom de l'appareil" }).fill("PC du bureau");
  await page.getByRole("button", { name: /Enregistrer cet appareil|Demander l'accès/ }).click();
  await expect(page.getByRole("heading", { name: "En attente de validation" })).toBeVisible();
  await expect(page.getByText("A1B2C3")).toBeVisible();
  expect(calls.find((c) => c.rpc === "console_register_device")?.body).toEqual({ p_label: "PC du bureau" });
});

test("a locked console says so and stays closed", async ({ page }) => {
  await mockSupabase(page, admin(status({ locked_until: new Date(Date.now() + 3600_000).toISOString() }), { verify_admin_access: true, my_staff_teams: ["admin"] }));
  await verified(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Console bloquée" })).toBeVisible();
  await expect(page.getByText("Vue d'ensemble")).toHaveCount(0);
});

test("a network outside the allowed list keeps the console closed", async ({ page }) => {
  await mockSupabase(page, admin(status({ network_ok: false, network_rules: true })));
  await verified(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Réseau non autorisé" })).toBeVisible();
});

test("an approved device opens the console, with device management for the primary admin", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the side menu is folded on phones");
  await mockSupabase(page, admin(status(), { verify_admin_access: true, my_staff_teams: ["admin"],
    console_admin_overview: { settings: { ip_allowlist_on: false, countries: [], max_attempts: 5, lock_minutes: 60 }, my_ip: "41.1.2.3", my_country: "TG",
      devices: [{ id: "d1", user: "Ama", teams: ["support"], label: "Téléphone support", status: "pending", code: "C0FFEE", created_at: "2026-12-11T08:00:00Z",
        created_ip: "41.1.2.4", created_country: "TG", last_seen_at: null, last_ip: null, last_country: null, current: false }],
      allowlist: [], locks: [], events: [] } }));
  await verified(page);
  await page.goto("/admin?onglet=console");
  await expect(page.getByRole("heading", { name: "Accès console" }).or(page.getByText("Appareils de la console")).first()).toBeVisible();
  await expect(page.getByText("C0FFEE")).toBeVisible();
  await expect(page.getByRole("button", { name: "Valider" })).toBeVisible();
});
