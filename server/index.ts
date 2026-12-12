import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { cg, cgConfig, num, recentCalls } from "./cg.js";
import { normalizePool } from "./score.js";

const app = express();
const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const wrap = (fn: (req: express.Request, res: express.Response) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
  try { res.json(await fn(req, res)); } catch (e: any) { res.status(e?.status && e.status >= 400 ? e.status : 502).json({ error: String(e?.message ?? e) }); }
};

app.get("/api/health", (_req, res) => res.json({ ok: true, coingecko: { plan: cgConfig.plan, keyConfigured: cgConfig.keyConfigured } }));
app.get("/api/calls", (_req, res) => res.json(recentCalls()));

/** 1. Screener — trending / new / megafilter Solana pools, normalized + MLD score. */
app.get("/api/screener", wrap(async (req) => {
  const source = String(req.query.source ?? "trending");
  const duration = ["5m", "1h", "6h", "24h"].includes(String(req.query.duration)) ? String(req.query.duration) : "1h";
  const minLiq = Math.max(0, Number(req.query.minLiq ?? 25000) || 0);
  let paths: string[];
  if (source === "new") paths = ["/onchain/networks/solana/new_pools?include=base_token,dex&page=1", "/onchain/networks/solana/new_pools?include=base_token,dex&page=2"];
  else if (source === "megafilter") paths = [
    "/onchain/pools/megafilter?networks=solana&include=base_token,dex&sort=h24_volume_usd_desc&reserve_in_usd_min=" + minLiq + "&page=1",
    "/onchain/pools/megafilter?networks=solana&include=base_token,dex&sort=h24_volume_usd_desc&reserve_in_usd_min=" + minLiq + "&page=2",
  ];
  else paths = ["/onchain/networks/solana/trending_pools?include=base_token,dex&duration=" + duration + "&page=1", "/onchain/networks/solana/trending_pools?include=base_token,dex&duration=" + duration + "&page=2"];
  const pages = await Promise.all(paths.map((p) => cg(p).catch(() => null)));
  if (pages.every((p) => !p)) throw Object.assign(new Error("CoinGecko returned no data"), { status: 502 });
  const seen = new Set<string>();
  const pools = pages.flatMap((p: any) => p?.data ?? []).filter((p: any) => !seen.has(p.id) && seen.add(p.id)).map(normalizePool)
    // sanity filter: drop pools with implausible reserves (broken price oracles) or no real 24h activity
    .filter((p) => (p.liquidityUsd ?? 0) < 1e9 && p.tx.buys24h + p.tx.sells24h >= 50);
  return { source, duration, fetchedAt: new Date().toISOString(), endpoints: paths, count: pools.length, pools };
}));

/** 2. Pool inspector — pool detail, live trades tape, 5m OHLCV, top traders on the base token. */
app.get("/api/pool/:addr", wrap(async (req) => {
  const addr = String(req.params.addr);
  if (!SOL_ADDR.test(addr)) throw Object.assign(new Error("Invalid Solana pool address"), { status: 400 });
  const poolRes: any = await cg("/onchain/networks/solana/pools/" + addr + "?include=base_token,quote_token,dex", 15_000);
  const pool = normalizePool(poolRes.data);
  const inc: any[] = poolRes.included ?? [];
  const baseTok = inc.find((x) => x.type === "token" && x.id === "solana_" + pool.baseMint)?.attributes ?? null;
  const [tradesRes, ohlcvRes, tradersRes] = await Promise.all([
    cg("/onchain/networks/solana/pools/" + addr + "/trades", 10_000).catch(() => null),
    cg("/onchain/networks/solana/pools/" + addr + "/ohlcv/minute?aggregate=5&limit=96&currency=usd", 30_000).catch(() => null),
    pool.baseMint ? cg("/onchain/networks/solana/tokens/" + pool.baseMint + "/top_traders?traders=50&sort=realized_pnl_usd_desc&include_address_label=true", 60_000).catch(() => null) : Promise.resolve(null),
  ]);
  const trades = ((tradesRes as any)?.data ?? []).map((t: any) => {
    const a = t.attributes ?? {};
    const buy = a.kind === "buy";
    return {
      ts: a.block_timestamp, tx: a.tx_hash, wallet: a.tx_from_address, kind: a.kind as "buy" | "sell",
      usd: num(a.volume_in_usd) ?? 0,
      tokenAmount: num(buy ? a.to_token_amount : a.from_token_amount),
      priceUsd: num(buy ? a.price_to_in_usd : a.price_from_in_usd),
    };
  });
  // Whale threshold (custom): max($500, 95th percentile trade size in the returned tape).
  const sizes = trades.map((t: any) => t.usd).sort((x: number, y: number) => x - y);
  const p95 = sizes.length ? sizes[Math.floor(sizes.length * 0.95)] : 0;
  const whaleUsd = Math.max(500, p95);
  const buyUsd = trades.filter((t: any) => t.kind === "buy").reduce((s: number, t: any) => s + t.usd, 0);
  const sellUsd = trades.filter((t: any) => t.kind === "sell").reduce((s: number, t: any) => s + t.usd, 0);
  const whales = trades.filter((t: any) => t.usd >= whaleUsd);
  const ohlcv = (((ohlcvRes as any)?.data?.attributes?.ohlcv_list ?? []) as number[][]).map((c) => ({ t: c[0], o: c[1], h: c[2], l: c[3], c: c[4], v: c[5] })).sort((a, b) => a.t - b.t);
  const traders = (((tradersRes as any)?.data?.attributes?.traders ?? []) as any[]).slice(0, 25).map((t) => ({
    address: t.address, realized: num(t.realized_pnl_usd), unrealized: num(t.unrealized_pnl_usd),
    buys: num(t.total_buy_count), sells: num(t.total_sell_count), boughtUsd: num(t.total_buy_usd), soldUsd: num(t.total_sell_usd),
    avgBuy: num(t.average_buy_price_usd), avgSell: num(t.average_sell_price_usd), label: t.label ?? t.name ?? null,
  }));
  return {
    pool, token: baseTok ? { name: baseTok.name, symbol: baseTok.symbol, image: baseTok.image_url ?? null, mint: pool.baseMint } : null,
    tape: trades, tapeStats: { count: trades.length, buyUsd, sellUsd, whaleUsd, whaleCount: whales.length, whaleBuyUsd: whales.filter((t: any) => t.kind === "buy").reduce((s: number, t: any) => s + t.usd, 0), whaleSellUsd: whales.filter((t: any) => t.kind === "sell").reduce((s: number, t: any) => s + t.usd, 0) },
    ohlcv, traders, fetchedAt: new Date().toISOString(),
  };
}));

/** Wallet drill-down — live execution history + PnL on Solana. */
app.get("/api/wallet/:addr", wrap(async (req) => {
  const addr = String(req.params.addr);
  if (!SOL_ADDR.test(addr)) throw Object.assign(new Error("Invalid Solana wallet address"), { status: 400 });
  const [tr, pnl]: any[] = await Promise.all([
    cg("/onchain/networks/solana/wallets/" + addr + "/trades", 15_000).catch(() => null),
    cg("/onchain/wallets/" + addr + "/pnl?networks=solana", 60_000).catch(() => null),
  ]);
  const trades = (tr?.data ?? []).slice(0, 60).map((t: any) => {
    const a = t.attributes ?? {};
    return { ts: a.block_timestamp, tx: a.tx_hash, kind: a.kind, pool: a.pool_address, dex: a.pool_dex, usd: num(a.volume_in_usd), from: a.from_token_address, to: a.to_token_address };
  });
  const pa = pnl?.data?.attributes ?? null;
  const stats: any[] = pa?.token_stats ?? [];
  const realizedList = stats.map((s) => num(s.realized_pnl_usd)).filter((x): x is number => x !== null);
  return {
    address: addr, trades, tradesOk: !!tr,
    pnl: pa ? {
      realized: num(pa.total_realized_pnl_usd), unrealized: num(pa.total_unrealized_pnl_usd), tokens: num(pa.total_tokens),
      sampleWinRate: realizedList.length ? realizedList.filter((x) => x > 0).length / realizedList.length : null, sampleSize: realizedList.length,
      top: stats.slice().sort((x, y) => (num(y.realized_pnl_usd) ?? 0) - (num(x.realized_pnl_usd) ?? 0)).slice(0, 8).map((s) => ({ symbol: s.symbol, name: s.name, realized: num(s.realized_pnl_usd), unrealized: num(s.unrealized_pnl_usd), buys: num(s.total_buy_count), sells: num(s.total_sell_count) })),
    } : null,
    fetchedAt: new Date().toISOString(),
  };
}));

/** 3. Regime — SOL 90d hourly range → realized vol, trend, range position; majors; headlines. */
app.get("/api/regime", wrap(async () => {
  const to = Math.floor(Date.now() / 1000), from = to - 90 * 86400;
  const [chart, majors, news]: any[] = await Promise.all([
    cg("/coins/solana/market_chart/range?vs_currency=usd&from=" + from + "&to=" + (to - (to % 600)), 300_000),
    cg("/coins/markets?vs_currency=usd&ids=solana,jupiter-exchange-solana,jito-governance-token,raydium,bonk,dogwifcoin,pyth-network,orca&price_change_percentage=1h,24h,7d", 60_000).catch(() => []),
    cg("/news?page=1", 120_000).catch(() => []),
  ]);
  const prices: [number, number][] = chart?.prices ?? [];
  const px = prices.map((p) => p[1]);
  const last = px[px.length - 1] ?? null;
  const rets = px.slice(1).map((p, i) => Math.log(p / px[i]));
  const std = (a: number[]) => { const m = a.reduce((s, x) => s + x, 0) / (a.length || 1); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const ann = Math.sqrt(24 * 365);
  const vol7 = rets.length > 168 ? std(rets.slice(-168)) * ann * 100 : null;
  const vol30 = rets.length > 720 ? std(rets.slice(-720)) * ann * 100 : null;
  const sma = (n: number) => (px.length >= n ? px.slice(-n).reduce((s, x) => s + x, 0) / n : null);
  const sma7 = sma(168), sma30 = sma(720);
  const w30 = px.slice(-720); const hi30 = Math.max(...w30), lo30 = Math.min(...w30);
  const ago = (h: number) => (px.length > h && last !== null ? (last / px[px.length - 1 - h] - 1) * 100 : null);
  const trend = last !== null && sma7 !== null && sma30 !== null ? (last > sma7 && sma7 > sma30 ? "Uptrend" : last < sma7 && sma7 < sma30 ? "Downtrend" : "Range / Chop") : "n/a";
  const volState = vol7 !== null && vol30 !== null ? (vol7 > vol30 * 1.15 ? "Vol expanding" : vol7 < vol30 * 0.85 ? "Vol compressing" : "Vol stable") : "n/a";
  // downsample to ~4h points for the sparkline
  const spark = prices.filter((_, i) => i % 4 === 0 || i === prices.length - 1);
  return {
    sol: { price: last, chg24h: ago(24), chg7d: ago(168), chg30d: ago(720), vol7, vol30, sma7, sma30, hi30, lo30, rangePos30: last !== null && hi30 > lo30 ? (last - lo30) / (hi30 - lo30) : null, trend, volState, regime: trend + " · " + volState, spark },
    majors: (Array.isArray(majors) ? majors : []).map((m: any) => ({ id: m.id, symbol: String(m.symbol).toUpperCase(), name: m.name, image: m.image, price: num(m.current_price), chg1h: num(m.price_change_percentage_1h_in_currency), chg24h: num(m.price_change_percentage_24h_in_currency), chg7d: num(m.price_change_percentage_7d_in_currency), vol: num(m.total_volume), mcap: num(m.market_cap) })),
    news: (Array.isArray(news) ? news : news?.data ?? []).slice(0, 12).map((n: any) => ({ title: n.title, url: n.url, source: n.source_name ?? n.author ?? null, at: n.posted_at ?? null })),
    fetchedAt: new Date().toISOString(),
  };
}));

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "../web");
if (existsSync(web)) {
  app.use(express.static(web));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(web, "index.html")));
}
const port = Number(process.env.PORT || 8789);
app.listen(port, () => console.log("Solana Tape Terminal on http://localhost:" + port + " · CoinGecko plan=" + cgConfig.plan + " key=" + (cgConfig.keyConfigured ? "configured" : "MISSING")));
