// Lot 16 · tests de régression visuelle : capture des pages clés (API simulée, animations coupées) comparée
// à la référence enregistrée. Lancer : npm run test:visual (mettre à jour la référence : -- --update-snapshots).
// Désactivé par défaut car le rendu des polices change d'une machine à l'autre.
import { expect, mockSupabase, test } from "./fixtures";

test.skip(!process.env.PW_VISUAL, "tests visuels : lancer avec PW_VISUAL=1");

const PAGES: [string, string][] = [
  ["accueil", "/"],
  ["connexion", "/auth"],
  ["academie", "/academie"],
  ["registre-donnees", "/donnees/registre"],
  ["page-introuvable", "/cette-page-n-existe-pas"],
];

for (const [name, path] of PAGES) {
  test(`aspect de la page ${name}`, async ({ page }) => {
    await mockSupabase(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
    await expect(page).toHaveScreenshot(`${name}.png`, { animations: "disabled", maxDiffPixelRatio: 0.03, mask: [page.locator("img[src^='https://images.unsplash.com']")] });
  });
}
