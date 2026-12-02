import { describe, expect, it } from "vitest";
import { scanTarget } from "@/components/shipping/DriverQRScanner";

describe("scanTarget", () => {
  const tok = "39b8be0c9a2e16b7f84396652125c3c0";
  it("opens the parcel page from a link, a bare token or an upper-case token", () => {
    expect(scanTarget(`https://miyashiafrica-hub.vercel.app/colis/${tok}`)).toBe(`/colis/${tok}`);
    expect(scanTarget(`  ${tok.toUpperCase()} `)).toBe(`/colis/${tok}`);
    expect(scanTarget(`http://192.168.1.5:4173/colis/${tok}?utm=x`)).toBe(`/colis/${tok}`);
  });
  it("opens the other MIYASHI QR codes at their own page", () => {
    expect(scanTarget("https://miyashiafrica-hub.vercel.app/livreur/AB12CD")).toBe("/livreur/AB12CD");
    expect(scanTarget("https://miyashiafrica-hub.vercel.app/suivi/abc123/")).toBe("/suivi/abc123");
  });
  it("never builds a broken link from another QR code", () => {
    expect(scanTarget("WIFI:S:maison;T:WPA;P:secret;;")).toBeNull();
    expect(scanTarget("https://example.com/promo")).toBeNull();
  });
});
