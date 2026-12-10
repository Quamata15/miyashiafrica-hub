import { describe, it, expect, vi, afterEach } from "vitest";
import { secError } from "./security";
import { pwnedCount } from "./password";
import { readDisplay, writeDisplay } from "./display";
import { pushCategory, shouldPush } from "./notifyPrefs";

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("secError", () => {
  it("splits the server security code from the message", () => {
    expect(secError({ message: "SEC_REAUTH|Confirmez votre identité" })).toEqual({ code: "SEC_REAUTH", text: "Confirmez votre identité" });
    expect(secError("APPROVAL_REQUIRED|Un second admin doit valider")).toEqual({ code: "APPROVAL_REQUIRED", text: "Un second admin doit valider" });
  });
  it("keeps ordinary errors as they are", () => {
    expect(secError(new Error("Solde insuffisant"))).toEqual({ code: "", text: "Solde insuffisant" });
    expect(secError(null)).toEqual({ code: "", text: "" });
  });
});

describe("pwnedCount", () => {
  // SHA-1("password") = 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
  it("sends only the 5-character hash prefix and reads the matching count", async () => {
    const fetchMock = vi.fn(async () => new Response("0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\r\n"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await pwnedCount("password")).toBe(9545824);
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url.endsWith("/range/5BAA6")).toBe(true);
    expect(new URL(url).pathname).toBe("/range/5BAA6");
  });
  it("never blocks sign-up when the service is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await pwnedCount("password")).toBe(0);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    expect(await pwnedCount("password")).toBe(0);
  });
});

describe("display preferences", () => {
  it("defaults to normal text with vibrations on and sounds off", () => {
    expect(readDisplay()).toEqual({ largeText: false, highContrast: false, haptics: true, sound: false });
  });
  it("persists and applies large text / high contrast on <html>", () => {
    writeDisplay({ largeText: true, highContrast: true });
    expect(document.documentElement.hasAttribute("data-large-text")).toBe(true);
    expect(document.documentElement.hasAttribute("data-high-contrast")).toBe(true);
    expect(readDisplay().largeText).toBe(true);
    writeDisplay({ largeText: false });
    expect(document.documentElement.hasAttribute("data-large-text")).toBe(false);
  });
});

describe("per-type device notifications", () => {
  it("maps notification types to settings switches", () => {
    expect(pushCategory("delivery")).toBe("push_order");
    expect(pushCategory("savings")).toBe("push_wallet");
    expect(pushCategory("security")).toBe("push_security");
    expect(pushCategory("inconnu")).toBeNull();
  });
  it("always shows security, makes promotions opt-in and respects switches", () => {
    expect(shouldPush("security", { push_security: false })).toBe(true);
    expect(shouldPush("promotion", {})).toBe(false);
    expect(shouldPush("promotion", { push_promo: true })).toBe(true);
    expect(shouldPush("order", {})).toBe(true);
    expect(shouldPush("order", { push_order: false })).toBe(false);
    expect(shouldPush("system", { push_order: false })).toBe(true);
  });
});
