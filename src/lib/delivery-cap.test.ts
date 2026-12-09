import { describe, expect, it } from "vitest";
import { DEFAULT_TARIFFS, tariffPerKm, type Tariff } from "./delivery";

const moto = DEFAULT_TARIFFS.find((t) => t.vehicle === "moto")!;
// a grid where the cap is above the base price (admins can set one)
const capped: Tariff = { ...moto, per_km: 250, platform_per_km: 50, max_per_km: 550, max_platform_per_km: 150 };

describe("tariffPerKm (same rule as delivery_tariff in the database)", () => {
  it("moto: 550 F/km, 150 F for MIYASHI, day or night, in or out of town", () => {
    expect(tariffPerKm(moto)).toEqual({ rate: 550, share: 150, driver: 400 });
    expect(tariffPerKm(moto, 2, 85)).toEqual({ rate: 550, share: 150, driver: 400 });
  });
  it("raises the MIYASHI share in proportion up to the cap", () => {
    expect(tariffPerKm(capped)).toEqual({ rate: 250, share: 50, driver: 200 });
    const night = tariffPerKm(capped, 1, 50);
    expect(night.rate).toBe(375);
    expect(Math.round(night.share)).toBe(92);
    expect(tariffPerKm(capped, 2, 85)).toEqual({ rate: 550, share: 150, driver: 400 });
  });
});
