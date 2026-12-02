import { describe, expect, it } from "vitest";
import { agentCodeOf, mapsRoute } from "../delivery";

describe("agentCodeOf", () => {
  it("keeps the 6-character code from a badge number, a link or a typed code", () => {
    expect(agentCodeOf("MYS-DRV-1a2b3c")).toBe("1A2B3C");
    expect(agentCodeOf("https://miyashi.africa/livreur/K7P2QX")).toBe("K7P2QX");
    expect(agentCodeOf(" k7p 2qx ")).toBe("K7P2QX");
  });
});

describe("mapsRoute", () => {
  it("routes from the current position to the pickup, then the delivery", () => {
    const url = mapsRoute({ lat: 6.2, lng: 1.2 }, null, { lat: 6.13, lng: 1.24 })!;
    expect(url).toContain("destination=6.2,1.2");
    expect(url).toContain("waypoints=6.13,1.24");
    expect(url).not.toContain("origin=");
  });
  it("falls back to the address when the point is only approximate", () => {
    expect(mapsRoute({ lat: 6.1, lng: 1.2, approx: true }, "Bè, Lomé")).toContain("destination=B%C3%A8%2C%20Lom%C3%A9");
    expect(mapsRoute(null, null)).toBeNull();
  });
});
