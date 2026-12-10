// Lot 16 · the quiz options shown in the app must match the answer keys checked by the database.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LESSONS } from "./academy";

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261219140000_lot16_commerce.sql"), "utf8");
const keys = Object.fromEntries([...sql.matchAll(/WHEN '([a-z-]+)' THEN ARRAY\[([\d, ]+)\]/g)].map((m) => [m[1], m[2].split(",").map((x) => Number(x.trim()))]));

describe("académie", () => {
  it("has a server key for every lesson, and every key has a lesson", () => {
    expect(Object.keys(keys).sort()).toEqual(LESSONS.map((l) => l.id).sort());
  });
  it.each(LESSONS.map((l) => [l.id, l] as const))("%s: 3 questions, each key points to an existing option", (id, l) => {
    expect(l.quiz).toHaveLength(keys[id].length);
    l.quiz.forEach((q, i) => expect(q.options[keys[id][i]]).toBeTruthy());
  });
  it("never teaches cash payment as the right answer", () => {
    LESSONS.forEach((l) => l.quiz.forEach((q, i) => expect(q.options[keys[l.id][i]]).not.toMatch(/je paie en espèces|acceptez|prenez l'argent/i)));
  });
});

import { vectorFromPixels } from "./visual";
import { bucket, pick } from "./experiments";
import { rate } from "./vitals";

describe("recherche par photo", () => {
  const img = (f: (x: number, y: number) => [number, number, number]) => {
    const px: number[] = [];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) px.push(...f(x, y), 255);
    return px;
  };
  it("gives 64 values between 0 and 1", () => {
    const v = vectorFromPixels(img(() => [200, 30, 30]));
    expect(v).toHaveLength(64);
    v.forEach((x) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); });
  });
  it("finds a similar photo closer than a different one", () => {
    const dist = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));
    const red = vectorFromPixels(img((x) => [200 + (x % 4), 30, 30]));
    const red2 = vectorFromPixels(img((x) => [190 + (x % 5), 35, 25]));
    const blue = vectorFromPixels(img(() => [20, 40, 220]));
    expect(dist(red, red2)).toBeLessThan(dist(red, blue));
  });
});

describe("tests A/B", () => {
  it("always gives the same variant to the same visitor", () => {
    const e = { variants: ["a", "b"], weights: [50, 50] };
    expect(pick(e, "session-1:x")).toBe(pick(e, "session-1:x"));
  });
  it("splits visitors roughly by the weights", () => {
    const e = { variants: ["a", "b"], weights: [80, 20] };
    const n = Array.from({ length: 4000 }, (_, i) => pick(e, `s${i}`)).filter((v) => v === "a").length;
    expect(n / 4000).toBeGreaterThan(0.72); expect(n / 4000).toBeLessThan(0.88);
    expect(bucket("x")).toBeLessThan(100);
  });
});

describe("web vitals", () => {
  it("rates with Google's thresholds", () => {
    expect(rate("LCP", 2400)).toBe("good"); expect(rate("LCP", 3000)).toBe("needs-improvement"); expect(rate("LCP", 5000)).toBe("poor");
    expect(rate("CLS", 0.05)).toBe("good"); expect(rate("INP", 600)).toBe("poor");
  });
});
