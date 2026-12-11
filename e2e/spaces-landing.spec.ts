// Landing page (what you can do, the people coming to the market, the nine spaces, the composer, the page studio demo) and the header menus.
import { expect, mockSupabase, test } from "./fixtures";

test("the landing shows every universe and the nine spaces", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Que voulez-vous faire/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /se retrouvent au marché/ })).toBeVisible();
  for (const [name, href] of [["J'ai faim", "/restaurants"], ["Je me déplace", "/transport"], ["Je cherche un logement", "/immobilier"], ["J'envoie un colis", "/expedier"]])
    await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toHaveAttribute("href", href);
  // Said once: the old repeated bands are gone.
  await expect(page.getByRole("heading", { name: /Tout votre quotidien/ })).toHaveCount(0);
  const spaces = page.locator("#espaces");
  await spaces.scrollIntoViewIfNeeded();
  for (const s of ["Conducteur", "Restaurateur", "Immobilier", "Livreur", "Recruteur"]) await expect(spaces.getByText(s, { exact: true }).first()).toBeVisible();
});

test("the composer refuses a courier who is also a restaurant owner and caps at four spaces", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/#espaces");
  const spaces = page.locator("#espaces");
  await expect(spaces).toBeInViewport({ timeout: 10_000 });
  // Restaurateur and Vendeur are picked to start with: the courier space clashes with the restaurant.
  const courier = spaces.getByRole("button", { name: /^Livreur/ });
  await expect(courier).toBeDisabled();
  await expect(courier).toContainText("Incompatible avec Restaurateur");
  await spaces.getByRole("button", { name: /^Prestataire/ }).click();
  await spaces.getByRole("button", { name: /^Recruteur/ }).click();
  await expect(spaces.getByText("4/4 espaces pro")).toBeVisible();
  await expect(spaces.getByRole("button", { name: /^Conducteur/ })).toContainText("Maximum de 4 espaces");
});

test("the studio demo changes theme live", async ({ page }) => {
  await mockSupabase(page);
  await page.goto("/");
  const studio = page.getByRole("heading", { name: /Votre vitrine/ });
  await studio.scrollIntoViewIfNeeded();
  const bogolan = page.getByRole("radio", { name: /Bogolan/ });
  await bogolan.click();
  await expect(bogolan).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Chez Tantie Ama").first()).toBeVisible();
});

test("the header lists the universes and the spaces", async ({ page, isMobile }) => {
  test.skip(isMobile, "menus du haut sur ordinateur");
  await mockSupabase(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Univers" }).click();
  await expect(page.getByRole("menuitem", { name: /Restaurants/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Espaces" }).click();
  await expect(page.getByRole("menuitem", { name: /Conducteur/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Composer mon activité/ })).toHaveAttribute("href", "/#espaces");
});
