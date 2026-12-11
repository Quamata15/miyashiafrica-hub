// Without the Immobilier, Restaurateur or Conducteur space an account only browses: the offer and publish buttons give way to "activate the space".
import { expect, mockSupabase, test, UID } from "./fixtures";

const tables = (role: string) => ({ user_roles: [{ role: "buyer", user_id: UID }, ...(role ? [{ role, user_id: UID }] : [])] });

test("a buyer browses real estate but cannot publish", async ({ page }) => {
  await mockSupabase(page, { signedIn: true, rpc: { re_search: { items: [], total: 0, cities: [] } } });
  await page.goto("/immobilier");
  // a simple account sees no offer button at all: it adds a space first from « Gérer mes espaces »
  await expect(page.getByRole("heading", { name: "Immobilier" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Proposer un bien/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Publier une annonce/ })).toHaveCount(0);
  await page.goto("/transport/chauffeur");
  await expect(page.getByRole("heading", { name: /Réservé à l'espace Conducteur/ })).toBeVisible();
});

test("a visitor discovers the offer button", async ({ page }) => {
  await mockSupabase(page, { rpc: { re_search: { items: [], total: 0, cities: [] } } });
  await page.goto("/immobilier");
  await expect(page.getByRole("link", { name: /Proposer un bien/ })).toBeVisible();
});

test("an Immobilier account sees the publish button", async ({ page }) => {
  await mockSupabase(page, { signedIn: true, rpc: { re_search: { items: [], total: 0, cities: [] } }, tables: tables("immobilier") });
  await page.goto("/immobilier");
  await expect(page.getByRole("link", { name: /Publier une annonce/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Propriétaire \/ agence/ })).toBeVisible();
});
