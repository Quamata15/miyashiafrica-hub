// A notification is a link: it opens the exact page of what it is about.
import { expect, mockSupabase, test, UID } from "./fixtures";

const DISPUTE = "55555555-5555-5555-5555-555555555555";

test("clicking a notification opens the page it talks about", async ({ page }) => {
  await mockSupabase(page, {
    signedIn: true,
    tables: {
      notifications: [{
        id: "n1", user_id: UID, type: "dispute", title: "Litige ouvert", message: "Un acheteur a ouvert un litige",
        data: { dispute_id: DISPUTE, link: `/disputes?litige=${DISPUTE}` }, is_read: false, created_at: new Date().toISOString(),
      }],
    },
  });
  await page.goto("/dashboard?onglet=notifications");
  const item = page.getByRole("link", { name: /Litige ouvert : ouvrir/ });
  await expect(item).toBeVisible({ timeout: 15_000 });
  await item.click();
  await expect(page).toHaveURL(new RegExp(`/disputes\\?litige=${DISPUTE}`));
});
