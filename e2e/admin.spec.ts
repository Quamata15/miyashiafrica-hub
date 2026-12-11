// Admin account whose session has not yet passed the 2FA code (aal1): the database refuses admin rights,
// but the "Administration" link stays visible and /admin asks for the code instead of refusing access.
// Supabase is mocked: nothing reaches the real database.
import { test, expect, mockSupabase, UID } from "./fixtures";

const admin = {
  signedIn: true,
  tables: { user_roles: [{ role: "buyer", user_id: UID }, { role: "admin", user_id: UID }] },
  rpc: { get_space_options: { is_admin: false, limit: 3, used: 0, roles: [] }, verify_admin_access: false, my_staff_teams: ["admin"] },
};

test("the admin link is shown to an admin before the 2FA code", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "the side menu is folded on phones");
  await mockSupabase(page, admin);
  await page.goto("/dashboard");
  await expect(page.locator('a[href="/admin"]').first()).toBeVisible();
});

test("/admin asks for the 2FA step instead of refusing access", async ({ page }) => {
  await mockSupabase(page, admin);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Vérification en deux étapes" })).toBeVisible();
  await expect(page.getByText("Accès refusé")).toHaveCount(0);
});
