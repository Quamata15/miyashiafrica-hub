// The edge-function FedaPay helper, tested without any key: environment choice, readiness, signature check.
import { afterEach, describe, expect, it } from "vitest";

const env: Record<string, string> = {};
(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => env[k] } };
const f = await import("./fedapay");

const sign = async (secret: string, payload: string, t: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  return `t=${t},s=${Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

afterEach(() => { for (const k of Object.keys(env)) delete env[k]; });

describe("FedaPay environment", () => {
  it("without a key: sandbox, nothing configured", () => {
    expect(f.fedapayEnv()).toBe("sandbox");
    expect(f.fedapayReadiness()).toMatchObject({ key_set: false, key_kind: "none", webhook_secret_set: false });
  });
  it("a sandbox key never reaches the live API, even with FEDAPAY_ENV=live", () => {
    env.FEDAPAY_SECRET_KEY = "sk_sandbox_x"; env.FEDAPAY_ENV = "live";
    expect(f.fedapayEnv()).toBe("sandbox");
    expect(f.fedapayBase()).toBe("https://sandbox-api.fedapay.com/v1");
  });
  it("a live key selects the live API", () => {
    env.FEDAPAY_SECRET_KEY = "sk_live_x";
    expect(f.fedapayEnv()).toBe("live");
    expect(f.fedapayBase()).toBe("https://api.fedapay.com/v1");
    expect(f.fedapayReadiness().key_kind).toBe("live");
  });
  it("a call without key fails before any network request", async () => {
    await expect(f.fedapay("/transactions")).rejects.toThrow(/FEDAPAY_SECRET_KEY/);
  });
});

describe("FedaPay webhook signature", () => {
  const body = JSON.stringify({ entity: { id: 42 } });
  it("accepts a fresh, correct signature", async () => {
    expect(await f.verifyFedapaySignature(body, await sign("whsec", body, Math.floor(Date.now() / 1000)), "whsec")).toBe(true);
  });
  it("rejects a wrong secret, a changed body, an old timestamp and a missing header", async () => {
    const now = Math.floor(Date.now() / 1000);
    expect(await f.verifyFedapaySignature(body, await sign("other", body, now), "whsec")).toBe(false);
    expect(await f.verifyFedapaySignature(body.replace("42", "43"), await sign("whsec", body, now), "whsec")).toBe(false);
    expect(await f.verifyFedapaySignature(body, await sign("whsec", body, now - 600), "whsec")).toBe(false);
    expect(await f.verifyFedapaySignature(body, null, "whsec")).toBe(false);
  });
  it("unwraps FedaPay's single-object envelope", () => {
    expect(f.unwrapTransaction({ "v1/transaction": { id: 7 } })).toEqual({ id: 7 });
    expect(f.unwrapTransaction({ id: 8 })).toEqual({ id: 8 });
  });
});
