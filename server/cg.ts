import "dotenv/config";

/**
 * Server-side CoinGecko client. The API key is read from process.env and is
 * only ever attached as a request header here. It is never logged and never
 * returned to the browser.
 */
const PLAN = (process.env.COINGECKO_PLAN || "pro").toLowerCase() === "demo" ? "demo" : "pro";
const KEY = process.env.COINGECKO_API_KEY || "";
const BASE = PLAN === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const KEY_HEADER = PLAN === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

export const cgConfig = { plan: PLAN, base: BASE, keyConfigured: KEY.length > 0 };

export interface CallLog { endpoint: string; status: number; ms: number; cached: boolean; at: string }
const log: CallLog[] = [];
export const recentCalls = () => log.slice(-40).reverse();

const cache = new Map<string, { t: number; body: unknown }>();

/** GET a CoinGecko path (path + query, no key). Returns parsed JSON or throws with the HTTP status. */
export async function cg<T = any>(path: string, ttlMs = 20_000): Promise<T> {
  const at = new Date().toISOString();
  const t0 = Date.now();
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < ttlMs) {
    log.push({ endpoint: path, status: 200, ms: 0, cached: true, at });
    return hit.body as T;
  }
  if (!KEY) throw Object.assign(new Error("COINGECKO_API_KEY is not set on the server"), { status: 500 });
  const res = await fetch(BASE + path, { headers: { [KEY_HEADER]: KEY, accept: "application/json" } });
  const body = await res.json().catch(() => null);
  log.push({ endpoint: path, status: res.status, ms: Date.now() - t0, cached: false, at });
  if (log.length > 400) log.splice(0, log.length - 400);
  if (!res.ok) throw Object.assign(new Error("CoinGecko HTTP " + res.status + " on " + path.split("?")[0]), { status: res.status });
  cache.set(path, { t: Date.now(), body });
  return body as T;
}

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
