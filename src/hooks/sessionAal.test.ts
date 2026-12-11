import { describe, it, expect } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { sessionAal } from "./useAuth";

const tok = (p: object) => `x.${btoa(JSON.stringify(p)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.y`;
const s = (p: object) => ({ access_token: tok(p) }) as unknown as Session;

describe("sessionAal", () => {
  it("reads the level from the access token", () => {
    expect(sessionAal(s({ aal: "aal2" }))).toBe("aal2");
    expect(sessionAal(s({ aal: "aal1", sub: "é?>>" }))).toBe("aal1");
  });
  it("falls back to aal1", () => {
    expect(sessionAal(null)).toBe("aal1");
    expect(sessionAal(s({}))).toBe("aal1");
    expect(sessionAal({ access_token: "garbage" } as Session)).toBe("aal1");
  });
});
