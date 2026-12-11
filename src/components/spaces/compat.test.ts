import { describe, it, expect } from "vitest";
import { relation, checkCombo, addable, PRO_ROLES, KNOWN_CONFLICTS, SYNERGIES } from "./compat";

describe("space compatibility", () => {
  it("knows conflicts both ways", () => {
    expect(relation("restaurateur", "freelance")).toBe("conflict");
    expect(relation("freelance", "restaurateur")).toBe("conflict");
    expect(relation("restaurateur", "driver")).toBe("conflict");
    expect(relation("seller", "driver")).toBe("conflict");
    expect(relation("employer", "freelance")).toBe("conflict");
  });
  it("flags synergies and neutral pairs", () => {
    expect(relation("driver", "chauffeur")).toBe("synergy");
    expect(relation("immobilier", "chauffeur")).toBe("ok");
    expect(relation("seller", "seller")).toBe("same");
  });
  it("checks a combination against conflicts and the limit of 4", () => {
    expect(checkCombo(["restaurateur", "seller", "provider", "employer"]).ok).toBe(true);
    expect(checkCombo(["restaurateur", "seller", "provider", "employer"]).bonus.length).toBeGreaterThanOrEqual(3);
    expect(checkCombo(["restaurateur", "freelance"]).clashes).toHaveLength(1);
    expect(checkCombo(["seller", "provider", "employer", "chauffeur", "immobilier"]).overLimit).toBe(true);
  });
  it("lists what can still be added", () => {
    expect(addable(["restaurateur"])).not.toContain("freelance");
    expect(addable(["restaurateur"])).not.toContain("driver");
    expect(addable(["seller", "provider", "employer", "chauffeur"])).toEqual([]);
  });
  it("never marks a forbidden pair as a synergy", () => {
    for (const s of SYNERGIES) expect(KNOWN_CONFLICTS.some((c) => (c.a === s.a && c.b === s.b) || (c.a === s.b && c.b === s.a))).toBe(false);
    expect(PRO_ROLES).toHaveLength(8);
  });
});
