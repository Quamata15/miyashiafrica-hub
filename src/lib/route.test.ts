import { describe, expect, it } from "vitest";
import { instruction, kmBetween, nextStepIndex, valid } from "./route";

describe("in-app route helpers", () => {
  it("gives French instructions", () => {
    expect(instruction({ distance: 100, name: "Boulevard du 13 Janvier", maneuver: { type: "turn", modifier: "left", location: [1, 6] } })).toBe("Tournez à gauche sur Boulevard du 13 Janvier");
    expect(instruction({ distance: 0, maneuver: { type: "roundabout", exit: 2, location: [1, 6] } })).toBe("Au rond-point, prenez la 2e sortie");
    expect(instruction({ distance: 0, maneuver: { type: "arrive", location: [1, 6] } })).toBe("Vous êtes arrivé");
  });
  it("measures distances and validates points", () => {
    expect(Math.round(kmBetween({ lat: 6.1319, lng: 1.2228 }, { lat: 6.1725, lng: 1.2140 }))).toBe(5);
    expect(valid({ lat: 91, lng: 0 })).toBe(false);
    expect(valid({ lat: 6, lng: 1 })).toBe(true);
  });
  it("picks the next maneuver ahead", () => {
    const steps = [{ text: "a", km: 1, at: { lat: 6, lng: 1 } }, { text: "b", km: 1, at: { lat: 6.01, lng: 1 } }];
    expect(nextStepIndex(steps, { lat: 6.0001, lng: 1 })).toBe(1);
    expect(nextStepIndex(steps, { lat: 6.009, lng: 1 })).toBe(1);
  });
});
