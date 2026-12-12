import { useEffect, useMemo, useRef, useState } from "react";

type Any = any;
const CG_URL = "https://www.coingecko.com/en/api";

// ---------- formatting ----------
const usd = (v: number | null | undefined, d = 0) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return (v < 0 ? "-" : "") + "$" + (a / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return (v < 0 ? "-" : "") + "$" + (a / 1e6).toFixed(2) + "M";
  if (a >= 1e4) return (v < 0 ? "-" : "") + "$" + (a / 1e3).toFixed(1) + "K";
  return (v < 0 ? "-" : "") + "$" + a.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
};
const price = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  if (v >= 0.01) return "$" + v.toFixed(4);
  const s = v.toExponential(3).split("e");
  return "$" + Number(s[0]).toFixed(3) + "e" + s[1];
};
const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : (v > 0 ? "+" : "") + v.toFixed(d) + "%");
const tone = (v: number | null | undefined) => (v === null || v === undefined ? "text-zinc-500" : v > 0 ? "text-emerald-400" : v < 0 ? "text-rose-400" : "text-zinc-300");
const short = (a?: string | null) => (a ? a.slice(0, 4) + "…" + a.slice(-4) : "—");
const age = (h: number | null) => (h === null ? "—" : h < 1 ? Math.max(1, Math.round(h * 60)) + "m" : h < 48 ? h.toFixed(1) + "h" : Math.round(h / 24) + "d");
const ago = (iso?: string | null) => {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? Math.round(s) + "s" : s < 3600 ? Math.round(s / 60) + "m" : s < 86400 ? Math.round(s / 3600) + "h" : Math.round(s / 86400) + "d";
};
const hhmmss = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour12: false });
const scoreColor = (s: number) => (s >= 70 ? "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40" : s >= 50 ? "bg-lime-500/15 text-lime-300 ring-lime-500/30" : s >= 35 ? "bg-amber-500/15 text-amber-300 ring-amber-500/30" : "bg-zinc-700/30 text-zinc-400 ring-zinc-600/40");

async function getJSON<T = Any>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || "HTTP " + r.status);
  return j as T;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  return now;
}

// ---------- small UI ----------
function Panel(props: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={props.id} className={"rounded-lg border border-zinc-800/80 bg-zinc-950/60 " + (props.className ?? "")}>
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-3 py-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">{props.title}</h2>
        <div className="flex items-center gap-2 text-[11px] text-zinc-500">{props.right}</div>
      </div>
      {props.children}
    </section>
  );
}
function Attribution({ compact }: { compact?: boolean }) {
  return (
    <a href={CG_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20">
      <span className="inline-block h-2 w-2 rounded-full bg-[#8dc63f]" /> {compact ? "CoinGecko API" : "Data by CoinGecko API"}
    </a>
  );
}
function PressureBar({ buy, sell, label }: { buy: number; sell: number; label: string }) {
  const tot = buy + sell; const b = tot > 0 ? (buy / tot) * 100 : 50;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]"><span className="text-zinc-400">{label}</span><span className="num text-zinc-300">{tot > 0 ? b.toFixed(0) + "% buy" : "no trades"}</span></div>
      <div className="flex h-2 overflow-hidden rounded bg-zinc-800">
        <div className="bg-emerald-500" style={{ width: b + "%" }} /><div className="bg-rose-500" style={{ width: 100 - b + "%" }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] num"><span className="text-emerald-400">{usd(buy)}</span><span className="text-rose-400">{usd(sell)}</span></div>
    </div>
  );
}
function Spark({ data, w = 220, h = 44 }: { data: number[]; w?: number; h?: number }) {
  if (data.length < 2) return null;
  const mn = Math.min(...data), mx = Math.max(...data);
  const pts = data.map((v, i) => (i / (data.length - 1)) * w + "," + (h - ((v - mn) / (mx - mn || 1)) * (h - 4) - 2)).join(" ");
  const up = data[data.length - 1] >= data[0];
  return <svg width={w} height={h} className="block"><polyline fill="none" stroke={up ? "#34d399" : "#fb7185"} strokeWidth="1.5" points={pts} /></svg>;
}
function Candles({ data, whales }: { data: { t: number; o: number; h: number; l: number; c: number; v: number }[]; whales: Any[] }) {
  const W = 520, H = 170, VH = 34;
  if (!data.length) return <div className="flex h-[170px] items-center justify-center text-xs text-zinc-500">No OHLCV returned for this pool yet.</div>;
  const mn = Math.min(...data.map((d) => d.l)), mx = Math.max(...data.map((d) => d.h)), vmx = Math.max(...data.map((d) => d.v)) || 1;
  const bw = W / data.length; const y = (p: number) => (H - VH - 6) - ((p - mn) / (mx - mn || 1)) * (H - VH - 12) + 3;
  const t0 = data[0].t, t1 = data[data.length - 1].t + 300;
  return (
    <svg viewBox={"0 0 " + W + " " + H} className="h-[170px] w-full">
      {data.map((d, i) => {
        const up = d.c >= d.o; const col = up ? "#10b981" : "#f43f5e"; const x = i * bw + bw / 2;
        return (
          <g key={d.t}>
            <line x1={x} x2={x} y1={y(d.h)} y2={y(d.l)} stroke={col} strokeWidth="1" />
            <rect x={x - bw * 0.35} width={Math.max(1, bw * 0.7)} y={Math.min(y(d.o), y(d.c))} height={Math.max(1, Math.abs(y(d.o) - y(d.c)))} fill={col} />
            <rect x={x - bw * 0.35} width={Math.max(1, bw * 0.7)} y={H - (d.v / vmx) * VH} height={(d.v / vmx) * VH} fill={col} opacity="0.35" />
          </g>
        );
      })}
      {whales.map((w, i) => {
        const ts = Date.parse(w.ts) / 1000; if (ts < t0 || ts > t1 || !w.priceUsd) return null;
        const x = ((ts - t0) / (t1 - t0)) * W;
        return <circle key={i} cx={x} cy={y(Math.min(mx, Math.max(mn, w.priceUsd)))} r={3.5} fill="none" stroke={w.kind === "buy" ? "#6ee7b7" : "#fda4af"} strokeWidth="1.5" />;
      })}
      <text x={4} y={12} fill="#71717a" fontSize="10" fontFamily="monospace">{price(mx)}</text>
      <text x={4} y={H - VH - 8} fill="#71717a" fontSize="10" fontFamily="monospace">{price(mn)}</text>
    </svg>
  );
}

// ---------- regime ----------
function RegimeStrip({ reg, err, longTail }: { reg: Any; err: string | null; longTail: { beat: number; total: number; median: number | null } }) {
  if (err) return <div className="rounded-lg border border-rose-900 bg-rose-950/40 p-3 text-sm text-rose-300">Regime data error: {err}</div>;
  if (!reg) return <div className="h-[92px] animate-pulse rounded-lg border border-zinc-800 bg-zinc-900/40" />;
  const s = reg.sol;
  return (
    <div className="grid grid-cols-12 gap-3">
      <div id="regime" className="col-span-12 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-4 py-3 lg:col-span-8">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-zinc-500">SOL / USD</div>
          <div className="num text-2xl font-semibold text-zinc-50">{price(s.price)}</div>
        </div>
        <div className="num grid grid-cols-3 gap-x-4 text-xs">
          <span className="text-zinc-500">24h</span><span className="text-zinc-500">7d</span><span className="text-zinc-500">30d</span>
          <span className={tone(s.chg24h)}>{pct(s.chg24h)}</span><span className={tone(s.chg7d)}>{pct(s.chg7d)}</span><span className={tone(s.chg30d)}>{pct(s.chg30d)}</span>
        </div>
        <div className="num grid grid-cols-2 gap-x-4 text-xs">
          <span className="text-zinc-500">RV 7d</span><span className="text-zinc-500">RV 30d</span>
          <span className="text-zinc-200">{s.vol7?.toFixed(1) ?? "—"}%</span><span className="text-zinc-200">{s.vol30?.toFixed(1) ?? "—"}%</span>
        </div>
        <div className="min-w-[150px]">
          <div className="text-[10px] uppercase tracking-widest text-zinc-500">Regime (custom)</div>
          <div className={"text-sm font-semibold " + (s.trend === "Uptrend" ? "text-emerald-300" : s.trend === "Downtrend" ? "text-rose-300" : "text-amber-300")}>{s.regime}</div>
          <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-500">
            <span className="num">{price(s.lo30)}</span>
            <div className="relative h-1.5 w-24 rounded bg-zinc-800"><div className="absolute top-[-2px] h-2.5 w-1 rounded bg-zinc-100" style={{ left: ((s.rangePos30 ?? 0) * 100).toFixed(0) + "%" }} /></div>
            <span className="num">{price(s.hi30)}</span>
          </div>
        </div>
        <div className="hidden xl:block"><div className="text-[10px] uppercase tracking-widest text-zinc-500">SOL 90d · market_chart/range</div><Spark data={s.spark.map((p: number[]) => p[1])} /></div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-zinc-500">Long-tail rotation</div>
          <div className="num text-sm text-zinc-200">{longTail.total ? longTail.beat + "/" + longTail.total + " pools beat SOL 24h" : "—"}</div>
          <div className="num text-[11px] text-zinc-500">median pool 24h {pct(longTail.median, 0)}</div>
        </div>
      </div>
      <div className="col-span-12 grid grid-cols-4 gap-1.5 lg:col-span-4">
        {reg.majors.slice(0, 8).map((m: Any) => (
          <div key={m.id} className="rounded-md border border-zinc-800/80 bg-zinc-950/60 px-2 py-1.5">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-zinc-300">{m.image && <img src={m.image} className="h-3.5 w-3.5 rounded-full" />}{m.symbol}</div>
            <div className="num text-[11px] text-zinc-400">{price(m.price)}</div>
            <div className={"num text-[11px] " + tone(m.chg24h)}>{pct(m.chg24h)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- screener ----------
type SortKey = "score" | "liquidityUsd" | "vol5" | "vol1" | "vol24" | "buyRatio1h" | "chg1" | "chg24" | "ageHours";
const SOURCES = [
  { id: "trending:5m", label: "Trending 5m" }, { id: "trending:1h", label: "Trending 1h" }, { id: "trending:24h", label: "Trending 24h" },
  { id: "new", label: "New pools" }, { id: "megafilter", label: "Top volume (megafilter)" },
];
function val(p: Any, k: SortKey): number {
  switch (k) {
    case "vol5": return p.vol.m5 ?? -1; case "vol1": return p.vol.h1 ?? -1; case "vol24": return p.vol.h24 ?? -1;
    case "chg1": return p.chg.h1 ?? -999; case "chg24": return p.chg.h24 ?? -999;
    default: return p[k] ?? -1;
  }
}
function Screener({ data, loading, err, source, setSource, selected, onSelect, filters, setFilters }: Any) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "score", dir: -1 });
  const rows = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return (data?.pools ?? [])
      .filter((p: Any) => (p.liquidityUsd ?? 0) >= filters.minLiq && (p.vol.h1 ?? 0) >= filters.minVol1h && (filters.minBuy === 0 || (p.buyRatio1h ?? 0) * 100 >= filters.minBuy) && (filters.maxAge === 0 || (p.ageHours ?? 1e9) <= filters.maxAge) && (!q || p.name.toLowerCase().includes(q) || (p.dex ?? "").includes(q)))
      .sort((a: Any, b: Any) => (sort.k === "ageHours" ? -1 : 1) * sort.dir * (val(b, sort.k) - val(a, sort.k)) * -1);
  }, [data, filters, sort]);
  const H = ({ k, children, cls = "" }: { k: SortKey; children: React.ReactNode; cls?: string }) => (
    <th onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))} className={"cursor-pointer select-none whitespace-nowrap px-2 py-1.5 text-right font-medium hover:text-zinc-200 " + cls + (sort.k === k ? " text-emerald-300" : "")}>
      {children}{sort.k === k ? (sort.dir === -1 ? " ▾" : " ▴") : ""}
    </th>
  );
  const inp = "num w-[86px] rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200 outline-none focus:border-emerald-600";
  return (
    <Panel id="screener" title="Liquidity & Volume Surge Screener" right={<>{loading ? <span className="text-emerald-400">● refreshing</span> : data ? <span>{rows.length}/{data.count} pools · updated {ago(data.fetchedAt)} ago</span> : null}</>}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800/80 px-3 py-2">
        {SOURCES.map((s) => (
          <button key={s.id} onClick={() => setSource(s.id)} className={"rounded px-2 py-1 text-[11px] font-semibold " + (source === s.id ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40" : "text-zinc-400 hover:bg-zinc-800")}>{s.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-zinc-800/80 px-3 py-2 text-[11px] text-zinc-500">
        <label className="flex items-center gap-1">Min liq $<input className={inp} type="number" value={filters.minLiq} onChange={(e) => setFilters({ ...filters, minLiq: Number(e.target.value) || 0 })} /></label>
        <label className="flex items-center gap-1">Min 1h vol $<input className={inp} type="number" value={filters.minVol1h} onChange={(e) => setFilters({ ...filters, minVol1h: Number(e.target.value) || 0 })} /></label>
        <label className="flex items-center gap-1">Min buy %<input className={inp + " w-[52px]"} type="number" value={filters.minBuy} onChange={(e) => setFilters({ ...filters, minBuy: Number(e.target.value) || 0 })} /></label>
        <label className="flex items-center gap-1">Max age h<input className={inp + " w-[60px]"} type="number" value={filters.maxAge} onChange={(e) => setFilters({ ...filters, maxAge: Number(e.target.value) || 0 })} /></label>
        <input placeholder="search pair / dex" className={inp + " w-[130px] font-sans"} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
      </div>
      {err && <div className="px-3 py-2 text-xs text-rose-400">Screener error: {err}</div>}
      <div className="max-h-[560px] overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 z-10 bg-[#0c0c0f] text-[10px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">Pair · DEX</th>
              <th className="px-2 py-1.5 text-right font-medium">Price</th>
              <H k="liquidityUsd">Liq</H><H k="vol5">Vol 5m</H><H k="vol1">Vol 1h</H><H k="vol24">Vol 24h</H>
              <H k="buyRatio1h">B/S 1h</H><H k="chg1">Δ1h</H><H k="chg24">Δ24h</H><H k="ageHours">Age</H>
              <H k="score" cls="pr-3">MLD*</H>
            </tr>
          </thead>
          <tbody>
            {rows.map((p: Any) => (
              <tr key={p.id} onClick={() => onSelect(p)} className={"cursor-pointer border-t border-zinc-900 hover:bg-zinc-900/70 " + (selected === p.address ? "bg-emerald-500/[0.07]" : "")}>
                <td className="px-2 py-1.5">
                  <div className="font-semibold text-zinc-100">{p.base}<span className="text-zinc-500"> / {p.quote}</span></div>
                  <div className="text-[10px] text-zinc-500">{p.dex ?? "?"} · {short(p.address)}</div>
                </td>
                <td className="num px-2 text-right text-zinc-200">{price(p.priceUsd)}</td>
                <td className="num px-2 text-right text-zinc-300">{usd(p.liquidityUsd)}</td>
                <td className="num px-2 text-right text-zinc-300">{usd(p.vol.m5)}</td>
                <td className="num px-2 text-right text-zinc-300">{usd(p.vol.h1)}</td>
                <td className="num px-2 text-right text-zinc-300">{usd(p.vol.h24)}</td>
                <td className="num px-2 text-right"><span className={(p.buyRatio1h ?? 0) >= 0.5 ? "text-emerald-400" : "text-rose-400"}>{p.buyRatio1h === null ? "—" : (p.buyRatio1h * 100).toFixed(0) + "%"}</span><div className="text-[10px] text-zinc-600">{p.tx.buys1h}/{p.tx.sells1h}</div></td>
                <td className={"num px-2 text-right " + tone(p.chg.h1)}>{pct(p.chg.h1)}</td>
                <td className={"num px-2 text-right " + tone(p.chg.h24)}>{pct(p.chg.h24, 0)}</td>
                <td className="num px-2 text-right text-zinc-400">{age(p.ageHours)}</td>
                <td className="px-2 pr-3 text-right"><span title={Object.entries(p.scoreParts).map(([k, v]) => k + " " + v).join(" · ")} className={"num inline-block min-w-[34px] rounded px-1.5 py-0.5 text-center text-[11px] font-bold ring-1 " + scoreColor(p.score)}>{p.score}</span></td>
              </tr>
            ))}
            {!rows.length && !loading && <tr><td colSpan={11} className="px-3 py-6 text-center text-xs text-zinc-500">No pools match the filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="border-t border-zinc-800/80 px-3 py-2 text-[10px] leading-relaxed text-zinc-500">
        *MLD = <b className="text-zinc-400">Momentum & Liquidity Depth Score — custom heuristic</b> (not a CoinGecko metric): 30 depth (log liquidity) · 20 turnover (1h vol/liq) · 15 acceleration (5m×12 vs 1h vol) · 15 buy pressure · 10 1h momentum · 10 trader breadth. Capped at 35 if liq &lt; $20K, 60 if pool &lt; 1h old. Not financial advice.
      </div>
    </Panel>
  );
}

// ---------- inspector ----------
function Inspector({ addr, onWallet }: { addr: string | null; onWallet: (a: string) => void }) {
  const [d, setD] = useState<Any>(null); const [err, setErr] = useState<string | null>(null); const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"tape" | "traders">("tape"); const [whalesOnly, setWhalesOnly] = useState(false);
  useEffect(() => {
    if (!addr) return; let live = true; setD(null); setErr(null);
    const load = () => { setLoading(true); getJSON("/api/pool/" + addr).then((j) => live && (setD(j), setErr(null))).catch((e) => live && setErr(String(e.message))).finally(() => live && setLoading(false)); };
    load(); const id = setInterval(load, 15000); return () => { live = false; clearInterval(id); };
  }, [addr]);
  if (!addr) return <Panel title="Pool & Whale Tape Inspector"><div className="p-6 text-sm text-zinc-500">Select a pool in the screener.</div></Panel>;
  if (err && !d) return <Panel title="Pool & Whale Tape Inspector"><div className="p-4 text-sm text-rose-400">{err}</div></Panel>;
  if (!d) return <Panel title="Pool & Whale Tape Inspector"><div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-zinc-900" />)}</div></Panel>;
  const p = d.pool, st = d.tapeStats;
  const tape = whalesOnly ? d.tape.filter((t: Any) => t.usd >= st.whaleUsd) : d.tape;
  const whales = d.tape.filter((t: Any) => t.usd >= st.whaleUsd);
  return (
    <Panel id="inspector" title="Pool & Whale Tape Inspector" right={<>{loading ? <span className="text-emerald-400">● live</span> : <span>tape {ago(d.fetchedAt)} ago · auto 15s</span>}</>}>
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 px-3 py-2.5">
        <div className="flex items-center gap-2">
          {d.token?.image && d.token.image !== "missing.png" && <img src={d.token.image} className="h-8 w-8 rounded-full" />}
          <div>
            <div className="text-base font-bold text-zinc-50">{p.base}<span className="text-zinc-500"> / {p.quote}</span> <span className="ml-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-400">{p.dex}</span></div>
            <div className="text-[10px] text-zinc-500">pool {short(p.address)} · mint {short(p.baseMint)} · age {age(p.ageHours)}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="num text-lg font-semibold text-zinc-50">{price(p.priceUsd)}</div>
          <div className="num text-[11px]"><span className={tone(p.chg.m5)}>5m {pct(p.chg.m5)}</span> · <span className={tone(p.chg.h1)}>1h {pct(p.chg.h1)}</span></div>
        </div>
      </div>
      <div className="num grid grid-cols-4 gap-px border-b border-zinc-800/80 bg-zinc-800/50 text-[11px]">
        {[["Liquidity", usd(p.liquidityUsd)], ["FDV", usd(p.fdvUsd)], ["Vol 1h", usd(p.vol.h1)], ["MLD*", String(p.score)]].map(([k, v]) => (
          <div key={k} className="bg-[#09090b] px-3 py-1.5"><div className="text-[10px] uppercase tracking-wider text-zinc-500">{k}</div><div className="text-zinc-100">{v}</div></div>
        ))}
      </div>
      <div className="px-2 pt-2"><Candles data={d.ohlcv} whales={whales} /><div className="px-1 text-[10px] text-zinc-600">5-minute candles · pools/{"{"}pool{"}"}/ohlcv · circles = whale prints from the tape</div></div>
      <div className="grid grid-cols-2 gap-4 border-y border-zinc-800/80 px-3 py-2.5">
        <PressureBar buy={st.buyUsd} sell={st.sellUsd} label={"Tape pressure · last " + st.count + " trades"} />
        <PressureBar buy={st.whaleBuyUsd} sell={st.whaleSellUsd} label={"Whale flow · " + st.whaleCount + " prints ≥ " + usd(st.whaleUsd)} />
      </div>
      <div className="flex items-center gap-1.5 px-3 py-2">
        <button onClick={() => setTab("tape")} className={"rounded px-2 py-1 text-[11px] font-semibold " + (tab === "tape" ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300")}>Live tape</button>
        <button onClick={() => setTab("traders")} className={"rounded px-2 py-1 text-[11px] font-semibold " + (tab === "traders" ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300")}>Top traders PnL ({d.traders.length})</button>
        {tab === "tape" && <label className="ml-auto flex items-center gap-1 text-[11px] text-zinc-400"><input type="checkbox" checked={whalesOnly} onChange={(e) => setWhalesOnly(e.target.checked)} className="accent-emerald-500" /> whales only</label>}
      </div>
      <div className="max-h-[300px] overflow-auto">
        {tab === "tape" ? (
          <table className="w-full text-[11.5px]">
            <thead className="sticky top-0 bg-[#0c0c0f] text-[10px] uppercase tracking-wider text-zinc-500"><tr><th className="px-3 py-1 text-left font-medium">Time</th><th className="px-2 text-left font-medium">Side</th><th className="px-2 text-right font-medium">USD</th><th className="px-2 text-right font-medium">Price</th><th className="px-2 text-right font-medium">Wallet</th></tr></thead>
            <tbody>
              {tape.slice(0, 120).map((t: Any) => {
                const whale = t.usd >= st.whaleUsd;
                return (
                  <tr key={t.tx + t.kind + t.usd} className={"border-t border-zinc-900 " + (whale ? (t.kind === "buy" ? "bg-emerald-500/[0.08]" : "bg-rose-500/[0.08]") : "")}>
                    <td className="num px-3 py-1 text-zinc-500">{hhmmss(t.ts)}</td>
                    <td className={"px-2 font-bold uppercase " + (t.kind === "buy" ? "text-emerald-400" : "text-rose-400")}>{t.kind}{whale && <span className="ml-1 rounded bg-amber-400/15 px-1 text-[9px] text-amber-300">🐋 WHALE</span>}</td>
                    <td className={"num px-2 text-right " + (t.kind === "buy" ? "text-emerald-300" : "text-rose-300")}>{usd(t.usd, 2)}</td>
                    <td className="num px-2 text-right text-zinc-400">{price(t.priceUsd)}</td>
                    <td className="px-2 text-right"><button onClick={() => onWallet(t.wallet)} className="num text-sky-400 hover:underline">{short(t.wallet)}</button></td>
                  </tr>
                );
              })}
              {!tape.length && <tr><td colSpan={5} className="px-3 py-4 text-center text-zinc-500">No trades returned.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-[11.5px]">
            <thead className="sticky top-0 bg-[#0c0c0f] text-[10px] uppercase tracking-wider text-zinc-500"><tr><th className="px-3 py-1 text-left font-medium">#</th><th className="px-2 text-left font-medium">Wallet</th><th className="px-2 text-right font-medium">Realized</th><th className="px-2 text-right font-medium">Unrealized</th><th className="px-2 text-right font-medium">Buys/Sells</th><th className="px-2 text-right font-medium">Bought</th></tr></thead>
            <tbody>
              {d.traders.map((t: Any, i: number) => (
                <tr key={t.address} onClick={() => onWallet(t.address)} className="cursor-pointer border-t border-zinc-900 hover:bg-zinc-900/70">
                  <td className="num px-3 py-1 text-zinc-500">{i + 1}</td>
                  <td className="px-2"><span className="num text-sky-400">{short(t.address)}</span>{t.label && <span className="ml-1 text-[10px] text-zinc-500">{t.label}</span>}</td>
                  <td className={"num px-2 text-right " + tone(t.realized)}>{usd(t.realized)}</td>
                  <td className={"num px-2 text-right " + tone(t.unrealized)}>{usd(t.unrealized)}</td>
                  <td className="num px-2 text-right text-zinc-400">{t.buys ?? "—"}/{t.sells ?? "—"}</td>
                  <td className="num px-2 text-right text-zinc-400">{usd(t.boughtUsd)}</td>
                </tr>
              ))}
              {!d.traders.length && <tr><td colSpan={6} className="px-3 py-4 text-center text-zinc-500">No top-trader data returned for this token.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      <div className="border-t border-zinc-800/80 px-3 py-1.5 text-[10px] text-zinc-600">Whale threshold (custom): max($500, 95th-percentile trade size of the returned tape). Click any wallet for its live execution history + PnL.</div>
    </Panel>
  );
}

// ---------- wallet drawer ----------
function WalletDrawer({ addr, onClose }: { addr: string; onClose: () => void }) {
  const [d, setD] = useState<Any>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setD(null); setErr(null); getJSON("/api/wallet/" + addr).then(setD).catch((e) => setErr(String(e.message))); }, [addr]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div id="wallet" onClick={(e) => e.stopPropagation()} className="h-full w-[560px] overflow-auto border-l border-zinc-800 bg-[#09090b] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-800 bg-[#09090b] px-4 py-3">
          <div><div className="text-[10px] uppercase tracking-widest text-zinc-500">Whale wallet · Solana</div><div className="num text-sm font-semibold text-sky-300">{addr}</div></div>
          <div className="flex items-center gap-2"><Attribution compact /><button onClick={onClose} className="rounded px-2 py-1 text-zinc-400 hover:bg-zinc-800">✕</button></div>
        </div>
        {err && <div className="p-4 text-sm text-rose-400">{err}</div>}
        {!d && !err && <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-zinc-900" />)}</div>}
        {d && (
          <div className="space-y-4 p-4">
            {d.pnl ? (
              <div className="num grid grid-cols-3 gap-2 text-xs">
                {[["Realized PnL", usd(d.pnl.realized), tone(d.pnl.realized)], ["Unrealized PnL", usd(d.pnl.unrealized), tone(d.pnl.unrealized)], ["Tokens traded", d.pnl.tokens?.toLocaleString() ?? "—", "text-zinc-100"]].map(([k, v, c]) => (
                  <div key={k} className="rounded-md border border-zinc-800 bg-zinc-950 p-2.5"><div className="text-[10px] uppercase tracking-wider text-zinc-500">{k}</div><div className={"text-base font-semibold " + c}>{v}</div></div>
                ))}
              </div>
            ) : <div className="text-xs text-zinc-500">PnL endpoint returned no data for this wallet.</div>}
            {d.pnl?.top?.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Best tokens by realized PnL <span className="font-normal normal-case text-zinc-600">(sample win-rate {d.pnl.sampleWinRate === null ? "—" : (d.pnl.sampleWinRate * 100).toFixed(0) + "% of " + d.pnl.sampleSize})</span></div>
                <table className="num w-full text-[11.5px]"><tbody>
                  {d.pnl.top.map((s: Any, i: number) => <tr key={i} className="border-t border-zinc-900"><td className="py-1 font-sans font-semibold text-zinc-200">{s.symbol}</td><td className={"text-right " + tone(s.realized)}>{usd(s.realized)}</td><td className={"text-right " + tone(s.unrealized)}>{usd(s.unrealized)}</td><td className="text-right text-zinc-500">{s.buys}/{s.sells}</td></tr>)}
                </tbody></table>
              </div>
            )}
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Live execution history ({d.trades.length})</div>
              <table className="w-full text-[11.5px]">
                <thead className="text-[10px] uppercase tracking-wider text-zinc-500"><tr><th className="py-1 text-left font-medium">Age</th><th className="text-left font-medium">Side</th><th className="text-right font-medium">USD</th><th className="text-right font-medium">DEX</th><th className="text-right font-medium">Pool</th></tr></thead>
                <tbody>
                  {d.trades.map((t: Any, i: number) => (
                    <tr key={i} className="border-t border-zinc-900">
                      <td className="num py-1 text-zinc-500">{ago(t.ts)}</td>
                      <td className={"font-bold uppercase " + (t.kind === "buy" ? "text-emerald-400" : "text-rose-400")}>{t.kind}</td>
                      <td className={"num text-right " + (t.kind === "buy" ? "text-emerald-300" : "text-rose-300")}>{usd(t.usd, 2)}</td>
                      <td className="text-right text-zinc-400">{t.dex ?? "—"}</td>
                      <td className="num text-right"><a className="text-sky-400 hover:underline" target="_blank" rel="noreferrer" href={"https://solscan.io/tx/" + t.tx}>{short(t.pool)}</a></td>
                    </tr>
                  ))}
                  {!d.trades.length && <tr><td colSpan={5} className="py-3 text-center text-zinc-500">No recent trades returned.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-zinc-600">Sources: /onchain/networks/solana/wallets/{"{"}addr{"}"}/trades · /onchain/wallets/{"{"}addr{"}"}/pnl</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- app ----------
export default function App() {
  const now = useClock();
  const [health, setHealth] = useState<Any>(null);
  const [source, setSource] = useState("trending:1h");
  const [scr, setScr] = useState<Any>(null); const [scrErr, setScrErr] = useState<string | null>(null); const [scrLoading, setScrLoading] = useState(false);
  const [reg, setReg] = useState<Any>(null); const [regErr, setRegErr] = useState<string | null>(null);
  const [calls, setCalls] = useState<Any[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [wallet, setWallet] = useState<string | null>(null);
  const [filters, setFilters] = useState({ minLiq: 10000, minVol1h: 0, minBuy: 0, maxAge: 0, q: "" });
  const first = useRef(true);

  useEffect(() => { getJSON("/api/health").then(setHealth).catch(() => setHealth({ ok: false })); getJSON("/api/regime").then(setReg).catch((e) => setRegErr(String(e.message))); }, []);
  useEffect(() => {
    let live = true;
    const [src, dur] = source.split(":");
    const load = () => {
      setScrLoading(true);
      getJSON("/api/screener?source=" + src + "&duration=" + (dur ?? "1h") + "&minLiq=25000")
        .then((j) => { if (!live) return; setScr(j); setScrErr(null); if (first.current && j.pools?.length) { first.current = false; const best = [...j.pools].filter((p: Any) => (p.liquidityUsd ?? 0) >= 10000).sort((a: Any, b: Any) => b.score - a.score)[0] ?? j.pools[0]; setSel(best.address); } })
        .catch((e) => live && setScrErr(String(e.message))).finally(() => live && setScrLoading(false));
    };
    load(); const id = setInterval(load, 30000); return () => { live = false; clearInterval(id); };
  }, [source]);
  useEffect(() => { const f = () => getJSON<Any[]>("/api/calls").then(setCalls).catch(() => {}); f(); const id = setInterval(f, 4000); return () => clearInterval(id); }, []);

  const longTail = useMemo(() => {
    const ps: Any[] = (scr?.pools ?? []).filter((p: Any) => p.chg.h24 !== null);
    const sol = reg?.sol?.chg24h;
    const sorted = ps.map((p) => p.chg.h24 as number).sort((a, b) => a - b);
    return { total: sol === undefined || sol === null ? 0 : ps.length, beat: sol === undefined || sol === null ? 0 : ps.filter((p) => p.chg.h24 > sol).length, median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null };
  }, [scr, reg]);

  const keyOk = health?.coingecko?.keyConfigured;
  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090b]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-violet-500 text-sm font-black text-black">ST</div>
            <div>
              <div className="text-sm font-bold tracking-wide text-zinc-50">SOLANA TAPE TERMINAL</div>
              <div className="text-[11px] text-zinc-500">Real-time Solana liquidity, orderflow tape & whale execution</div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="num text-zinc-400">{now.toLocaleTimeString("en-GB", { hour12: false })}</span>
            <span className={"flex items-center gap-1.5 " + (keyOk ? "text-emerald-400" : "text-rose-400")}><span className={"h-2 w-2 rounded-full " + (keyOk ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-rose-500")} />{health ? (keyOk ? "LIVE · CoinGecko " + health.coingecko.plan.toUpperCase() + " API" : "API key missing") : "connecting…"}</span>
            <Attribution />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] space-y-3 px-4 py-3">
        <RegimeStrip reg={reg} err={regErr} longTail={longTail} />
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-12 xl:col-span-7">
            <Screener data={scr} loading={scrLoading} err={scrErr} source={source} setSource={setSource} selected={sel} onSelect={(p: Any) => setSel(p.address)} filters={filters} setFilters={setFilters} />
          </div>
          <div className="col-span-12 xl:col-span-5"><Inspector addr={sel} onWallet={setWallet} /></div>
        </div>
        <div className="grid grid-cols-12 gap-3">
          <Panel title="Crypto headlines · /news" className="col-span-12 lg:col-span-7">
            <ul className="divide-y divide-zinc-900">
              {(reg?.news ?? []).map((n: Any, i: number) => (
                <li key={i} className="flex items-start gap-3 px-3 py-2 text-[12px]"><span className="num w-8 shrink-0 text-zinc-600">{ago(n.at)}</span><a href={n.url} target="_blank" rel="noreferrer" className="text-zinc-300 hover:text-emerald-300">{n.title}</a><span className="ml-auto shrink-0 text-[10px] text-zinc-600">{n.source}</span></li>
              ))}
              {reg && !reg.news?.length && <li className="px-3 py-3 text-xs text-zinc-500">No headlines returned.</li>}
            </ul>
          </Panel>
          <Panel title="API call log (server-side proxy · key never leaves the server)" className="col-span-12 lg:col-span-5">
            <div className="max-h-[320px] overflow-auto">
              <table className="num w-full text-[10.5px]"><tbody>
                {calls.map((c, i) => (
                  <tr key={i} className="border-t border-zinc-900"><td className="px-3 py-1 text-zinc-600">{hhmmss(c.at)}</td><td className={c.status === 200 ? "text-emerald-400" : "text-rose-400"}>{c.status}</td><td className="max-w-[330px] truncate px-2 text-zinc-400" title={c.endpoint}>{c.endpoint.split("?")[0]}</td><td className="pr-3 text-right text-zinc-600">{c.cached ? "cache" : c.ms + "ms"}</td></tr>
                ))}
              </tbody></table>
            </div>
          </Panel>
        </div>
      </main>
      <footer className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 border-t border-zinc-900 px-4 py-4 text-[11px] text-zinc-500">
        <span>Solana Tape Terminal · built for the Long Tail Hackathon (CoinGecko API × Solana) · MIT · Not financial advice.</span>
        <span className="flex items-center gap-2">All market & on-chain data: <Attribution /></span>
      </footer>
      {wallet && <WalletDrawer addr={wallet} onClose={() => setWallet(null)} />}
    </div>
  );
}
