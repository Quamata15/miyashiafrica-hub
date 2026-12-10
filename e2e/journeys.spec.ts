// Journeys added with lot 15: QR merchant payment, trust page, display options, passkey sign-in, status incidents.
import { test, expect, mockSupabase, SELLER } from "./fixtures";

test("buyer pays a merchant by QR from the wallet", async ({ page }) => {
  const calls: { rpc: string; body: unknown }[] = [];
  await mockSupabase(page, {
    signedIn: true, calls,
    rpc: {
      merchant_card: { name: "Kossi", avatar: null, verified: true, shop: "Boutique Kossi" },
      trust_level: { level: 2, label: "Identité vérifiée", checks: {} },
      wallet_pay_merchant: { ref: "abcdef12-0000-0000-0000-000000000000", amount: 2500 },
    },
  });
  await page.goto(`/payer?m=${SELLER}`);
  await expect(page.getByText("Boutique Kossi").first()).toBeVisible();
  await expect(page.getByText(/Vérifiez que ce nom correspond/)).toBeVisible();
  await page.getByLabel("Montant (FCFA)").fill("2500");
  await page.getByRole("button", { name: /^Payer 2/ }).click();
  await expect(page.getByText(/2\s?500 F payés/)).toBeVisible();
  const pay = calls.find((c) => c.rpc === "wallet_pay_merchant");
  expect(pay?.body).toMatchObject({ p_merchant: SELLER, p_amount: 2500 });
});

test("an invalid QR is refused without calling the payment", async ({ page }) => {
  const calls: { rpc: string; body: unknown }[] = [];
  await mockSupabase(page, { signedIn: true, calls });
  await page.goto("/payer?m=pas-un-code");
  await expect(page.getByText("QR code invalide.")).toBeVisible();
  expect(calls.some((c) => c.rpc === "wallet_pay_merchant")).toBe(false);
});

test("trust page explains protections", async ({ page }) => {
  await mockSupabase(page, { rpc: { support_response_stats: { median_minutes: 42, answered_24h_pct: 95 } } });
  await page.goto("/confiance");
  await expect(page.getByRole("heading", { name: "Confiance et sécurité" })).toBeVisible();
});

test("large text and high contrast survive a reload", async ({ page }) => {
  await mockSupabase(page);
  await page.addInitScript(() => localStorage.setItem("miyashi_display", JSON.stringify({ largeText: true, highContrast: true })));
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-large-text", "");
  await expect(html).toHaveAttribute("data-high-contrast", "");
});

test("sign-in offers a passkey", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/auth");
  await expect(page.getByRole("button", { name: /clé d'accès/ })).toBeVisible();
});

test("status page lists recent incidents", async ({ page }) => {
  await mockSupabase(page, {
    tables: { status_incidents: [{ id: "i1", title: "Lenteurs paiement mobile", message: "Opérateur ralenti", severity: "minor", started_at: new Date(Date.now() - 3600e3).toISOString(), resolved_at: new Date().toISOString() }] },
  });
  await page.goto("/status");
  await expect(page.getByText("Lenteurs paiement mobile")).toBeVisible();
  await expect(page.getByText("Résolu")).toBeVisible();
});
