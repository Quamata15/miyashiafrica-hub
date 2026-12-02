import { describe, expect, it } from "vitest";
import { linkify } from "@/lib/assistant";

describe("linkify", () => {
  it("turns in-app paths into links and keeps the text around them", () => {
    expect(linkify("Allez sur /expedier pour envoyer.")).toEqual([
      { t: "Allez sur " }, { t: "/expedier", href: "/expedier" }, { t: " pour envoyer." },
    ]);
  });
  it("makes links to MIYASHI relative and leaves other sites absolute", () => {
    const parts = linkify("Commander : https://miyashiafrica-hub.vercel.app/checkout?product=1 ou https://exemple.org.");
    expect(parts.filter((p) => p.href).map((p) => p.href)).toEqual(["/checkout?product=1", "https://exemple.org"]);
  });
  it("does not treat dates or fractions as paths", () => {
    expect(linkify("Livré le 12/03 vers 3/4 du trajet").every((p) => !p.href)).toBe(true);
  });
});
