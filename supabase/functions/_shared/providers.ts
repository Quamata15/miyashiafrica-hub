// Payment providers besides FedaPay: CinetPay (UEMOA, Cameroon), Flutterwave (Ghana, Nigeria,
// Cameroon, Gabon), Semoa (Togo, waiting for its CashPay API documentation).
// A payment is never trusted from the browser or the notification alone: its status, amount
// and currency are always read back from the provider's API with our secret keys.
//
// Secrets: CINETPAY_API_KEY, CINETPAY_SITE_ID · FLW_SECRET_KEY, FLW_SECRET_HASH (webhook)
//          SEMOA_* (not wired yet)

export type Provider = "fedapay" | "cinetpay" | "flutterwave" | "semoa";
export type Verified = { status: "approved" | "failed" | "pending"; amount: number; currency: string; external?: string };
export type CreateArgs = { id: string; amount: number; currency: string; country: string; description: string;
  notifyUrl: string; returnUrl: string; customer: { firstname: string; lastname: string; email?: string; phone?: string } };

export function configured(p: Provider): boolean {
  const e = (k: string) => !!Deno.env.get(k);
  switch (p) {
    case "fedapay": return e("FEDAPAY_SECRET_KEY");
    case "cinetpay": return e("CINETPAY_API_KEY") && e("CINETPAY_SITE_ID");
    case "flutterwave": return e("FLW_SECRET_KEY");
    case "semoa": return false;   // CashPay endpoints are not public: wire them once Semoa sends the documentation
  }
}

export const CURRENCY_BY_COUNTRY: Record<string, string> = {
  TG: "XOF", BJ: "XOF", CI: "XOF", SN: "XOF", ML: "XOF", BF: "XOF", NE: "XOF", GW: "XOF",
  CM: "XAF", GA: "XAF", CG: "XAF", TD: "XAF", CF: "XAF", GQ: "XAF", GH: "GHS", NG: "NGN",
};

// ---------------------------------------------------------------- CinetPay
const CINETPAY = "https://api-checkout.cinetpay.com/v2";

async function cinetpayCreate(a: CreateArgs): Promise<string> {
  const res = await fetch(`${CINETPAY}/payment`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apikey: Deno.env.get("CINETPAY_API_KEY"), site_id: Deno.env.get("CINETPAY_SITE_ID"),
      transaction_id: a.id, amount: a.amount, currency: a.currency, description: a.description.slice(0, 120),
      notify_url: a.notifyUrl, return_url: a.returnUrl, channels: "ALL", lang: "fr",
      customer_name: a.customer.lastname, customer_surname: a.customer.firstname, customer_email: a.customer.email ?? "",
      customer_phone_number: a.customer.phone ?? "", customer_address: "-", customer_city: "-",
      customer_country: a.country, customer_state: a.country, customer_zip_code: "00000",
    }),
  });
  const data = await res.json().catch(() => null);
  const url = data?.data?.payment_url;
  if (!res.ok || !url) throw new Error(`cinetpay create: ${res.status} ${data?.code ?? ""} ${data?.message ?? ""}`);
  return url;
}

async function cinetpayVerify(id: string): Promise<Verified> {
  const res = await fetch(`${CINETPAY}/payment/check`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apikey: Deno.env.get("CINETPAY_API_KEY"), site_id: Deno.env.get("CINETPAY_SITE_ID"), transaction_id: id }),
  });
  const data = await res.json().catch(() => null);
  const d = data?.data ?? {};
  const st = String(d.status ?? "").toUpperCase();
  return {
    status: st === "ACCEPTED" ? "approved" : ["REFUSED", "CANCELED", "CANCELLED", "FAILED"].includes(st) ? "failed" : "pending",
    amount: Number(d.amount ?? 0), currency: String(d.currency ?? ""), external: d.operator_id ? String(d.operator_id) : undefined,
  };
}

// ---------------------------------------------------------------- Flutterwave
const FLW = "https://api.flutterwave.com/v3";
const flwHeaders = () => ({ Authorization: `Bearer ${Deno.env.get("FLW_SECRET_KEY")}`, "Content-Type": "application/json" });
const FLW_OPTIONS: Record<string, string> = {
  GHS: "mobilemoneyghana,card", NGN: "card,banktransfer,ussd", XAF: "mobilemoneyfranco,card", XOF: "mobilemoneyfranco,card",
};

async function flutterwaveCreate(a: CreateArgs): Promise<string> {
  const res = await fetch(`${FLW}/payments`, {
    method: "POST", headers: flwHeaders(),
    body: JSON.stringify({
      tx_ref: a.id, amount: a.amount, currency: a.currency, redirect_url: a.returnUrl,
      payment_options: FLW_OPTIONS[a.currency] ?? "card",
      customer: { email: a.customer.email || `client-${a.id.slice(0, 8)}@miyashi.africa`, phonenumber: a.customer.phone ?? "", name: `${a.customer.firstname} ${a.customer.lastname}`.trim() },
      customizations: { title: "MIYASHI", description: a.description.slice(0, 120) },
      meta: { country: a.country },
    }),
  });
  const data = await res.json().catch(() => null);
  const url = data?.data?.link;
  if (!res.ok || !url) throw new Error(`flutterwave create: ${res.status} ${data?.message ?? ""}`);
  return url;
}

async function flutterwaveVerify(id: string): Promise<Verified> {
  const res = await fetch(`${FLW}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(id)}`, { headers: flwHeaders() });
  const data = await res.json().catch(() => null);
  const d = data?.data ?? {};
  const st = String(d.status ?? "").toLowerCase();
  return {
    status: st === "successful" ? "approved" : ["failed", "cancelled"].includes(st) ? "failed" : "pending",
    amount: Number(d.amount ?? 0), currency: String(d.currency ?? ""), external: d.id ? String(d.id) : undefined,
  };
}

/** Flutterwave signs webhooks with the secret hash set in its dashboard (header verif-hash). */
export function flutterwaveHashOk(req: Request): boolean {
  const expected = Deno.env.get("FLW_SECRET_HASH");
  if (!expected) return false;  // no secret configured: refuse (the app re-check path still works)
  const given = req.headers.get("verif-hash") ?? "";
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** CinetPay signs notifications (header x-token, HMAC-SHA256 with the account secret key). */
export async function cinetpayTokenOk(req: Request, form: URLSearchParams): Promise<boolean> {
  const secret = Deno.env.get("CINETPAY_SECRET_KEY");
  if (!secret) return true;   // not configured: the status and amount are re-read from the API anyway
  const given = (req.headers.get("x-token") ?? "").toLowerCase();
  const fields = ["cpm_site_id", "cpm_trans_id", "cpm_trans_date", "cpm_amount", "cpm_currency", "signature", "payment_method",
    "cel_phone_num", "cpm_phone_prefixe", "cpm_language", "cpm_version", "cpm_payment_config", "cpm_page_action", "cpm_custom",
    "cpm_designation", "cpm_error_message"];
  const data = fields.map((f) => form.get(f) ?? "").join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  const expected = Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------- dispatch
export async function createPayment(p: Provider, a: CreateArgs): Promise<string> {
  if (p === "cinetpay") return cinetpayCreate(a);
  if (p === "flutterwave") return flutterwaveCreate(a);
  throw new Error(`${p} is not available`);
}

export async function verifyPayment(p: Provider, id: string): Promise<Verified> {
  if (p === "cinetpay") return cinetpayVerify(id);
  if (p === "flutterwave") return flutterwaveVerify(id);
  return { status: "pending", amount: 0, currency: "" };
}
