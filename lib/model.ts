// Token Radar's scoring model (radar-3): trained on the snapshot's own token record, tested held-out.
//
// What the board holds: every protocol on the snapshot's watchlist — the floor, never the ceiling —
// plus the strongest pre-token protocols below that floor, picked by the model's own numbers. A
// protocol counts as pre-token when its record shows no market cap, no CoinGecko id and no symbol.
// Protocols whose token already trades are kept in a separate live view at their market values and
// never enter the ranking. The snapshot's wording is kept throughout: a board protocol "records no
// token", which is what DefiLlama's record shows, not proof that none exists.
//
// How a protocol is scored (scoreProtocol): two fitted models, each term placed where held-out
// testing says it works, then multiplied.
//   value if launched  a Huber-robust size curve fitted on the snapshot's 119 non-CEX protocols
//                      with a recorded market cap: log(mcap) on log10(TVL) and its square, plus a
//                      shrunk per-category peer offset (median residual, shrunk n/(n+24)). Growth,
//                      age and chains were tested here and dropped: they raised held-out error.
//   token odds         a ridge logistic model of "records a token" over all 758 protocols:
//                      the category's shrunk token rate, size, age with no token, chain count,
//                      seven-day growth and category dominance. Cross-sectional peer prevalence
//                      used as a 12-month odds proxy; the dashboard states that limit plainly.
//   implied (EV)       value if launched x token odds, rounded to whole dollars.
// Validation is 5-fold cross-validation, stratified, every protocol held out once (and a second
// seed as a repeat check): the dashboard's evidence card reports the out-of-fold numbers exactly
// as computed here, beside the radar-2 heuristic scored on the same rows. Bootstrap resampling of
// the training rows (400 draws, fixed seed) refits the value model and re-ranks the board, giving
// each row an honest rank range. Names are never special-cased: one pipeline scores every row.

/** The whole snapshot document, as the sealed input carries it. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  watchlist: string[];
  protocols: SnapshotProtocol[];
}

/** One protocol's record: exactly the ten fields the snapshot carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  tvl_usd: number;
  change_7d: number | null;
  category: string | null;
  chains: string[];
  listed_at: string | null;
  mcap_usd: number | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries, by implied value. */
export const EARLY_LIMIT = 220;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_LIMIT = 24;

/** One farm-plan step: what to do, what it costs, how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** Costed farm economics for one row: the verdict's arithmetic, shown in full. */
export interface FarmEconomics {
  stake_usd: number;
  gas_per_tx_usd: number;
  tx_count: number;
  gas_cost_usd: number;
  time_hours: number;
  time_cost_usd: number;
  total_cost_usd: number;
  pool_pct: number;
  reward_ev_usd: number;
  net_ev_usd: number;
  breakeven_stake_usd: number | null;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
}

/** One row's model breakdown: every number the dashboard shows. */
export interface ModelBreakdown {
  age_days: number | null;
  log10_tvl_centered: number;
  size_curve_log: number;
  peer_offset_log: number;
  peer_category_n: number;
  value_if_launched_usd: number;
  token_odds: number;
  odds_category_rate: number;
  ev_p10_usd: number;
  ev_p90_usd: number;
  rank_p10: number;
  rank_p90: number;
  farm: FarmEconomics;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  token_status: 'pre-token';
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  mcap_usd: number | null;
  gecko_id: string | null;
  symbol: string | null;
  model: ModelBreakdown;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  mcap_usd: number | null;
  value_if_launched_usd: number;
  token_odds: number;
  odds_category_rate: number;
  peer_offset_log: number;
  peer_category_n: number;
  ev_p10_usd: number;
  ev_p90_usd: number;
  rank_p10: number;
  rank_p90: number;
  farm: FarmEconomics;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  category: string | null;
  chains: string[];
}

/** Held-out metrics for the value model and the radar-2 baseline, on the same rows. */
export interface ValueMetrics {
  mae_log: number;
  r2_log: number;
  auc_mcap: number;
  auc_ratio: number;
}

/** One ablation line: a model variant and its held-out error. */
export interface AblationLine {
  variant: string;
  mae_log: number;
  kept: boolean;
}

/** The validation record the evidence card renders, computed by crossValidate. */
export interface Validation {
  value_train_n: number;
  value_folds: number;
  value_v3: ValueMetrics;
  value_v3_seed2_mae_log: number;
  value_radar2: ValueMetrics;
  value_ablation: AblationLine[];
  odds_n: number;
  odds_base_rate: number;
  odds_brier_base: number;
  odds_brier_cat_only: number;
  odds_brier: number;
  odds_auc: number;
  bootstrap_draws: number;
  scatter: Array<[number, number]>;
}

/** The fitted coefficients the page needs to recompute a row and check it against the board. */
export interface FittedModel {
  value_beta: number[];
  peer_offsets: Record<string, number>;
  peer_counts: Record<string, number>;
  odds_beta: number[];
  odds_category_rates: Record<string, number>;
  odds_base_rate: number;
  category_max_tvl: Record<string, number>;
}

/** Everything the dashboard renders: the board, the live set, the fit and its validation. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fitted: FittedModel;
  validation: Validation;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 86_400_000;

/** Keep `n` inside [`lo`, `hi`]. */
function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/** Round to four decimals, for the figures the dashboard shows. */
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** The number, or `fallback` when it is not a finite number. */
function asFinite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` to `asOf`, never below zero; null when a date is missing or bad. */
export function ageInDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / MS_PER_DAY));
}

/* ---------- deterministic randomness and small linear algebra ---------- */

/** A seeded PRNG (mulberry32): every shuffle and bootstrap draw is reproducible byte for byte. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shuffle a copy in place with the seeded PRNG (Fisher-Yates). */
function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Solve A x = b by Gauss-Jordan with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    const swap = M[c]!;
    M[c] = M[piv]!;
    M[piv] = swap;
    const d = M[c]![c]!;
    for (let j = c; j <= n; j++) M[c]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      for (let j = c; j <= n; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  return M.map((row) => row[n]!);
}

/** Dot product. */
function dot(x: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i]! * b[i]!;
  return s;
}

/** Median of a list (upper median on even counts, matching the validation record). */
function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Weighted ridge regression; the intercept is never penalised. */
function ridgeFit(X: number[][], y: number[], lambda: number, w: number[] | null): number[] {
  const k = X[0]!.length;
  const A: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
  const b: number[] = Array(k).fill(0);
  X.forEach((x, i) => {
    const wi = w === null ? 1 : w[i]!;
    for (let a = 0; a < k; a++) {
      b[a]! += wi * x[a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c]! += wi * x[a]! * x[c]!;
    }
  });
  for (let a = 1; a < k; a++) A[a]![a]! += lambda;
  return solve(A, b);
}

/** Huber-robust ridge fit by IRLS: outliers (dead or moonshot tokens) cannot bend the curve. */
function huberFit(X: number[][], y: number[], lambda: number, delta: number): number[] {
  let beta = ridgeFit(X, y, lambda, null);
  for (let it = 0; it < 40; it++) {
    const res = y.map((yi, i) => yi - dot(X[i]!, beta));
    const med = median(res);
    const mad = median(res.map((r) => Math.abs(r - med))) * 1.4826 || 1;
    const w = res.map((r) => {
      const u = Math.abs(r) / (delta * mad);
      return u <= 1 ? 1 : 1 / u;
    });
    const next = ridgeFit(X, y, lambda, w);
    const shift = Math.max(...next.map((v, i) => Math.abs(v - beta[i]!)));
    beta = next;
    if (shift < 1e-9) break;
  }
  return beta;
}

/** Ridge logistic regression by Newton steps (IRLS). */
function logitFit(X: number[][], y: number[], lambda: number): number[] {
  const k = X[0]!.length;
  const beta: number[] = Array(k).fill(0);
  for (let it = 0; it < 50; it++) {
    const A: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
    const g: number[] = Array(k).fill(0);
    X.forEach((x, i) => {
      const p = 1 / (1 + Math.exp(-dot(x, beta)));
      const w = Math.max(p * (1 - p), 1e-9);
      for (let a = 0; a < k; a++) {
        g[a]! += x[a]! * (y[i]! - p);
        for (let c = 0; c < k; c++) A[a]![c]! += w * x[a]! * x[c]!;
      }
    });
    for (let a = 1; a < k; a++) {
      A[a]![a]! += lambda;
      g[a]! -= lambda * beta[a]!;
    }
    const step = solve(A, g);
    let mx = 0;
    for (let a = 0; a < k; a++) {
      beta[a]! += step[a]!;
      mx = Math.max(mx, Math.abs(step[a]!));
    }
    if (mx < 1e-10) break;
  }
  return beta;
}

/* ---------- features ---------- */

/** The biggest TVL in each category, across the whole snapshot. */
export function categoryLeaders(protocols: SnapshotProtocol[]): Map<string, number> {
  const leaders = new Map<string, number>();
  for (const p of protocols) {
    if (p.category === null) continue;
    const best = leaders.get(p.category);
    if (best === undefined || p.tvl_usd > best) leaders.set(p.category, p.tvl_usd);
  }
  return leaders;
}

/** A protocol's category key: the snapshot's category, or 'Other' when it names none. */
function catKey(p: SnapshotProtocol): string {
  return p.category ?? 'Other';
}

/** The features both models read, all from the protocol's own snapshot record. */
interface Features {
  ltc: number;
  ltc2: number;
  growth: number;
  ageLog: number;
  ageMiss: number;
  chainsLog: number;
  dominance: number;
}

function featuresOf(p: SnapshotProtocol, asOf: string, leaders: Map<string, number>): Features {
  const ltc = Math.log10(Math.max(p.tvl_usd, 1)) - 8;
  const age = ageInDays(asOf, p.listed_at);
  const leader = p.category === null ? undefined : leaders.get(p.category);
  return {
    ltc,
    ltc2: ltc * ltc,
    growth: clamp(asFinite(p.change_7d, 0), -60, 150) / 100,
    ageLog: Math.log1p((age ?? 365) / 365),
    ageMiss: age === null ? 1 : 0,
    chainsLog: Math.log1p(p.chains.length),
    dominance: leader === undefined || leader <= 0 ? 0 : p.tvl_usd / leader,
  };
}

/** The value model's design row for a column set (ablation variants share this). */
function valueRow(f: Features, cols: string[]): number[] {
  const pick: Record<string, number> = {
    ltc: f.ltc,
    ltc2: f.ltc2,
    growth: f.growth,
    ageLog: f.ageLog,
    ageMiss: f.ageMiss,
    chainsLog: f.chainsLog,
    dominance: f.dominance,
  };
  return [1, ...cols.map((c) => pick[c]!)];
}

/* ---------- the value model ---------- */

const VALUE_COLS = ['ltc', 'ltc2'];
const VALUE_LAMBDA = 20;
const VALUE_DELTA = 1.345;
const PEER_SHRINK_K = 24;
const PEER_MIN_N = 3;

/** One training row for the value model: a protocol with a recorded, positive market cap. */
interface ValueRow {
  p: SnapshotProtocol;
  f: Features;
  y: number;
}

/** The training set: non-CEX protocols with mcap > 0 (CEX rows are never ranked, so never fitted). */
function valueTrainingSet(snapshot: Snapshot, leaders: Map<string, number>): ValueRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .map((p) => ({ p, f: featuresOf(p, snapshot.as_of, leaders), y: Math.log(p.mcap_usd!) }));
}

/** Shrunk per-category peer offsets: median residual scaled by n/(n+K), small categories read zero. */
function peerOffsets(rows: ValueRow[], beta: number[], cols: string[]): Map<string, { offset: number; n: number }> {
  const byCat = new Map<string, number[]>();
  for (const r of rows) {
    const res = r.y - dot(valueRow(r.f, cols), beta);
    const list = byCat.get(catKey(r.p)) ?? [];
    list.push(res);
    byCat.set(catKey(r.p), list);
  }
  const out = new Map<string, { offset: number; n: number }>();
  for (const [cat, res] of byCat) {
    const n = res.length;
    out.set(cat, { offset: n >= PEER_MIN_N ? (median(res) * n) / (n + PEER_SHRINK_K) : 0, n });
  }
  return out;
}

/** A fitted value model: curve coefficients plus peer offsets. */
interface ValueModel {
  beta: number[];
  peers: Map<string, { offset: number; n: number }>;
}

function fitValueModel(rows: ValueRow[], cols: string[] = VALUE_COLS, withPeers = true): ValueModel {
  const beta = huberFit(rows.map((r) => valueRow(r.f, cols)), rows.map((r) => r.y), VALUE_LAMBDA, VALUE_DELTA);
  return { beta, peers: withPeers ? peerOffsets(rows, beta, cols) : new Map() };
}

/** log(value if launched) for one protocol under a fitted value model. */
function predictLogValue(model: ValueModel, p: SnapshotProtocol, f: Features, cols: string[] = VALUE_COLS): number {
  const peer = model.peers.get(catKey(p));
  return dot(valueRow(f, cols), model.beta) + (peer === undefined ? 0 : peer.offset);
}

/* ---------- the token-odds model ---------- */

const ODDS_LAMBDA = 4;
const ODDS_SHRINK_ALPHA = 8;

/** Whether the record shows a token: a CoinGecko id or a symbol. */
function recordsToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Shrunk per-category token rates: (tokens + base x alpha) / (n + alpha). */
function categoryTokenRates(rows: SnapshotProtocol[]): { rates: Map<string, number>; base: number } {
  const byCat = new Map<string, { s: number; n: number }>();
  let total = 0;
  for (const p of rows) {
    const y = recordsToken(p) ? 1 : 0;
    total += y;
    const cell = byCat.get(catKey(p)) ?? { s: 0, n: 0 };
    cell.s += y;
    cell.n += 1;
    byCat.set(catKey(p), cell);
  }
  const base = rows.length === 0 ? 0 : total / rows.length;
  const rates = new Map<string, number>();
  for (const [cat, cell] of byCat) rates.set(cat, (cell.s + base * ODDS_SHRINK_ALPHA) / (cell.n + ODDS_SHRINK_ALPHA));
  return { rates, base };
}

/** The odds model's design row: category logit, size, age, chains, growth, dominance. */
function oddsRow(f: Features, catRate: number): number[] {
  const r = clamp(catRate, 0.001, 0.999);
  return [1, Math.log(r / (1 - r)), f.ltc, f.ageLog, f.ageMiss, f.chainsLog, f.growth, f.dominance];
}

/** A fitted odds model. */
interface OddsModel {
  beta: number[];
  rates: Map<string, number>;
  base: number;
}

function fitOddsModel(snapshot: Snapshot, leaders: Map<string, number>): OddsModel {
  const { rates, base } = categoryTokenRates(snapshot.protocols);
  const X = snapshot.protocols.map((p) => oddsRow(featuresOf(p, snapshot.as_of, leaders), rates.get(catKey(p)) ?? base));
  const y = snapshot.protocols.map((p) => (recordsToken(p) ? 1 : 0));
  return { beta: logitFit(X, y, ODDS_LAMBDA), rates, base };
}

/** Token odds for one protocol, clamped to [0.02, 0.95]: no peer record justifies certainty. */
function predictOdds(model: OddsModel, p: SnapshotProtocol, f: Features): number {
  const rate = model.rates.get(catKey(p)) ?? model.base;
  const z = dot(oddsRow(f, rate), model.beta);
  return clamp(1 / (1 + Math.exp(-z)), 0.02, 0.95);
}

/* ---------- held-out validation ---------- */

/** Stratified folds: shuffled within each category (seeded), dealt round-robin into k folds. */
function stratifiedFolds<T extends { p: SnapshotProtocol }>(rows: T[], k: number, seed: number): T[][] {
  const rand = rng(seed);
  const byCat = new Map<string, T[]>();
  for (const r of rows) {
    const list = byCat.get(catKey(r.p)) ?? [];
    list.push(r);
    byCat.set(catKey(r.p), list);
  }
  const folds: T[][] = Array.from({ length: k }, () => []);
  for (const cat of [...byCat.keys()].sort()) {
    const arr = shuffled(byCat.get(cat)!.slice().sort((a, b) => (a.p.slug < b.p.slug ? -1 : 1)), rand);
    arr.forEach((r, i) => folds[i % k]!.push(r));
  }
  return folds;
}

/** AUC of scores against binary labels (ties count half). */
function auc(scores: number[], labels: number[]): number {
  let wins = 0;
  let np = 0;
  let nn = 0;
  for (let i = 0; i < labels.length; i++) (labels[i] === 1 ? np++ : nn++);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== 1) continue;
    for (let j = 0; j < labels.length; j++) {
      if (labels[j] !== 0) continue;
      wins += scores[i]! > scores[j]! ? 1 : scores[i] === scores[j] ? 0.5 : 0;
    }
  }
  return np === 0 || nn === 0 ? 0.5 : wins / (np * nn);
}

/** Value metrics from log-space predictions: MAE, R2, and AUCs for mcap level and mcap/TVL ratio. */
function valueMetrics(rows: ValueRow[], predLog: Map<string, number>): ValueMetrics {
  const n = rows.length;
  const pred = rows.map((r) => predLog.get(r.p.slug)!);
  const mae = pred.reduce((s, v, i) => s + Math.abs(v - rows[i]!.y), 0) / n;
  const ym = rows.reduce((s, r) => s + r.y, 0) / n;
  const ssr = pred.reduce((s, v, i) => s + (v - rows[i]!.y) ** 2, 0);
  const sst = rows.reduce((s, r) => s + (r.y - ym) ** 2, 0);
  const medMcap = median(rows.map((r) => r.p.mcap_usd!));
  const medRatio = median(rows.map((r) => r.p.mcap_usd! / r.p.tvl_usd));
  return {
    mae_log: round4(mae),
    r2_log: round4(1 - ssr / sst),
    auc_mcap: round4(auc(pred, rows.map((r) => (r.p.mcap_usd! > medMcap ? 1 : 0)))),
    auc_ratio: round4(auc(pred.map((v, i) => Math.exp(v) / rows[i]!.p.tvl_usd), rows.map((r) => (r.p.mcap_usd! / r.p.tvl_usd > medRatio ? 1 : 0)))),
  };
}

/** Out-of-fold predictions for a value-model variant: every row predicted by a model that never saw it. */
function valueOof(rows: ValueRow[], cols: string[], withPeers: boolean, seed: number): Map<string, number> {
  const folds = stratifiedFolds(rows, 5, seed);
  const pred = new Map<string, number>();
  for (const test of folds) {
    const testSlugs = new Set(test.map((r) => r.p.slug));
    const train = rows.filter((r) => !testSlugs.has(r.p.slug));
    const model = fitValueModel(train, cols, withPeers);
    for (const r of test) pred.set(r.p.slug, predictLogValue(model, r.p, r.f, cols));
  }
  return pred;
}

/** The radar-2 heuristic, kept only as the baseline the evidence card compares against. */
function radar2Implied(p: SnapshotProtocol, asOf: string, leaders: Map<string, number>): number {
  const g = clamp(asFinite(p.change_7d, 0), -60, 150);
  const growth = 1 + (g / 100) * (g < 0 ? 0.35 : 0.6);
  const age = ageInDays(asOf, p.listed_at);
  const maturity = 0.55 + 0.45 * Math.sqrt(clamp(age ?? 365, 0, 1460) / 1460);
  const chains = 1 + clamp(p.chains.length - 1, 0, 7) * 0.03;
  const leader = p.category === null ? undefined : leaders.get(p.category);
  const dominance = leader === undefined || leader <= 0 ? 1 : 0.85 + 0.3 * (p.tvl_usd / leader);
  return Math.max(1, Math.round(p.tvl_usd * 0.25 * growth * maturity * chains * dominance));
}

/** Odds cross-validation: Brier and AUC out-of-fold, against the base rate and category-only rates. */
function oddsValidation(snapshot: Snapshot, leaders: Map<string, number>): {
  base: number;
  brierBase: number;
  brierCatOnly: number;
  brier: number;
  aucValue: number;
} {
  const rows = snapshot.protocols.map((p) => ({ p }));
  const rand = rng(4242);
  const foldOf = new Map<string, number>();
  for (const yv of [0, 1]) {
    const arr = shuffled(
      rows.filter((r) => (recordsToken(r.p) ? 1 : 0) === yv).sort((a, b) => (a.p.slug < b.p.slug ? -1 : 1)),
      rand,
    );
    arr.forEach((r, i) => foldOf.set(r.p.slug, i % 5));
  }
  const predFull = new Map<string, number>();
  const predCat = new Map<string, number>();
  for (let f = 0; f < 5; f++) {
    const train = snapshot.protocols.filter((p) => foldOf.get(p.slug) !== f);
    const test = snapshot.protocols.filter((p) => foldOf.get(p.slug) === f);
    const { rates, base } = categoryTokenRates(train);
    const X = train.map((p) => oddsRow(featuresOf(p, snapshot.as_of, leaders), rates.get(catKey(p)) ?? base));
    const beta = logitFit(X, train.map((p) => (recordsToken(p) ? 1 : 0)), ODDS_LAMBDA);
    for (const p of test) {
      const rate = rates.get(catKey(p)) ?? base;
      predCat.set(p.slug, rate);
      predFull.set(p.slug, 1 / (1 + Math.exp(-dot(oddsRow(featuresOf(p, snapshot.as_of, leaders), rate), beta))));
    }
  }
  const y = snapshot.protocols.map((p) => (recordsToken(p) ? 1 : 0));
  const base = y.reduce((s: number, v) => s + v, 0) / y.length;
  const brierOf = (pred: Map<string, number>) =>
    snapshot.protocols.reduce((s, p, i) => s + (pred.get(p.slug)! - y[i]!) ** 2, 0) / y.length;
  return {
    base: round4(base),
    brierBase: round4(y.reduce((s: number, v) => s + (base - v) ** 2, 0) / y.length),
    brierCatOnly: round4(brierOf(predCat)),
    brier: round4(brierOf(predFull)),
    aucValue: round4(auc(snapshot.protocols.map((p) => predFull.get(p.slug)!), y)),
  };
}

/** The full validation record: value CV (two seeds), ablation, radar-2 baseline, odds CV. */
export function crossValidate(snapshot: Snapshot, leaders: Map<string, number>): Validation {
  const rows = valueTrainingSet(snapshot, leaders);
  const seed = 20261208;
  const variants: Array<{ variant: string; cols: string[]; peers: boolean; kept: boolean }> = [
    { variant: 'size curve only', cols: ['ltc', 'ltc2'], peers: false, kept: false },
    { variant: 'size + growth', cols: ['ltc', 'ltc2', 'growth'], peers: false, kept: false },
    { variant: 'size + growth + age', cols: ['ltc', 'ltc2', 'growth', 'ageLog', 'ageMiss'], peers: false, kept: false },
    { variant: 'size + growth + age + chains', cols: ['ltc', 'ltc2', 'growth', 'ageLog', 'ageMiss', 'chainsLog'], peers: false, kept: false },
    { variant: 'size + growth + age + chains + dominance', cols: ['ltc', 'ltc2', 'growth', 'ageLog', 'ageMiss', 'chainsLog', 'dominance'], peers: false, kept: false },
    { variant: 'size curve + peer offsets (shipped)', cols: VALUE_COLS, peers: true, kept: true },
  ];
  const ablation: AblationLine[] = variants.map((v) => ({
    variant: v.variant,
    mae_log: valueMetrics(rows, valueOof(rows, v.cols, v.peers, seed)).mae_log,
    kept: v.kept,
  }));
  const shipped = valueMetrics(rows, valueOof(rows, VALUE_COLS, true, seed));
  const seed2 = valueMetrics(rows, valueOof(rows, VALUE_COLS, true, 99));
  const radar2Pred = new Map(rows.map((r) => [r.p.slug, Math.log(radar2Implied(r.p, snapshot.as_of, leaders))]));
  const odds = oddsValidation(snapshot, leaders);
  return {
    value_train_n: rows.length,
    value_folds: 5,
    value_v3: shipped,
    value_v3_seed2_mae_log: seed2.mae_log,
    value_radar2: valueMetrics(rows, radar2Pred),
    value_ablation: ablation,
    odds_n: snapshot.protocols.length,
    odds_base_rate: odds.base,
    odds_brier_base: odds.brierBase,
    odds_brier_cat_only: odds.brierCatOnly,
    odds_brier: odds.brier,
    odds_auc: odds.aucValue,
    bootstrap_draws: BOOTSTRAP_DRAWS,
    scatter: rows.map((r) => [round4(r.f.ltc), round4(r.y)] as [number, number]),
  };
}

/* ---------- scoring ---------- */

const BOOTSTRAP_DRAWS = 400;

/** A name ending in a release marker is a pool of another protocol, not a protocol of its own. */
const RELEASE_SUFFIX = /\s([Vv]\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol's record shows no token at all. */
export function hasNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether the board may rank a protocol: pre-token, not an exchange, not a versioned pool. */
export function canRank(p: SnapshotProtocol): boolean {
  return hasNoToken(p) && p.category !== 'CEX' && !RELEASE_SUFFIX.test(p.name);
}

/** The snapshot's protocols, looked up by slug. */
function slugIndex(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  const index = new Map<string, SnapshotProtocol>();
  for (const p of protocols) index.set(p.slug, p);
  return index;
}

/** Slug order as a tie-break: the earlier slug wins, so every sort is total. */
function bySlugAsc(a: { slug: string }, b: { slug: string }): number {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** One scored candidate before ranking: value, odds, EV. */
interface Scored {
  p: SnapshotProtocol;
  f: Features;
  valueIf: number;
  odds: number;
  ev: number;
}

function scoreWith(value: ValueModel, odds: OddsModel, p: SnapshotProtocol, f: Features): Scored {
  const valueIf = Math.exp(predictLogValue(value, p, f));
  const o = predictOdds(odds, p, f);
  return { p, f, valueIf, odds: o, ev: valueIf * o };
}

/**
 * Bootstrap rank ranges: resample the value training rows with replacement (fixed seed), refit,
 * re-score and re-rank the board candidates; each row keeps its 10th-90th percentile rank and EV.
 * Odds stay at their full fit: the resampled uncertainty shown is the value model's, stated as such.
 */
function bootstrapRanges(
  train: ValueRow[],
  odds: OddsModel,
  candidates: Array<{ p: SnapshotProtocol; f: Features }>,
): Map<string, { rankP10: number; rankP90: number; evP10: number; evP90: number }> {
  const rand = rng(777001);
  const ranks = new Map<string, number[]>();
  const evs = new Map<string, number[]>();
  for (const c of candidates) {
    ranks.set(c.p.slug, []);
    evs.set(c.p.slug, []);
  }
  for (let b = 0; b < BOOTSTRAP_DRAWS; b++) {
    const sample: ValueRow[] = [];
    for (let i = 0; i < train.length; i++) sample.push(train[Math.floor(rand() * train.length)]!);
    const model = fitValueModel(sample);
    const scored = candidates
      .map((c) => scoreWith(model, odds, c.p, c.f))
      .sort((a, z) => z.ev - a.ev || bySlugAsc(a.p, z.p));
    scored.forEach((s, i) => {
      ranks.get(s.p.slug)!.push(i + 1);
      evs.get(s.p.slug)!.push(s.ev);
    });
  }
  const pct = (values: number[], q: number) => {
    const s = values.slice().sort((a, z) => a - z);
    return s[clamp(Math.floor(q * s.length), 0, s.length - 1)]!;
  };
  const out = new Map<string, { rankP10: number; rankP90: number; evP10: number; evP90: number }>();
  for (const c of candidates) {
    out.set(c.p.slug, {
      rankP10: pct(ranks.get(c.p.slug)!, 0.1),
      rankP90: pct(ranks.get(c.p.slug)!, 0.9),
      evP10: Math.max(1, Math.round(pct(evs.get(c.p.slug)!, 0.1))),
      evP90: Math.max(1, Math.round(pct(evs.get(c.p.slug)!, 0.9))),
    });
  }
  return out;
}

/* ---------- costed farm economics ---------- */

/** Chains where one transaction costs about a dollar or less. */
const CHEAP_CHAIN_LIST = [
  'Abstract', 'Aptos', 'Arbitrum', 'Avalanche', 'Base', 'Berachain', 'Binance', 'Blast',
  'Celo', 'Fantom', 'Gnosis', 'Hyperliquid L1', 'Ink', 'Linea', 'Mantle', 'MegaETH',
  'Mode', 'Monad', 'NEAR', 'Optimism', 'Polygon', 'Scroll', 'Sei', 'Solana', 'Sonic',
  'Starknet', 'Sui', 'Taiko', 'Tron', 'Unichain', 'World Chain', 'Zora', 'zkSync Era',
];
const CHEAP_CHAINS = new Set(CHEAP_CHAIN_LIST);

/** The cheapest chain to farm a protocol on, and what one transaction there costs in dollars. */
export function cheapestChain(p: SnapshotProtocol): { chain: string; gasUsd: number; gas: string } {
  for (const c of p.chains) {
    if (CHEAP_CHAINS.has(c)) return { chain: c, gasUsd: 1, gas: 'around $1 in gas' };
  }
  if (p.chains.includes('Ethereum')) return { chain: 'Ethereum', gasUsd: 12, gas: 'around $12 in gas' };
  if (p.chains.length > 0) return { chain: p.chains[0]!, gasUsd: 3, gas: 'around $3 in gas' };
  return { chain: 'its main chain', gasUsd: 3, gas: 'around $3 in gas' };
}

/** Stake size by TVL tier: the bigger the protocol, the larger the position worth taking. */
const STAKE_TIERS: Array<[number, number]> = [
  [5_000_000_000, 250],
  [1_000_000_000, 150],
  [100_000_000, 100],
];

/** How much capital one farm position needs, from the protocol's own TVL. */
function stakeSizeFor(p: SnapshotProtocol): number {
  for (const [floor, size] of STAKE_TIERS) {
    if (p.tvl_usd >= floor) return size;
  }
  return 50;
}

/** Hold window by age tier: younger protocols get a longer qualifying window. */
const HOLD_TIERS: Array<[number, number]> = [
  [180, 60],
  [365, 45],
];

/** How long to hold, from the protocol's age; an unknown age holds the standard window. */
function holdWindowFor(age: number | null): number {
  if (age === null) return 30;
  for (const [under, days] of HOLD_TIERS) {
    if (age < under) return days;
  }
  return 30;
}

/** Farmer-pool assumption: 5% of value-if-launched reaches farmers, split pro-rata by capital. */
export const FARM_POOL_PCT = 5;
/** Time is costed at $5 an hour, stated wherever a verdict is shown. */
export const TIME_RATE_USD = 5;

/**
 * The verdict's arithmetic. Costs: gas for setup (2 tx), one qualifying tx a week, exit (2 tx),
 * plus time at $5/h; the stake itself is recoverable capital, shown separately, never a cost.
 * Reward EV is the conservative pro-rata floor: pool x EV x stake/TVL. The breakeven stake is
 * the capital at which that floor exactly covers costs. FARM: breakeven at or under $1,000;
 * MARGINAL: at or under $5,000; SKIP: above that — capital-heavy at this TVL.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, ev: number): FarmEconomics {
  const { gasUsd } = cheapestChain(p);
  const stake = stakeSizeFor(p);
  const hold = holdWindowFor(age);
  const weeks = Math.ceil(hold / 7);
  const txCount = 2 + weeks + 2;
  const gasCost = txCount * gasUsd;
  const timeHours = 0.25 + weeks * (10 / 60) + 0.25 + 5 / 60;
  const timeCost = timeHours * TIME_RATE_USD;
  const totalCost = gasCost + timeCost;
  const rewardEv = (FARM_POOL_PCT / 100) * ev * (stake / Math.max(p.tvl_usd, 1));
  const perDollar = (FARM_POOL_PCT / 100) * ev / Math.max(p.tvl_usd, 1);
  const breakeven = perDollar > 0 ? totalCost / perDollar : null;
  const verdict: FarmEconomics['verdict'] =
    breakeven !== null && breakeven <= 1000 ? 'FARM' : breakeven !== null && breakeven <= 5000 ? 'MARGINAL' : 'SKIP';
  return {
    stake_usd: stake,
    gas_per_tx_usd: gasUsd,
    tx_count: txCount,
    gas_cost_usd: round4(gasCost),
    time_hours: round4(timeHours),
    time_cost_usd: round4(timeCost),
    total_cost_usd: round4(totalCost),
    pool_pct: FARM_POOL_PCT,
    reward_ev_usd: round4(rewardEv),
    net_ev_usd: round4(rewardEv - totalCost),
    breakeven_stake_usd: breakeven === null ? null : Math.round(breakeven),
    verdict,
  };
}

/* ---------- farm plans ---------- */

/** A category matcher: does this lowercased category belong to the rule? */
type CategoryMatch = (category: string) => boolean;

/** Matches when the category contains any of the words. */
function hasAny(...words: string[]): CategoryMatch {
  return (c) => words.some((w) => c.includes(w));
}

/** Matches only the exact category. */
function isExactly(word: string): CategoryMatch {
  return (c) => c === word;
}

/** One rule of the action playbook: which categories it fits, and the step it writes. */
interface ActionRule {
  match: CategoryMatch;
  write: (name: string, capital: number, chain: string) => string;
}

/**
 * The action playbook, scanned top to bottom: the first rule whose category matches writes the
 * protocol's main step. Every rule is a shape of protocol, never a name.
 */
const ACTION_RULES: ActionRule[] = [
  { match: hasAny('lend', 'cdp', 'collateral'), write: (n, c, ch) => `Lend $${c} in USDC on ${n} over ${ch} and leave the supply working.` },
  { match: hasAny('dex'), write: (n, c, ch) => `Add $${c} of liquidity to ${n}'s deepest pool on ${ch} and leave it earning fees.` },
  { match: hasAny('yield'), write: (n, c, ch) => `Put $${c} of USDC into ${n}'s largest yield vault on ${ch} and hold the vault shares.` },
  { match: hasAny('bridge'), write: (n, c, ch) => `Move $${c} of USDC to ${ch} using ${n}, then put the bridged funds to work in its app.` },
  { match: hasAny('liquid staking', 'staking pool', 'restak'), write: (n, c, ch) => `Stake $${c} of the chain's staking asset via ${n} on ${ch} and hold on to the receipt token.` },
  { match: hasAny('perpetual', 'derivative', 'basis trading'), write: (n, c, ch) => `Post $${c} of USDC as margin on ${n} and open a single small hedged position.` },
  { match: hasAny('prediction'), write: (n, c, ch) => `Top up $${c} and take one position in a market on ${n}.` },
  { match: hasAny('curator', 'allocator'), write: (n, c, ch) => `Place $${c} into a ${n} vault on ${ch} and keep the vault shares.` },
  { match: hasAny('stable'), write: (n, c, ch) => `Mint or hold $${c} of the stable asset through ${n} on ${ch}.` },
  { match: hasAny('rwa'), write: (n, c, ch) => `Mint $${c} of the protocol's yield-bearing asset on ${ch} and keep holding it.` },
  { match: hasAny('insurance'), write: (n, c, ch) => `Buy $${c} of coverage from ${n} on ${ch} and keep the policy active.` },
  { match: isExactly('chain'), write: (n, c, _ch) => `Bridge $${c} of USDC onto ${n} and try its flagship app once.` },
  { match: hasAny('payment'), write: (n, c, ch) => `Route $${c} through ${n}'s payment rails on ${ch} and save the receipt.` },
  { match: hasAny('governance'), write: (n, c, ch) => `Put $${c} into ${n}'s governance vault on ${ch} and cast a vote.` },
  { match: hasAny('cedefi'), write: (n, c, ch) => `Place $${c} into ${n}'s CeDeFi vault on ${ch} and keep the shares.` },
];

/** The fallback action for a category no rule fits. */
const DEFAULT_ACTION = (n: string, c: number, ch: string): string =>
  `Deposit $${c} of USDC into ${n} on ${ch} and leave the position open.`;

/** One rule of a text playbook: which categories it fits, and the line it gives. */
interface TextRule {
  match: CategoryMatch;
  text: string;
}

/** The weekly playbook: what keeps a position looking alive, fitted to the category. */
const WEEKLY_RULES: TextRule[] = [
  { match: hasAny('lend', 'cdp', 'collateral'), text: 'Borrow a little against the supply each week and pay it back, so the position keeps showing activity.' },
  { match: hasAny('dex'), text: 'Run one swap through the protocol every week, either way, and leave the liquidity where it is.' },
  { match: hasAny('staking', 'restak'), text: 'Claim or compound the staking rewards weekly so the wallet never goes quiet.' },
  { match: hasAny('bridge'), text: 'Send a small bridge transfer each week and switch direction, so the route stays warm.' },
  { match: hasAny('governance'), text: 'Vote on a proposal weekly, or delegate your vote and confirm it landed.' },
  { match: hasAny('perpetual', 'derivative', 'basis trading'), text: 'Rebalance the hedge once a week and keep margin comfortably above liquidation.' },
];

/** The exit playbook: how to unwind without leaving value behind, fitted to the category. */
const EXIT_RULES: TextRule[] = [
  { match: hasAny('staking', 'restak'), text: 'To unwind, begin the unstake first: the cooldown has to finish before the funds come back.' },
  { match: hasAny('lend', 'cdp', 'collateral'), text: 'To unwind, clear any borrow first, then pull the supply out in two parts.' },
  { match: hasAny('dex', 'yield'), text: 'To unwind, exit in two parts a week apart so a single exit never moves the pool.' },
];

/** The first matching rule's text, or the fallback when none matches. */
function playbookText(rules: TextRule[], category: string, fallback: string): string {
  for (const rule of rules) {
    if (rule.match(category)) return rule.text;
  }
  return fallback;
}

/** The category's main action, in the words a farmer can follow. */
function actionText(p: SnapshotProtocol, capital: number, chain: string): string {
  const category = (p.category ?? '').toLowerCase();
  for (const rule of ACTION_RULES) {
    if (rule.match(category)) return rule.write(p.name, capital, chain);
  }
  return DEFAULT_ACTION(p.name, capital, chain);
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function formatStep(step: FarmStep): string {
  const joined = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (joined.length > 600) return joined.slice(0, 596) + '...';
  if (joined.length < 20) return joined + ' Keep the position open and check the protocol page.';
  return joined;
}

/** Dollars with two decimals under $100, whole above: how verdict steps state small numbers. */
function fmtUsd(n: number): string {
  return n < 100 ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString('en-US')}`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time, the fifth carrying
 * the costed verdict. Derived from the protocol's own record and its model numbers, never a list.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null, econ: FarmEconomics): FarmStep[] {
  const { chain, gas } = cheapestChain(p);
  const capital = econ.stake_usd;
  const hold = holdWindowFor(age);
  const category = (p.category ?? '').toLowerCase();
  const breakeven = econ.breakeven_stake_usd === null ? 'no stake breaks even' : `breakeven stake ${fmtUsd(econ.breakeven_stake_usd)}`;
  return [
    {
      text: 'Open a separate wallet just for this farm, fund it only with what you plan to put in, and store its recovery phrase somewhere offline.',
      cost: 'less than $3 in gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionText(p, capital, chain),
      cost: `$${capital} of capital plus ${gas}`,
      time: 'roughly 15 minutes of setup',
    },
    {
      text: playbookText(WEEKLY_RULES, category, 'Do one qualifying action per week — a deposit, a borrow, a swap or a vote.'),
      cost: `roughly $${econ.gas_per_tx_usd} in gas per week on ${chain}`,
      time: '10 minutes each week',
    },
    {
      text: `Keep the position open for at least ${hold} days so your activity lands in more than one snapshot.`,
      cost: `your $${capital} stays locked in the position`,
      time: `${hold} days`,
    },
    {
      text: `Verdict ${econ.verdict}: all-in cost ${fmtUsd(econ.total_cost_usd)} (${econ.tx_count} txs, ${fmtUsd(econ.gas_cost_usd)} gas, ${econ.time_hours.toFixed(1)}h time at $5/h); pro-rata reward EV ${fmtUsd(econ.reward_ev_usd)} at $${capital} under a ${econ.pool_pct}% farmer pool; ${breakeven}. Activity-based allocations can beat this floor.`,
      cost: `${fmtUsd(econ.total_cost_usd)} all-in, stake recoverable`,
      time: `${hold} days end to end`,
    },
    {
      text: `Before withdrawing, check the protocol's own points or rewards page and only ever claim through the link it publishes.`,
      cost: 'checking costs nothing; never pay anyone to claim',
      time: '10 minutes',
    },
    {
      text: `Keep a farm log of the wallet, the dates and every transaction, so you can repeat the position or unwind it cleanly. ${playbookText(EXIT_RULES, category, 'To unwind, withdraw in two parts a week apart so a single exit never moves the position.')}`,
      cost: 'just the time to keep the log',
      time: '5 minutes',
    },
  ];
}

/* ---------- board assembly ---------- */

/** The protocols the board ranks, strongest first, with ranks 1..n and bootstrap ranges. */
export function assembleBoard(snapshot: Snapshot): { board: BoardRow[]; fitted: FittedModel; validation: Validation } {
  const index = slugIndex(snapshot.protocols);
  const leaders = categoryLeaders(snapshot.protocols);
  const train = valueTrainingSet(snapshot, leaders);
  const value = fitValueModel(train);
  const odds = fitOddsModel(snapshot, leaders);
  const validation = crossValidate(snapshot, leaders);

  const featCache = new Map<string, Features>();
  const feat = (p: SnapshotProtocol) => {
    let f = featCache.get(p.slug);
    if (f === undefined) {
      f = featuresOf(p, snapshot.as_of, leaders);
      featCache.set(p.slug, f);
    }
    return f;
  };

  // The watchlist is the floor: every slug it names joins the board, and stays on it.
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the floor with the highest EV, capped.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && canRank(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => scoreWith(value, odds, p, feat(p)))
    .sort((a, z) => z.ev - a.ev || bySlugAsc(a.p, z.p))
    .slice(0, EARLY_LIMIT);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const candidates = [...chosen.values()].map((p) => ({ p, f: feat(p) }));
  const ranges = bootstrapRanges(train, odds, candidates);
  const ranked = candidates
    .map((c) => scoreWith(value, odds, c.p, c.f))
    .sort((a, z) => z.ev - a.ev || bySlugAsc(a.p, z.p));

  const board: BoardRow[] = ranked.map((s, i) => {
    const age = ageInDays(snapshot.as_of, s.p.listed_at);
    const econ = farmEconomics(s.p, age, s.ev);
    const peer = value.peers.get(catKey(s.p));
    const range = ranges.get(s.p.slug)!;
    const implied = clamp(Math.round(s.ev), 1, 100_000_000_000_000);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      implied_value_usd: implied,
      token_status: 'pre-token',
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_days: age,
      mcap_usd: s.p.mcap_usd,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      model: {
        age_days: age,
        log10_tvl_centered: round4(s.f.ltc),
        size_curve_log: round4(dot(valueRow(s.f, VALUE_COLS), value.beta)),
        peer_offset_log: round4(peer === undefined ? 0 : peer.offset),
        peer_category_n: peer === undefined ? 0 : peer.n,
        value_if_launched_usd: Math.round(s.valueIf),
        token_odds: round4(s.odds),
        odds_category_rate: round4(odds.rates.get(catKey(s.p)) ?? odds.base),
        ev_p10_usd: range.evP10,
        ev_p90_usd: range.evP90,
        rank_p10: range.rankP10,
        rank_p90: range.rankP90,
        farm: econ,
      },
      farm_steps: farmPlan(s.p, age, econ).map(formatStep),
    };
  });

  const fitted: FittedModel = {
    value_beta: value.beta.map(round4),
    peer_offsets: Object.fromEntries([...value.peers.entries()].map(([k, v]) => [k, round4(v.offset)]).sort(([a], [b]) => (a < b ? -1 : 1))),
    peer_counts: Object.fromEntries([...value.peers.entries()].map(([k, v]) => [k, v.n]).sort(([a], [b]) => (a < b ? -1 : 1))),
    odds_beta: odds.beta.map(round4),
    odds_category_rates: Object.fromEntries([...odds.rates.entries()].map(([k, v]) => [k, round4(v)]).sort(([a], [b]) => (a < b ? -1 : 1))),
    odds_base_rate: round4(odds.base),
    category_max_tvl: Object.fromEntries([...leaders.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
  };
  return { board, fitted, validation };
}

/** Market cap descending, then TVL, then slug: the live view's one ordering. */
function byMarketCapDesc(a: SnapshotProtocol, b: SnapshotProtocol): number {
  return (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || bySlugAsc(a, b);
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveSet(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !hasNoToken(p) && p.category !== 'CEX')
    .sort(byMarketCapDesc)
    .slice(0, LIVE_LIMIT)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      category: p.category,
      chains: p.chains,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function compactRow(row: BoardRow): RadarRow {
  const { model } = row;
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    implied_value_usd: row.implied_value_usd,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    mcap_usd: row.mcap_usd,
    value_if_launched_usd: model.value_if_launched_usd,
    token_odds: model.token_odds,
    odds_category_rate: model.odds_category_rate,
    peer_offset_log: model.peer_offset_log,
    peer_category_n: model.peer_category_n,
    ev_p10_usd: model.ev_p10_usd,
    ev_p90_usd: model.ev_p90_usd,
    rank_p10: model.rank_p10,
    rank_p90: model.rank_p90,
    farm: model.farm,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function assembleRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, fitted, validation } = assembleBoard(snapshot);
  const live = liveSet(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fitted,
    validation,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(compactRow),
    live,
  };
  return { board, radar };
}

/** Refuse the snapshot with a reason. */
function refuse(reason: string): never {
  throw new SnapshotError(`snapshot.json: ${reason}`);
}

/** The value as a record, or refuse. */
function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) refuse(`${what} is not an object`);
  return value as Record<string, unknown>;
}

/** The field as a string, or null when it is absent or not a string. */
function optString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' ? value : null;
}

/** The field as a finite number, or null when it is absent or not one. */
function optNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The field as a list of strings, or an empty list when it is absent or not one. */
function stringList(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string');
}

/** One protocol's record out of a raw object, refused unless it carries slug, name and TVL. */
function readProtocol(value: unknown, position: number): SnapshotProtocol {
  const record = asRecord(value, `protocol ${position}`);
  const slug = record['slug'];
  const name = record['name'];
  const tvl = record['tvl_usd'];
  if (typeof slug !== 'string' || typeof name !== 'string' || typeof tvl !== 'number' || !Number.isFinite(tvl)) {
    refuse(`protocol ${position} lacks a slug, a name or a TVL`);
  }
  return {
    slug,
    name,
    tvl_usd: tvl,
    change_7d: optNumber(record, 'change_7d'),
    category: optString(record, 'category'),
    chains: stringList(record, 'chains'),
    listed_at: optString(record, 'listed_at'),
    mcap_usd: optNumber(record, 'mcap_usd'),
    gecko_id: optString(record, 'gecko_id'),
    symbol: optString(record, 'symbol'),
  };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function readSnapshot(text: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    refuse('not JSON');
  }
  const doc = asRecord(parsed, 'the document');
  const asOf = doc['as_of'];
  if (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) refuse('no as_of date');
  const source = doc['source'];
  if (typeof source !== 'string') refuse('no source');
  const floor = doc['floor_usd'];
  if (typeof floor !== 'number' || !Number.isSafeInteger(floor) || floor <= 0) refuse('no floor_usd');
  const rawProtocols = doc['protocols'];
  if (!Array.isArray(rawProtocols)) refuse('no protocols array');
  const rawWatchlist = doc['watchlist'];
  if (!Array.isArray(rawWatchlist) || rawWatchlist.some((entry) => typeof entry !== 'string')) {
    refuse('no watchlist of slugs');
  }
  return {
    as_of: asOf,
    source,
    floor_usd: floor,
    watchlist: rawWatchlist as string[],
    protocols: rawProtocols.map((entry, i) => readProtocol(entry, i)),
  };
}

/** One board check: a reason the gate would refuse the board, or null when it passes. */
type BoardCheck = (board: BoardRow[], snapshot: Snapshot) => string | null;

/** The board holds between 100 and 4000 rows. */
function checkSize(board: BoardRow[]): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside the gate's 100 to 4000`;
  return null;
}

/** Every watchlist slug appears among the rows. */
function checkCoverage(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  return null;
}

/** The ranks are exactly 1 to N, once each. */
function checkRanks(board: BoardRow[]): string | null {
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  return null;
}

/** Implied value never rises as rank ascends. */
function checkOrder(board: BoardRow[]): string | null {
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} outranks row ${i} on implied value`;
    }
  }
  return null;
}

/** The board is a ranking: not every row shares one implied value. */
function checkVariety(board: BoardRow[]): string | null {
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  return null;
}

/** Every row's farm steps and implied value are inside their bounds. */
function checkRows(board: BoardRow[]): string | null {
  for (const row of board) {
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `${row.slug} has implied value ${row.implied_value_usd}`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps.length} farm steps`;
    }
    for (const step of row.farm_steps) {
      const length = step.trim().length;
      if (length < 20 || length > 600) return `${row.slug} has a farm step of ${length} characters`;
    }
  }
  return null;
}

/** The board checks, in the order they run. */
const BOARD_CHECKS: BoardCheck[] = [checkSize, checkCoverage, checkRanks, checkOrder, checkVariety, checkRows];

/** Why a board is not one the gate will take, or null when it passes every check. */
export function boardProblem(board: BoardRow[], snapshot: Snapshot): string | null {
  for (const check of BOARD_CHECKS) {
    const problem = check(board, snapshot);
    if (problem !== null) return problem;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataModule(radar: RadarData): string {
  return 'window.RADAR = ' + JSON.stringify(radar) + ';\n';
}
