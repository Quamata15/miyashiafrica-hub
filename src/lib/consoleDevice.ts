// Admin console device token. Created only when someone opens /admin, kept in this browser, and sent as the
// x-miyashi-device header to the database and to the admin functions. The database only keeps its sha256
// and grants team rights to a device approved by the primary admin.
export const CONSOLE_DEVICE_KEY = "miyashi_console_device";
export const CONSOLE_DEVICE_HEADER = "x-miyashi-device";
const TOKEN = /^[0-9a-f]{64}$/;
// Endpoints that accept the header (their CORS allows it): the database, file storage and the admin functions.
const TARGETS = /\/(rest\/v1|storage\/v1)\/|\/functions\/v1\/(security-advisor|fedapay-status|ai-assist)(\/|\?|$)/;

export function consoleDeviceToken(create = false): string | null {
  try {
    const t = localStorage.getItem(CONSOLE_DEVICE_KEY);
    if (t && TOKEN.test(t)) return t;
    if (!create) return null;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const fresh = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(CONSOLE_DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return null; // private mode without storage: the console stays closed
  }
}

/** fetch for the Supabase client: adds the device header on the endpoints that accept it, once a token exists. */
export function withConsoleDevice(base: typeof fetch = fetch): typeof fetch {
  return (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const token = TARGETS.test(url) ? consoleDeviceToken() : null;
    if (!token) return base(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(CONSOLE_DEVICE_HEADER, token);
    return base(input, { ...init, headers });
  };
}
