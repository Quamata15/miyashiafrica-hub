// Money journeys with no cash anywhere: pay at the door in the app, the parcel QR, the till QR and the courier offline.
// Runs on the desktop and phone projects. Supabase is mocked: nothing reaches the real database.
import { test, expect, mockSupabase, UID, SELLER, PRODUCT } from "./fixtures";

type Call = { rpc: string; body: unknown };
const ORDER = "44444444-4444-4444-4444-444444444444";
const DELIVERY = "55555555-5555-5555-5555-555555555555";
// 1x1 PNG: a real image the proof dialog can compress.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const scan = (over: Record<string, unknown> = {}) => ({
  found: true, role: "buyer", kind: "order", order_id: ORDER, payment_mode: "cod", app_due: 13500, status: "shipped",
  delivery_status: "picked_up", can_confirm: true, can_dispute: true, handover_code: "482913", ref: "MYS-4821", title: "Pagne wax 6 yards", quantity: 1, ...over,
});

test.describe("pay at the door, in the app", () => {
  test("the buyer pays the order and delivery from the wallet, then confirms", async ({ page }) => {
    const calls: Call[] = [];
    let paid = false;
    await mockSupabase(page, {
      signedIn: true, calls,
      rpc: {
        scan_parcel: () => scan({ app_due: paid ? 0 : 13500 }),
        order_app_due: () => ({ order: 12000, delivery: 1500, total: 13500, paid }),
        pay_order_in_app: () => { paid = true; return { paid: 13500 }; },
        confirm_parcel: { ok: true },
      },
    });
    await page.goto("/colis/tok-door");
    await expect(page.getByText(/À payer dans l'app : 13\s?500/)).toBeVisible();
    await expect(page.getByText(/Ne donnez jamais d'espèces au livreur/)).toBeVisible();
    await page.getByRole("button", { name: "Payer maintenant" }).click();
    await expect(page.getByText(/payés dans l'app\. Le livreur peut vous remettre le colis/)).toBeVisible();
    expect(calls.find((c) => c.rpc === "pay_order_in_app")?.body).toEqual({ p_order: ORDER });
    await expect(page.getByText(/À payer dans l'app/)).toHaveCount(0);

    await page.getByRole("button", { name: "Reçue, vérifiée et payée dans l'app" }).click();
    await expect(page.getByText(/l'avoir payé dans l'app/)).toBeVisible();
    await page.getByRole("button", { name: "Oui, je confirme" }).click();
    await expect(page.getByText("Commande reçue et validée ✅")).toBeVisible();
    expect(calls.find((c) => c.rpc === "confirm_parcel")?.body).toEqual({ p_token: "tok-door" });
    // Nowhere on the page is the buyer told to hand over cash.
    await expect(page.getByText(/payez en espèces|en liquide/i)).toHaveCount(0);
  });

  test("an empty wallet offers a top-up instead of cash", async ({ page }) => {
    await mockSupabase(page, {
      signedIn: true,
      rpc: {
        scan_parcel: scan(),
        order_app_due: { order: 12000, delivery: 1500, total: 13500, paid: false },
        pay_order_in_app: { __error: "SEC_FUNDS|Solde insuffisant : rechargez votre portefeuille." },
      },
    });
    await page.goto("/colis/tok-door");
    await page.getByRole("button", { name: "Payer maintenant" }).click();
    await expect(page.getByText("Solde insuffisant : rechargez votre portefeuille.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Recharger mon portefeuille" })).toHaveAttribute("href", "/wallet");
  });
});

test.describe("parcel QR scan", () => {
  test("a stranger who scans the QR is asked to sign in, nothing is paid", async ({ page }) => {
    const calls: Call[] = [];
    await mockSupabase(page, { calls, rpc: { scan_parcel: { found: true, role: "guest", kind: "order", ref: "MYS-4821", title: "Pagne wax 6 yards", status: "shipped" } } });
    await page.goto("/colis/tok-guest");
    await expect(page.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", `/auth?next=${encodeURIComponent("/colis/tok-guest")}`);
    expect(calls.map((c) => c.rpc)).not.toContain("pay_order_in_app");
    expect(calls.map((c) => c.rpc)).not.toContain("confirm_parcel");
  });

  test("an unknown QR says so", async ({ page }) => {
    await mockSupabase(page, { signedIn: true, rpc: { scan_parcel: { found: false } } });
    await page.goto("/colis/inconnu");
    await expect(page.getByRole("button", { name: "Payer maintenant" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Reçue, vérifiée/ })).toHaveCount(0);
  });
});

test.describe("till by QR", () => {
  test("the seller shows a QR, the sale is saved only once the app payment arrives", async ({ page }) => {
    const calls: Call[] = [];
    let polls = 0;
    await mockSupabase(page, {
      signedIn: true, calls,
      tables: { user_roles: [{ role: "buyer", user_id: UID }, { role: "seller", user_id: UID }] },
      rpc: {
        pos_summary: { total: 0, sales: 0, by_method: {}, online: 0, top: [] },
        till_find_payment: () => (++polls === 1 ? null : { ref: "pay-ref-1", amount: 24000, at: new Date().toISOString() }),
        pos_sale: { receipt_code: "R-7781", total: 24000 },
      },
    });
    await page.goto("/caisse");
    const tile = page.getByRole("button", { name: /Pagne wax 6 yards/ });
    await tile.click();
    await tile.click();
    await page.getByRole("button", { name: /Encaisser 24\s?000 F(CFA)? par QR/ }).click();
    const qr = page.getByRole("dialog").getByAltText("QR de paiement");
    await expect(qr).toBeVisible();
    await expect(qr).toHaveAttribute("src", /^data:image\/png/);

    // First check: nothing received yet, so no sale.
    await page.getByRole("button", { name: "J'ai reçu le paiement, vérifier" }).click();
    await expect(page.getByText(/Paiement pas encore reçu/)).toBeVisible();
    expect(calls.some((c) => c.rpc === "pos_sale")).toBe(false);

    await page.getByRole("button", { name: "J'ai reçu le paiement, vérifier" }).click();
    await expect(page.getByText("Vente enregistrée")).toBeVisible();
    await expect(page.getByText("R-7781")).toBeVisible();
    expect(calls.find((c) => c.rpc === "till_find_payment")?.body).toEqual({ p_amount: 24000 });
    expect(calls.find((c) => c.rpc === "pos_sale")?.body).toMatchObject({ p_payment: "app", p_payment_ref: "pay-ref-1", p_items: [expect.objectContaining({ qty: 2 })] });
  });

  test("without network the till refuses: the customer must pay in the app", async ({ page, context }) => {
    const calls: Call[] = [];
    await mockSupabase(page, {
      signedIn: true, calls,
      tables: { user_roles: [{ role: "buyer", user_id: UID }, { role: "seller", user_id: UID }] },
      rpc: { pos_summary: { total: 0, sales: 0, by_method: {}, online: 0, top: [] } },
    });
    await page.goto("/caisse");
    await page.getByRole("button", { name: /Pagne wax 6 yards/ }).click();
    await context.setOffline(true);
    await page.getByRole("button", { name: /Encaisser .* par QR/ }).click();
    await expect(page.getByText(/Pas de réseau : le client doit payer dans l'app/)).toBeVisible();
    await expect(page.getByAltText("QR de paiement")).toHaveCount(0);
    await context.setOffline(false);
    expect(calls.some((c) => c.rpc === "pos_sale")).toBe(false);
  });

  test("the customer scans the till QR and pays the pre-filled amount", async ({ page }) => {
    const calls: Call[] = [];
    await mockSupabase(page, {
      signedIn: true, calls,
      rpc: {
        merchant_card: { name: "Kossi", avatar: null, verified: true, shop: "Boutique Kossi" },
        trust_level: { level: 2, label: "Identité vérifiée", checks: {} },
        wallet_pay_merchant: { ref: "abcdef12-0000-0000-0000-000000000000", amount: 24000 },
      },
    });
    await page.goto(`/payer?m=${SELLER}&a=24000`);
    await expect(page.getByText("Boutique Kossi").first()).toBeVisible();
    await expect(page.getByLabel("Montant (FCFA)")).toHaveValue("24000");
    await page.getByRole("button", { name: /^Payer 24/ }).click();
    await expect(page.getByText(/24\s?000 F payés/)).toBeVisible();
    expect(calls.find((c) => c.rpc === "wallet_pay_merchant")?.body).toMatchObject({ p_merchant: SELLER, p_amount: 24000 });
  });
});

test.describe("courier offline", () => {
  // The service worker may take control (and reload once) at any moment; keep the page stable while cutting the network.
  test.use({ serviceWorkers: "block" });
  const driverTables = (paymentStatus: string) => ({
    user_roles: [{ role: "buyer", user_id: UID }, { role: "driver", user_id: UID }],
    driver_profiles: { user_id: UID, is_available: true, agent_code: "AG4821", photo_url: "https://example.test/p.jpg", vehicle_type: "moto", rating: 4.8, total_deliveries: 12 },
    delivery_requests: [{
      id: DELIVERY, order_id: ORDER, parcel_id: null, driver_id: UID, status: "picked_up", pickup_location: null, delivery_location: null,
      pickup_address: "Marché de Bè", delivery_address: "Tokoin, Lomé", distance_km: 4, total_delivery_price: 2200, cash_to_collect: 0, pickup_cash: 0,
      due_at: new Date(Date.now() + 40 * 60e3).toISOString(), km_travelled: 1.2, created_at: new Date().toISOString(),
    }],
    orders: [{ id: ORDER, payment_status: paymentStatus, product_id: PRODUCT }],
  });

  async function openProof(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext) {
    await page.goto("/dashboard?espace=livreur&onglet=vue");
    const delivered = page.getByRole("button", { name: "Livré" });
    await expect(delivered).toBeVisible();
    // The paid flag is cached while the network is still there.
    await page.waitForFunction((id) => localStorage.getItem(`miyashi-paid:${id}`) !== null, DELIVERY);
    await context.setOffline(true);
    await delivered.click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[type="file"]').setInputFiles({ name: "colis.png", mimeType: "image/png", buffer: PNG });
    await dialog.getByLabel(/Code de remise du client/).fill("482913");
    return dialog;
  }

  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 6.1319, longitude: 1.2228 });
  });

  test("an order not paid in the app cannot be handed over offline", async ({ page, context }) => {
    const calls: Call[] = [];
    await mockSupabase(page, { signedIn: true, calls, tables: driverTables("pending") });
    const dialog = await openProof(page, context);
    await dialog.getByRole("button", { name: "Confirmer la livraison" }).click();
    await expect(page.getByText(/Paiement dans l'app non confirmé : ne remettez pas le colis/)).toBeVisible();
    await context.setOffline(false);
    await page.waitForTimeout(500);
    expect(calls.some((c) => c.rpc === "submit_delivery_proof")).toBe(false);
  });

  test("a paid order is saved on the phone and sent when the network returns", async ({ page, context }) => {
    const calls: Call[] = [];
    await mockSupabase(page, { signedIn: true, calls, tables: driverTables("paid") });
    const dialog = await openProof(page, context);
    await dialog.getByRole("button", { name: "Confirmer la livraison" }).click();
    await expect(page.getByText(/Remise enregistrée dans le téléphone/)).toBeVisible({ timeout: 15000 });
    expect(calls.some((c) => c.rpc === "submit_delivery_proof")).toBe(false);
    await context.setOffline(false);
    await expect.poll(() => calls.find((c) => c.rpc === "submit_delivery_proof")?.body, { timeout: 15000 })
      .toMatchObject({ p_delivery_id: DELIVERY, p_code: "482913" });
  });
});
