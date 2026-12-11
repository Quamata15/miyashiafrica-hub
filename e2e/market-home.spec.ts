// The market is the heart of MIYASHI: every sector on one screen, home of simple accounts, first in the menu.
// A simple account sees no publish button; a space holder sees only what its spaces allow.
import { expect, mockSupabase, test, UID } from "./fixtures";

const roles = (...r: string[]) => ({ user_roles: [{ role: "buyer", user_id: UID }, ...r.map((role) => ({ role, user_id: UID }))] });

test("the market hub lists every sector and its aisles", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/marche");
  await expect(page.getByRole("heading", { name: "Le marché", level: 1 })).toBeVisible();
  for (const s of ["Produits", "Restaurants et plats", "Zem, taxi et location", "Logements et terrains", "Services", "Emplois et missions", "Colis et livraison"])
    await expect(page.getByRole("link", { name: new RegExp(s) }).first()).toBeVisible();
  await page.getByRole("link", { name: "Chambres", exact: true }).first().click();
  await expect(page).toHaveURL(/\/immobilier\?types=room/);
});

test("a simple account lands on the market and has no publish button", async ({ page, isMobile }) => {
  await mockSupabase(page, { signedIn: true });
  await page.goto("/");
  await expect(page).toHaveURL(/\/marche$/);
  await expect(page.getByRole("link", { name: /^Publier$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Publier$/ })).toHaveCount(0);
  if (isMobile) {
    const bar = page.locator("[data-bottom-nav]");
    await expect(bar.getByRole("link", { name: "Mes achats" })).toBeVisible();
    await bar.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Tout le marché" })).toBeVisible();
  } else {
    // menu: the market first, « Plus » folded
    const nav = page.getByRole("navigation", { name: "Menu principal" }).first();
    await expect(nav.getByRole("link", { name: "Tout le marché" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Paramètres" })).toHaveCount(0);
    await nav.getByRole("button", { name: /Plus/ }).click();
    await expect(nav.getByRole("link", { name: "Paramètres" })).toBeVisible();
  }
});

test("a seller and restaurant owner publishes only what their spaces allow", async ({ page, isMobile }) => {
  test.skip(!isMobile, "bottom bar");
  await mockSupabase(page, { signedIn: true, tables: roles("seller", "restaurateur") });
  await page.goto("/marche");
  await page.locator("[data-bottom-nav]").getByRole("button", { name: "Publier" }).click();
  const sheet = page.getByRole("dialog", { name: "Publier" });
  await expect(sheet.getByRole("link", { name: /Un produit/ })).toBeVisible();
  await expect(sheet.getByRole("link", { name: /Un plat/ })).toBeVisible();
  await expect(sheet.getByRole("link", { name: /Une offre d'emploi/ })).toHaveCount(0);
  await expect(sheet.getByRole("link", { name: /Un bien/ })).toHaveCount(0);
});

test("a closed announcement comes back as a reminder", async ({ page, isMobile }) => {
  test.skip(isMobile, "run once");
  await mockSupabase(page, { signedIn: true, tables: { site_content: { value: { enabled: true, text: "Livraison offerte ce week-end", href: "/marche" } } } });
  await page.goto("/marche");
  await page.getByRole("button", { name: "Fermer l'annonce" }).click();
  await expect(page.getByText("Livraison offerte ce week-end")).toHaveCount(0);
  await page.goto("/dashboard?onglet=notifications");
  await expect(page.getByLabel("Rappels").getByText("Livraison offerte ce week-end")).toBeVisible();
});
