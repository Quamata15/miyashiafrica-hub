import { describe, expect, it } from "vitest";
import { fromPrice, serviceLabel, toLocalInput, vehicleName, type Vehicle } from "./mobility";

const v = (p: Partial<Vehicle>) => ({ price_per_hour: null, price_per_day: null, price_per_day_driver: null, ...p }) as Vehicle;

describe("mobility helpers", () => {
  it("shows the hourly price first, else the cheapest daily price", () => {
    expect(fromPrice(v({ price_per_hour: 5000, price_per_day: 30000 }))).toEqual({ amount: 5000, unit: "/ heure" });
    expect(fromPrice(v({ price_per_day: 30000, price_per_day_driver: 40000 }))).toEqual({ amount: 30000, unit: "/ jour" });
    expect(fromPrice(v({}))).toBeNull();
  });
  it("names the service", () => {
    expect(serviceLabel({ kind: "zem", service: "point_to_point" })).toBe("Zem");
    expect(serviceLabel({ kind: "car", service: "full_course" })).toBe("Voiture à disposition");
    expect(serviceLabel({ kind: "rental", service: "rental", with_driver: false, scope: "out_of_city" })).toBe("Location sans chauffeur · hors ville");
  });
  it("formats vehicles and local dates", () => {
    expect(vehicleName({ make: "Toyota", model: "Corolla", color: null })).toBe("Toyota Corolla");
    expect(toLocalInput(new Date(2026, 11, 9, 8, 5))).toBe("2026-12-09T08:05");
  });
});
