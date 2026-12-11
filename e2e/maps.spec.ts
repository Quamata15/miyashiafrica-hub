import { test, expect, mockSupabase } from "./fixtures";
test("parcel tracking map renders with react-leaflet", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.route(/tile\.openstreetmap|basemaps|tile/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.alloc(0) }));
  await mockSupabase(page, { rpc: { track_parcel: { found: true, ref: "P-1", status: "picked_up", driver: { lat: 6.13, lng: 1.22 }, destination: { lat: 6.15, lng: 1.25 }, distance_km: 3, eta_min: 9, steps: [] } } });
  await page.goto("/suivi/tok");
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.locator(".leaflet-marker-icon")).toHaveCount(2);
  expect(errors.filter((e) => !/Failed to load resource|tile/i.test(e))).toEqual([]);
});
