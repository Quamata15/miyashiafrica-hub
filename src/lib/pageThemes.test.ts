import { describe, expect, it } from "vitest";
import { hasContact, sectionOrder, themeVars, THEME_KEYS } from "./pageThemes";

describe("page studio helpers", () => {
  const defaults = ["specials", "signature", "menu", "story"];
  it("keeps the chosen order, adds new sections at the end and drops hidden ones", () => {
    expect(sectionOrder({ sections: ["menu", "specials"], hidden: ["story"] }, defaults)).toEqual(["menu", "specials", "signature"]);
    expect(sectionOrder(null, defaults)).toEqual(defaults);
    expect(sectionOrder({ sections: ["unknown", "story"] }, defaults)).toEqual(["story", "specials", "signature", "menu"]);
  });
  it("spots contact details like the server does", () => {
    for (const t of ["Appelez le 90 12 34 56", "ecrivez a chef@resto.tg", "www.monresto.com", "WhatsApp au bureau"]) expect(hasContact(t)).toBe(true);
    for (const t of ["Poisson braisé à 2 500 F", "Ouvert depuis 1998", "Livraison offerte dès 10 000 F"]) expect(hasContact(t)).toBe(false);
  });
  it("themes only override the brand tokens", () => {
    expect(themeVars({ theme: "miyashi" })).toEqual({});
    for (const k of THEME_KEYS.filter((t) => t !== "miyashi")) expect(Object.keys(themeVars({ theme: k }))).toContain("--primary");
  });
});
