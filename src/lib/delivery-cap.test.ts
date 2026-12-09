import { describe, expect, it } from "vitest";
import { DEFAULT_TARIFFS, tariffPerKm } from "./delivery";

const moto = DEFAULT_TARIFFS.find((t) => t.vehicle === "moto")!;

describe("tariffPerKm (same rule as delivery_tariff in the database)", () => {
  it("keeps the base price by day in town", () => {
    expect(tariffPerKm(moto)).toEqual({ rate: 250, share: 50, driver: 200 });
  });
  it("raises the MIYASHI share in proportion up to the cap", () => {
    const night = tariffPerKm(moto, 1, 50);
    expect(night.rate).toBe(375);
    expect(Math.round(night.share)).toBe(92);
  });
  it("never goes above 550 F/km for a moto, with 150 F for MIYASHI", () => {
    expect(tariffPerKm(moto, 2, 85)).toEqual({ rate: 550, share: 150, driver: 400 });
  });
});
