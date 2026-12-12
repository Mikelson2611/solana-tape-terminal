import { num } from "./cg.js";

/**
 * Momentum & Liquidity Depth Score (MLD) — CUSTOM HEURISTIC, not a CoinGecko metric.
 * 0–100. Weights:
 *   30  liquidity depth      log10(reserve USD) mapped $10k → 0, $5M → 1
 *   20  turnover             1h volume / liquidity, saturates at 0.5x
 *   15  volume acceleration  (5m volume × 12) / 1h volume, saturates at 2x
 *   15  buy pressure         1h buys / (buys + sells), 40% → 0, 65% → 1
 *   10  price momentum       1h price change, −20% → 0, +20% → 1
 *   10  trader breadth       log10(1h unique traders) mapped 10 → 0, 3,000 → 1
 * Caps: liquidity < $20k → max 35; pool younger than 1h → max 60.
 */
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lin = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));

export interface Pool {
  id: string; address: string; name: string; base: string; quote: string; baseMint: string | null; dex: string | null;
  priceUsd: number | null; fdvUsd: number | null; mcapUsd: number | null; liquidityUsd: number | null;
  vol: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  chg: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  tx: { buys1h: number; sells1h: number; buys24h: number; sells24h: number; traders1h: number };
  buyRatio1h: number | null; createdAt: string | null; ageHours: number | null;
  score: number; scoreParts: Record<string, number>;
}

export function normalizePool(p: any): Pool {
  const a = p?.attributes ?? {};
  const [base = "?", quote = "?"] = String(a.name ?? "?").split(" / ").map((s: string) => s.trim());
  const tx1 = a.transactions?.h1 ?? {}; const tx24 = a.transactions?.h24 ?? {};
  const buys1h = num(tx1.buys) ?? 0, sells1h = num(tx1.sells) ?? 0;
  const created = a.pool_created_at ?? null;
  const ageHours = created ? (Date.now() - Date.parse(created)) / 3.6e6 : null;
  const pool: Pool = {
    id: p.id, address: a.address, name: a.name ?? "?", base, quote,
    baseMint: (p?.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, "") || null,
    dex: p?.relationships?.dex?.data?.id ?? null,
    priceUsd: num(a.base_token_price_usd), fdvUsd: num(a.fdv_usd), mcapUsd: num(a.market_cap_usd), liquidityUsd: num(a.reserve_in_usd),
    vol: { m5: num(a.volume_usd?.m5), h1: num(a.volume_usd?.h1), h6: num(a.volume_usd?.h6), h24: num(a.volume_usd?.h24) },
    chg: { m5: num(a.price_change_percentage?.m5), h1: num(a.price_change_percentage?.h1), h6: num(a.price_change_percentage?.h6), h24: num(a.price_change_percentage?.h24) },
    tx: { buys1h, sells1h, buys24h: num(tx24.buys) ?? 0, sells24h: num(tx24.sells) ?? 0, traders1h: num(tx1.unique_traders) ?? 0 },
    buyRatio1h: buys1h + sells1h > 0 ? buys1h / (buys1h + sells1h) : null,
    createdAt: created, ageHours, score: 0, scoreParts: {},
  };
  return scorePool(pool);
}

export function scorePool(p: Pool): Pool {
  const liq = p.liquidityUsd ?? 0, v1 = p.vol.h1 ?? 0, v5 = p.vol.m5 ?? 0;
  const parts = {
    depth: 30 * (liq > 0 ? lin(Math.log10(liq), 4, Math.log10(5e6)) : 0),
    turnover: 20 * (liq > 0 ? clamp01(v1 / liq / 0.5) : 0),
    acceleration: 15 * (v1 > 0 ? clamp01((v5 * 12) / v1 / 2) : 0),
    buyPressure: 15 * (p.buyRatio1h === null ? 0 : lin(p.buyRatio1h, 0.4, 0.65)),
    momentum: 10 * (p.chg.h1 === null ? 0.5 : lin(p.chg.h1, -20, 20)),
    breadth: 10 * (p.tx.traders1h > 0 ? lin(Math.log10(p.tx.traders1h), 1, Math.log10(3000)) : 0),
  };
  let s = Object.values(parts).reduce((x, y) => x + y, 0);
  if (liq < 20_000) s = Math.min(s, 35);
  if (p.ageHours !== null && p.ageHours < 1) s = Math.min(s, 60);
  p.score = Math.round(s);
  p.scoreParts = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  return p;
}
