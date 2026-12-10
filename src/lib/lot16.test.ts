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
