# 📈 Solana Tape Terminal

**Real-time Solana DEX liquidity screener, orderflow tape & whale execution terminal — powered by the CoinGecko API.**

Built for the **Long Tail Hackathon (CoinGecko API × Solana / Superteam)** — *Trading & Financial Markets* track.

> One dark-mode trading screen for active Solana DEX / memecoin / spot traders: find where liquidity and volume are surging right now, open any pool to watch the live buy/sell tape and whale prints, see who is actually making money on the token, and follow any whale wallet's live execution history and PnL — all framed by the current SOL market regime.

![Terminal overview](docs/screenshots/01-terminal-overview.png)

## Features

### 1. Multi-Pool Liquidity & Volume Surge Screener
- Three live feeds from CoinGecko onchain data on **Solana**: **Trending** (5m / 1h / 24h), **New pools**, and **Top volume (megafilter)**.
- Sortable / filterable columns: liquidity (USD), 5m / 1h / 24h volume, 1h buy/sell tx ratio, 1h & 24h price change, pool age, and the MLD score.
- Filters: min liquidity, min 1h volume, min buy %, max age, text search by pair or DEX. Auto-refresh every 30s.
- **Momentum & Liquidity Depth Score (MLD) — custom heuristic** (clearly labeled in the UI; *not* a CoinGecko metric), 0–100:

| Weight | Component | How it's computed |
|---|---|---|
| 30 | Liquidity depth | log10(reserve USD), $10K → 0, $5M → 1 |
| 20 | Turnover | 1h volume ÷ liquidity, saturates at 0.5× |
| 15 | Volume acceleration | (5m volume × 12) ÷ 1h volume, saturates at 2× |
| 15 | Buy pressure | 1h buys ÷ (buys + sells), 40% → 0, 65% → 1 |
| 10 | Price momentum | 1h price change, −20% → 0, +20% → 1 |
| 10 | Trader breadth | log10(1h unique traders), 10 → 0, 3,000 → 1 |

Caps: liquidity < $20K → max 35; pool younger than 1h → max 60. Pools with implausible reserves (≥ $1B, broken oracle) or < 50 txs in 24h are dropped as noise.

### 2. Live Pool & Whale Tape Inspector
- Click any pool → pool header (price, liquidity, FDV, 1h volume, MLD), **5-minute candles + volume** with whale prints overlaid.
- **Live tape** of the latest trades (emerald buys / rose sells, USD size, price, wallet), refreshed every 15s, with a *whales only* toggle.
- **Tape pressure** (buy vs sell USD of the returned tape) and **whale flow** (whale threshold, custom: max($500, 95th-percentile trade size)).
- **Top traders PnL leaderboard** for the pool's base token (realized / unrealized PnL, buy/sell counts, USD bought).
- Click any wallet (from the tape or the leaderboard) → **whale wallet drill-down**: live execution history and wallet PnL (realized, unrealized, tokens traded, best tokens).

![Pool inspector](docs/screenshots/02-pool-inspector-top-traders.png)

### 3. Solana Regime & Volatility Context
- 90 days of hourly SOL prices → price, 24h / 7d / 30d change, **7d & 30d annualized realized volatility**, 30d range position, and a custom regime label (Uptrend / Downtrend / Range × Vol expanding / compressing / stable).
- Solana majors strip (SOL, JUP, PYTH, RAY, BONK, WIF, JTO, ORCA) and a **long-tail rotation** gauge: how many screened pools beat SOL over 24h, median pool 24h change.
- Live crypto headlines.

![Whale wallet drill-down](docs/screenshots/03-whale-wallet-drilldown.png)

### 4. Trader UX
High-contrast #09090b black terminal, monospace tabular numbers, emerald/rose buy/sell coloring, zero placeholder data (empty states say "no data returned"), a live **API call log** (endpoint, HTTP status, latency) and visible **"Data by CoinGecko API"** attribution in header and footer.

## How the CoinGecko API is used

All calls go through the Express server (server/cg.ts). The API key is read from .env and only ever sent as a request header from the server — it is **never** sent to the browser, logged, or committed.

| Feature | Endpoint |
|---|---|
| Trending screener | GET /onchain/networks/solana/trending_pools?include=base_token,dex&duration={5m,1h,24h} |
| New pools screener | GET /onchain/networks/solana/new_pools?include=base_token,dex |
| Top-volume screener | GET /onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&reserve_in_usd_min=… |
| Pool header | GET /onchain/networks/solana/pools/{pool}?include=base_token,quote_token,dex |
| Live tape | GET /onchain/networks/solana/pools/{pool}/trades |
| 5m candles | GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5&limit=96 |
| Top traders | GET /onchain/networks/solana/tokens/{mint}/top_traders?traders=50&sort=realized_pnl_usd_desc |
| Wallet executions | GET /onchain/networks/solana/wallets/{wallet}/trades |
| Wallet PnL | GET /onchain/wallets/{wallet}/pnl?networks=solana |
| SOL regime | GET /coins/solana/market_chart/range?vs_currency=usd&from=…&to=… |
| Solana majors | GET /coins/markets?ids=solana,jupiter-exchange-solana,… |
| Headlines | GET /news |

Responses are cached briefly (10s–5min depending on the endpoint) to stay well within rate limits.

## How Solana is used

Everything in the screener, inspector and wallet views is **Solana on-chain DEX data** (Pump.fun / PumpSwap, Raydium, Orca, Meteora and more): Solana pool addresses, SPL token mints, real swap transactions (each wallet trade links to its transaction on Solscan), and Solana wallet addresses with their realized/unrealized PnL. The regime panel adds SOL and Solana-ecosystem majors as market context for long-tail rotation.

## Setup

Requirements: Node.js 20+ and a CoinGecko API key (Analyst / Lite / Pro plan for the onchain wallet & top-trader endpoints).

~~~bash
git clone https://github.com/Mikelson2611/solana-tape-terminal.git
cd solana-tape-terminal
npm install
cp .env.example .env      # then put your key in .env
npm run build
npm start                 # http://localhost:8789
~~~

Development (hot reload): npm run dev → UI on http://localhost:5175 (proxied to the API on 8789).

.env.example:

~~~
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_PLAN=pro        # or demo
PORT=8789
~~~

## Tech stack
TypeScript · Express (server-side API proxy) · React 19 · Vite · Tailwind CSS v4. No database, no extra API keys.

## Project structure
~~~
server/cg.ts      CoinGecko client (key handling, cache, call log)
server/score.ts   pool normalization + MLD custom heuristic
server/index.ts   /api/screener, /api/pool/:addr, /api/wallet/:addr, /api/regime, /api/calls
web/App.tsx       terminal UI
~~~

## Disclaimer
Analytics tool only — not financial advice. MLD score, whale threshold and regime labels are custom heuristics.

## License
MIT — see LICENSE. Market and on-chain data by [CoinGecko API](https://www.coingecko.com/en/api).
