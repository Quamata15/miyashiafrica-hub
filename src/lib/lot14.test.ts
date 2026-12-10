import { describe, it, expect, afterEach } from "vitest";
import { csvCell, toCsv, esc } from "./exporting";
import { pollMs, saver } from "./net";
import { daysIn } from "./mobility";
import { EN_MORE } from "./i18n-more";

describe("exporting", () => {
  it("neutralises spreadsheet formulas in text cells", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("+33")).toBe(`"'+33"`);
    expect(csvCell("@cmd")).toBe(`"'@cmd"`);
  });
  it("keeps negative numbers as numbers", () => {
    expect(csvCell(-500)).toBe(`"-500"`);
  });
  it("escapes quotes and joins with ;", () => {
    expect(toCsv(["a", "b"], [['say "hi"', 2]])).toBe(`"a";"b"\r\n"say ""hi""";"2"`);
  });
  it("escapes HTML", () => {
    expect(esc(`<b a="1">&'`)).toBe("&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
  });
});

describe("net", () => {
  afterEach(() => document.documentElement.removeAttribute("data-saver"));
  it("doubles polling in data saver mode", () => {
    expect(saver()).toBe(false);
    expect(pollMs(15000)).toBe(15000);
    document.documentElement.setAttribute("data-saver", "");
    expect(saver()).toBe(true);
    expect(pollMs(15000)).toBe(30000);
  });
});

describe("mobility.daysIn", () => {
  it("counts both ends", () => {
    expect(daysIn("2026-12-01", "2026-12-01")).toBe(1);
    expect(daysIn("2026-12-01", "2026-12-10")).toBe(10);
    expect(daysIn("2026-12-28", "2027-01-31")).toBe(35);
  });
});

describe("i18n-more", () => {
  it("has non-empty English for every key", () => {
    const empty = Object.entries(EN_MORE).filter(([, v]) => !v.trim());
    expect(empty).toEqual([]);
    expect(EN_MORE["Mes trajets"]).toBe("My trips");
  });
});
