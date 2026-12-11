// Restaurants: the directory with today's specials, ordering at a table from the QR code (paid at the end, in the app), and the kitchen screen.
// Runs on the desktop and phone projects. Supabase is mocked: nothing reaches the real database.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test, expect, mockSupabase } from "./fixtures";

type Call = { rpc: string; body: unknown };
const PLACE = "66666666-6666-6666-6666-666666666666";
const ORDER = "77777777-7777-7777-7777-777777777777";

const card = {
  id: PLACE, slug: "chez-tantie-ama", name: "Chez Tantie Ama", kind: "maquis", cuisines: ["Togolaise", "Grillades"], city: "Lomé", district: "Bè", country: "TG",
  logo_url: null, cover_url: null, rating: 4.6, reviews_count: 12, price_level: 1, modes: ["sur_place", "emporter", "livraison"], is_open: true, prep_minutes: 20,
  halal: false, hygiene_verified: true, loyalty_every: 10, orders_count: 40, takes_reservations: true, does_catering: false, min_price: 1500, specials_today: 1,
  distance_km: null, delivery_radius_km: 6, lat: 6.13, lng: 1.22,
};
const item = (id: string, name: string, price: number) => ({ id, category_id: "c1", name, description: null, photo_url: null, price, options: [], tags: ["maison"],
  allergens: [], spicy: 1, prep_minutes: null, on_now: true, available_days: null, available_from: null, available_to: null, left_today: null });
const detail = {
  ...card, status: "published", description: "Le meilleur poisson braisé de Bè", address: "Bè Kpota", landmark: null, photos: [], opening_hours: { "0": [["08:00", "23:00"]] },
  min_order: 0, accepts_preorder: true, allow_pay_later: true, vehicle: "moto", wifi: false, parking: false, air_conditioned: false, terrace: true, tables_count: 8,
  reservation_deposit: 0, loyalty_value: 1000, paused: false, closed_until: null, closed_note: null, busy: false, today: "2026-12-11", local_time: "12:30",
  categories: [{ id: "c1", name: "Plats" }], items: [item("i1", "Poisson braisé, attiéké", 3500), item("i2", "Riz sauce arachide", 1500)],
  specials: [], week_plan: [], passes: [], reviews: [],
  me: { following: false, loyalty: null, passes: [], deposit_credit: 0, can_manage: false },
};
const special = { id: "s1", name: "Foutou sauce graine", description: null, photo_url: null, price: 2000, old_price: 2500, kind: "plat_du_jour", left: 8,
  available_from: null, available_to: null, distance_km: null,
  place: { id: PLACE, slug: "chez-tantie-ama", name: "Chez Tantie Ama", city: "Lomé", district: "Bè", is_open: true, modes: ["sur_place"], logo_url: null } };
const order = { id: ORDER, ref: "R-4821", place_id: PLACE, customer_id: "11111111-1111-1111-1111-111111111111", mode: "sur_place", table_label: "3", scheduled_for: null,
  status: "placed", payment_status: "due", items: [{ item_id: "i1", special_id: null, name: "Poisson braisé, attiéké", qty: 2, unit_price: 3500, options: [], note: null }],
  subtotal: 7000, reward_discount: 0, deposit_discount: 0, pass_value: 0, delivery_fee: 0, total_paid: 0, note: null, delivery_address: null, delivery_instructions: null,
  eta: null, accepted_at: null, ready_at: null, completed_at: null, cancelled_at: null, cancel_reason: null, created_at: new Date().toISOString(), parcel_id: null, delivery_id: null };

test("the directory shows restaurants and today's specials", async ({ page }) => {
  await mockSupabase(page, { rpc: { food_search: [card], food_specials_today: [special] } });
  await page.goto("/restaurants");
  await expect(page.getByRole("heading", { name: "Restaurants et maquis" })).toBeVisible();
  await expect(page.getByText("Foutou sauce graine")).toBeVisible();
  await expect(page.locator('a[href="/restaurant/chez-tantie-ama"]').first()).toBeVisible();
  await expect(page.getByText(/jamais en espèces/).first()).toBeVisible();
});

test("a customer at table 3 orders and chooses to pay at the end, in the app", async ({ page }) => {
  const calls: Call[] = [];
  await mockSupabase(page, {
    signedIn: true, calls,
    rpc: {
      food_place_public: detail,
      food_quote: { lines: [], subtotal: 7000, prep: 20, delivery_fee: 0, delivery: null, min_order: 0, prep_minutes: 20, out_of_range: false, radius_km: 6 },
      food_place_order: { order_id: ORDER, ref: "R-4821", paid: 0, due: 7000, payment_status: "due" },
      food_my_space: { orders: [{ ...order, place: { name: "Chez Tantie Ama", slug: "chez-tantie-ama", logo_url: null }, reviewed: false, delivery_code: null, track_token: null, courier: null, due_now: 7000 }],
        reservations: [], passes: [], catering: [], loyalty: [], follows: [] },
    },
  });
  await page.goto("/restaurant/chez-tantie-ama?table=3");
  await expect(page.getByText(/Vous êtes à la table/)).toBeVisible();
  const dish = page.getByRole("button", { name: /Poisson braisé, attiéké/ });
  await dish.click();
  await dish.click();
  const mobile = (page.viewportSize()?.width ?? 1280) < 1024;
  if (mobile) await page.getByRole("button", { name: /Commander/ }).last().click();
  const box = mobile ? page.getByRole("dialog") : page.locator("aside");
  await box.getByText("Payer à la fin du repas").click();
  const send = box.getByRole("button", { name: /Envoyer à la cuisine/ });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page).toHaveURL(/\/restaurants\/commandes\?commande=/);
  const body = calls.find((c) => c.rpc === "food_place_order")?.body as { p: Record<string, unknown> };
  expect(body.p).toMatchObject({ place_id: PLACE, mode: "sur_place", table: "3", pay_later: true, items: [{ item_id: "i1", qty: 2 }] });
  await expect(page.getByText("R-4821").first()).toBeVisible();
});

test("the kitchen screen shows a new order and accepts it", async ({ page }) => {
  const calls: Call[] = [];
  let status = "placed";
  await mockSupabase(page, {
    signedIn: true, calls,
    rpc: {
      food_manager_space: { place: { id: PLACE, name: "Chez Tantie Ama" }, places: [{ id: PLACE, name: "Chez Tantie Ama" }] },
      food_kitchen: () => ({ now: new Date().toISOString(), is_open: true, paused: false, prep_now: 20, busy: false,
        orders: [{ ...order, status, customer: "Kossi", courier: null }], done_today: [], bookings_today: [] }),
      food_update_order: () => { status = "accepted"; return { ok: true }; },
    },
  });
  await page.goto("/restaurants/cuisine");
  const fresh = page.getByRole("region", { name: "Nouvelles" });
  await expect(fresh.getByText("🍽️ Table 3")).toBeVisible();
  await expect(fresh.getByText(/Poisson braisé/)).toBeVisible();
  await fresh.getByRole("button", { name: "Accepter" }).click();
  await expect(page.getByRole("region", { name: "En cuisine" }).getByText("🍽️ Table 3")).toBeVisible();
  expect(calls.find((c) => c.rpc === "food_update_order")?.body).toMatchObject({ p_order: ORDER, p_action: "accept" });
});

test("the restaurant pages have no serious accessibility violations", async ({ page, isMobile }) => {
  test.skip(isMobile, "run once");
  const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
  await mockSupabase(page, { rpc: { food_search: [card], food_specials_today: [special], food_place_public: detail } });
  for (const path of ["/restaurants", "/restaurant/chez-tantie-ama"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.addScriptTag({ content: axe });
    const violations = await page.evaluate(async () =>
      (await (window as unknown as { axe: { run: (d: Document, o: unknown) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] })).violations
        .filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`));
    expect(violations, path).toEqual([]);
  }
});

test("the owner's custom page: theme, announcement, story first and reviews hidden", async ({ page }) => {
  const custom = { ...detail, reviews: [{ id: "r1", rating: 5, comment: "Excellent", created_at: "2026-12-01", author: "Kofi", photos: [] }],
    page: { theme: "bogolan", hero: "split", announcement: "Poisson braisé offert le vendredi", story: "Depuis 1998, la famille grille au feu de bois.",
      sections: ["story", "menu"], hidden: ["reviews"], featured: ["i1"] } };
  await mockSupabase(page, { rpc: { food_place_public: custom } });
  await page.goto("/restaurant/chez-tantie-ama");
  await expect(page.getByRole("heading", { level: 1, name: "Chez Tantie Ama" })).toBeVisible();
  await expect(page.getByRole("note").first()).toContainText("Poisson braisé offert le vendredi");
  const story = page.getByRole("region", { name: "Notre histoire" });
  await expect(story).toContainText("feu de bois");
  await expect(page.getByRole("region", { name: "Nos plats signature" })).toContainText("Poisson braisé, attiéké");
  await expect(page.getByRole("region", { name: "Avis" })).toHaveCount(0);
  const order = await page.locator("section[aria-label]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(order.indexOf("Notre histoire")).toBeLessThan(order.indexOf("La carte"));
});
