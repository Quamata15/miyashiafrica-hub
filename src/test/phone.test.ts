import { describe, expect, it } from "vitest";
import { isValidPhone, toInternational } from "@/components/auth/PhoneField";

describe("phone numbers", () => {
  it("builds the international format, without spaces or a leading 0", () => {
    expect(toInternational("228", "90 12 34 56")).toBe("+22890123456");
    expect(toInternational("33", "06 12 34 56 78")).toBe("+33612345678");
  });
  it("is empty until a number is typed", () => {
    expect(toInternational("228", "  ")).toBe("");
  });
  it("accepts complete numbers only", () => {
    expect(isValidPhone("+22890123456")).toBe(true);
    expect(isValidPhone("+2289")).toBe(false);
    expect(isValidPhone("22890123456")).toBe(false);
  });
});
