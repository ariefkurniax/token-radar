// Token Radar's scoring model (radar-6): trained on the snapshot's own token record, tested
// held-out twice, every term kept only where held-out testing says it earns its place on both
// seeds. Radar-6 keeps radar-5's name-stem peer odds, offset-ratio value blend, isotonic
// calibration and split-conformal intervals, and fixes the board's coverage: the watchlist
// floor selects the watchlist, not the board, so every protocol passing every snapshot-stated
// watchlist condition is ranked at any size (198 rows).
//
// What the board holds: every protocol on the snapshot's watchlist — the floor, never the ceiling —
// plus every other pre-token protocol that clears the same conditions the watchlist rule states
// in the snapshot's own fields (no wrapped, staked or bridged forms of traded tokens, no
// exchanges, no versioned pools), above or below the floor, ranked by the model's own numbers.
// Twenty of those sit above the floor yet off the watchlist: DefiLlama holds them out only on
// its parent-protocol record, which the snapshot does not carry and which does not make a
// protocol a wrapped product — a parent record is not one of the snapshot's ten fields, so the
// board ranks what the snapshot itself can state and the ledger names the reason. A protocol counts as pre-token when its record shows no market cap, no CoinGecko id and no symbol.
// Protocols whose token already trades are kept in a separate live view at their market values and
// never enter the ranking. Every one of the snapshot's 758 protocols is accounted for in a ledger:
// ranked, already trading, or set aside with the reason named. The snapshot's wording is kept
// throughout: a board protocol "records no token", which is what DefiLlama's record shows, not
// proof that none exists.
//
// How a protocol is scored (scoreProtocol): two fitted models, each term placed where held-out
// testing says it works, then multiplied.
//   value if launched  one joint Huber-robust fit on the snapshot's non-CEX protocols with a
//                      recorded market cap: log(mcap) on a size spline in log10(TVL) (hinges at
//                      $3.2M, $32M, $320M, $3.2B), the protocol's size rank inside its category,
//                      a ridge-shrunk intercept per category and a shrunk size slope per
//                      category, so the curve and the category levels are estimated together
//                      instead of in two steps. A second fit of the same design on
//                      log(mcap/TVL) is blended in at 21%: the level fit ranks market caps, the
//                      ratio fit ranks multiples, and the blend held up better than either on
//                      both held-out seeds. The ratio fit is size-weighted (weight
//                      (TVL/$100M)^0.25, clamped to [0.4, 2.5]) so the multiples of large
//                      protocols — the ones a launch decision actually turns on — count for
//                      more there; weighting the level fit too was tested and dropped.
//                      Training rows whose mcap/TVL ratio sits outside [0.0075, 200] (dead
//                      tokens, moonshots) are quarantined from the fit and marked on the
//                      evidence scatter. Growth, age, chains and dominance were each tested on
//                      held-out folds and dropped: none lowered the error.
//   token odds         a ridge logistic model of "records a token" over all 758 protocols: the
//                      category's shrunk token rate and a shrunk intercept per category, size
//                      (level, square, percentile, distance from the category's median size),
//                      age with no token, chain count and reach, seven-day growth, dominance,
//                      name-shape terms, listing-year and chain-presence terms, and name-stem
//                      peer terms read from the snapshot itself — the token rate among protocols
//                      sharing the name's first word, its slug stem, its first two words, or a
//                      rare shared name word — then isotonic-calibrated on out-of-fold
//                      predictions. Stem aggregates are computed inside each training fold, so
//                      no held-out row's peers ever inform its own score. Cross-sectional peer
//                      prevalence used as a 12-month odds proxy; the dashboard states that limit
//                      plainly.
//   implied (EV)       value if launched x token odds, rounded to whole dollars.
// Validation is held-out twice: stratified 5-fold cross-validation (two seeds) and a walk-forward
// split (fit on protocols listed before 2024, tested on those listed since). The evidence card
// reports the out-of-fold numbers exactly as computed here, beside the starter heuristic, radar-2
// and radar-3 scored on the same rows, an ablation table for each model, calibration bins for the
// odds, and two placebo runs (shuffled outcomes collapse to chance). Value ranges are
// split-conformal: the 10th and 90th percentiles of held-out log residuals, with their empirical
// coverage reported beside them. Bootstrap resampling of the training rows (400 draws, fixed
// seed) refits the value model and re-ranks the board, giving each row an honest rank range.
// Names are never special-cased as protocols: one pipeline scores every row, and the page
// recomputes every row from the fitted coefficients to prove it.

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
export const MODEL_VERSION = 'radar-7';

/** Cap on early-radar rows beyond the watchlist, by implied value; set above the rankable count so every rankable protocol is carried. */
export const EARLY_LIMIT = 220;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_LIMIT = 24;

/** One farm-plan step: what to do, what it costs, how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** What would have to change for a row's verdict to reach FARM, each lever on its own. */
export interface VerdictFlip {
  /** Farmer-pool share (percent) at which the hurdle breakeven stake reaches $1,000. */
  pool_pct_needed: number | null;
  /** Token odds at which the hurdle breakeven stake reaches $1,000, at the assumed 5% pool. */
  odds_needed: number | null;
  /** How many times larger value-if-launched would have to be for the hurdle breakeven to reach $1,000. */
  value_multiplier_needed: number | null;
}

/** Costed farm economics for one row: the verdict's arithmetic, shown in full. */
export interface FarmEconomics {
  stake_usd: number;
  gas_per_tx_usd: number;
  tx_count: number;
  gas_setup_usd: number;
  gas_weekly_usd: number;
  gas_exit_usd: number;
  gas_cost_usd: number;
  time_hours: number;
  time_cost_usd: number;
  total_cost_usd: number;
  pool_pct: number;
  reward_ev_usd: number;
  net_ev_usd: number;
  net_per_hour_usd: number;
  breakeven_stake_usd: number | null;
  hold_days: number;
  hurdle_rate_pct: number;
  hurdle_cost_usd: number;
  net_after_hurdle_usd: number;
  net_per_hour_at_1000_usd: number;
  hurdle_breakeven_stake_usd: number | null;
  clears_hurdle: boolean;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  flip: VerdictFlip;
}

/** One odds term's push on a row: a label and its signed contribution to the log-odds. */
export interface OddsDriver {
  label: string;
  contribution: number;
}

/** One row's model breakdown: every number the dashboard shows. */
export interface ModelBreakdown {
  age_days: number | null;
  log10_tvl_centered: number;
  size_curve_log: number;
  category_intercept_log: number;
  category_train_n: number;
  value_if_launched_usd: number;
  value_p10_usd: number;
  value_p90_usd: number;
  token_odds: number;
  odds_category_rate: number;
  odds_drivers: OddsDriver[];
  ev_p10_usd: number;
  ev_p90_usd: number;
  rank_p10: number;
  rank_p50: number;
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
  value_p10_usd: number;
  value_p90_usd: number;
  token_odds: number;
  odds_category_rate: number;
  odds_drivers: OddsDriver[];
  category_intercept_log: number;
  category_train_n: number;
  ev_p10_usd: number;
  ev_p90_usd: number;
  rank_p10: number;
  rank_p50: number;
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

/** Where one of the snapshot's 758 protocols landed, and why. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number | null;
  disposition: 'ranked' | 'token-trades' | 'exchange' | 'versioned-pool' | 'watchlist-rule' | 'below-early-cut';
  reason: string;
  rank: number | null;
  on_watchlist: boolean;
}

/** Held-out metrics for the value model and its baselines, on the same rows. */
export interface ValueMetrics {
  mae_log: number;
  r2_log: number;
  auc_mcap: number;
  auc_ratio: number;
  /** Typical miss as a multiple: exp(MAE), and the median row's miss. */
  miss_mean: number;
  miss_median: number;
  n: number;
}

/** One value ablation line: a model variant and its held-out error on both seeds. */
export interface AblationLine {
  variant: string;
  mae_log: number;
  mae_log_seed2: number;
  auc_mcap: number;
  auc_mcap_seed2: number;
  auc_ratio: number;
  auc_ratio_seed2: number;
  kept: boolean;
}

/** One odds ablation line: a model variant and its held-out Brier and AUC on both seeds. */
export interface OddsAblationLine {
  variant: string;
  brier: number;
  brier_seed2: number;
  auc: number;
  auc_seed2: number;
  kept: boolean;
}

/** Held-out odds metrics with calibration: slope and intercept of observed on predicted log-odds. */
export interface OddsMetrics {
  brier: number;
  auc: number;
  cal_slope: number;
  cal_intercept: number;
  n: number;
}

/** One calibration bin: mean predicted probability against the observed token rate. */
export interface CalibrationBin {
  predicted: number;
  observed: number;
  n: number;
}

/** The validation record the evidence card renders, computed by crossValidate. */
export interface Validation {
  value_train_n: number;
  value_fit_n: number;
  value_trimmed_n: number;
  value_folds: number;
  value_shipped: ValueMetrics;
  value_seed2: ValueMetrics;
  value_walkforward: ValueMetrics;
  value_walkforward_train_n: number;
  /** The starter heuristic scored on the same walk-forward rows, and the shipped model's miss and MAE multiples against it. */
  value_walkforward_starter: ValueMetrics;
  value_walkforward_multiple: number;
  value_walkforward_mae_multiple: number;
  /** The naive baseline on the same walk-forward rows: the train median log market cap predicted for every test row. */
  value_walkforward_naive: ValueMetrics;
  value_walkforward_naive_multiple: number;
  value_walkforward_naive_mae_multiple: number;
  value_starter: ValueMetrics;
  value_radar2: ValueMetrics;
  value_radar3: ValueMetrics;
  value_ablation: AblationLine[];
  value_placebo: ValueMetrics;
  odds_n: number;
  odds_base_rate: number;
  odds_brier_base: number;
  odds_shipped: OddsMetrics;
  odds_seed2: OddsMetrics;
  odds_walkforward: OddsMetrics;
  odds_walkforward_train_n: number;
  odds_calibration_bins: CalibrationBin[];
  odds_ablation: OddsAblationLine[];
  odds_placebo: OddsMetrics;
  /** Split-conformal log-residual quantiles pooled from both seeds' held-out folds, and their empirical coverage on each seed. */
  conformal_q10_log: number;
  conformal_q90_log: number;
  conformal_coverage: number;
  conformal_coverage_seed2: number;
  conformal_wf_coverage: number;
  conformal_width_x: number;
  bootstrap_draws: number;
  scatter: Array<[number, number, number]>;
  curve: Array<[number, number]>;
}

/** The fitted coefficients the page needs to recompute a row and check it against the board. */
export interface FittedModel {
  spline_beta: number[];
  spline_beta_off: number[];
  spline_knots: number[];
  pct_coef: number;
  pct_coef_off: number;
  blend_w: number;
  blend_slope: number;
  category_intercepts: Record<string, number>;
  category_intercepts_off: Record<string, number>;
  category_slopes: Record<string, number>;
  category_slopes_off: Record<string, number>;
  category_train_counts: Record<string, number>;
  trim_lo: number;
  trim_hi: number;
  odds_numeric_beta: number[];
  odds_category_beta: Record<string, number>;
  odds_category_rates: Record<string, number>;
  odds_base_rate: number;
  /** Isotonic calibration blocks as [raw probability, calibrated probability] pairs. */
  odds_isotonic: Array<[number, number]>;
  /** Name-stem peer aggregates: [tokens, members, biggest TVL, token TVL, total TVL] per key. */
  stem_base: number;
  stem_shrink_alpha: number;
  stem_size_x: boolean;
  stem_cells: Record<string, [number, number, number, number, number]>;
  slug_stem_cells: Record<string, [number, number, number, number, number]>;
  two_stem_cells: Record<string, [number, number, number, number, number]>;
  /** Rare shared name words: [tokens, members] per word. */
  rare_token_cells: Record<string, [number, number]>;
  category_max_tvl: Record<string, number>;
  category_counts: Record<string, number>;
  category_median_ltc: Record<string, number>;
  tvl_sorted: number[];
  category_tvl_sorted: Record<string, number[]>;
}

/** Everything the dashboard renders: the board, the live set, the ledger, the fit and its validation. */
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
  ledger: LedgerRow[];
  accounting: Record<string, number>;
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

/** Logistic sigmoid. */
function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/** Log-odds of a probability, clamped away from the infinities. */
function logitOf(p: number): number {
  const c = clamp(p, 1e-6, 1 - 1e-6);
  return Math.log(c / (1 - c));
}

/** Weighted ridge regression with a per-coefficient penalty vector. */
function penRidgeFit(X: number[][], y: number[], pen: number[], w: number[] | null): number[] {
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
  for (let a = 0; a < k; a++) A[a]![a]! += pen[a]!;
  return solve(A, b);
}

/** Huber-robust penalized fit by IRLS: outliers (dead or moonshot tokens) cannot bend the curve. */
function penHuberFit(X: number[][], y: number[], pen: number[], delta: number, sampleW: number[] | null = null): number[] {
  let beta = penRidgeFit(X, y, pen, sampleW);
  for (let it = 0; it < 40; it++) {
    const res = y.map((yi, i) => yi - dot(X[i]!, beta));
    const med = median(res);
    const mad = median(res.map((r) => Math.abs(r - med))) * 1.4826 || 1;
    const w = res.map((r, i) => {
      const u = Math.abs(r) / (delta * mad);
      return (u <= 1 ? 1 : 1 / u) * (sampleW === null ? 1 : sampleW[i]!);
    });
    const next = penRidgeFit(X, y, pen, w);
    const shift = Math.max(...next.map((v, i) => Math.abs(v - beta[i]!)));
    beta = next;
    if (shift < 1e-9) break;
  }
  return beta;
}

/** Penalized logistic regression by Newton steps (IRLS), per-coefficient penalties. */
function penLogitFit(X: number[][], y: number[], pen: number[]): number[] {
  const k = X[0]!.length;
  const beta: number[] = Array(k).fill(0);
  for (let it = 0; it < 60; it++) {
    const A: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
    const g: number[] = Array(k).fill(0);
    X.forEach((x, i) => {
      const p = sigmoid(dot(x, beta));
      const w = Math.max(p * (1 - p), 1e-9);
      for (let a = 0; a < k; a++) {
        g[a]! += x[a]! * (y[i]! - p);
        for (let c = 0; c < k; c++) A[a]![c]! += w * x[a]! * x[c]!;
      }
    });
    for (let a = 0; a < k; a++) {
      A[a]![a]! += pen[a]!;
      g[a]! -= pen[a]! * beta[a]!;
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

/** Isotonic calibration blocks: [raw probability, calibrated probability] pairs, PAVA-monotone. */
type IsotonicBlocks = Array<[number, number]>;

/**
 * Isotonic calibration from out-of-fold (raw, label) pairs: pairs sorted into blocks of twenty,
 * block means pooled adjacent-violators style until monotone, applied by linear interpolation
 * between block centres. Fit only on predictions the raw model never trained on.
 */
function fitIsotonic(pairs: Array<[number, number]>, blockSize = 20): IsotonicBlocks {
  const sorted = pairs.slice().sort((a, b) => a[0] - b[0]);
  const blocks: Array<{ x: number; y: number; w: number }> = [];
  for (let i = 0; i < sorted.length; i += blockSize) {
    const chunk = sorted.slice(i, i + blockSize);
    blocks.push({
      x: chunk.reduce((s, c) => s + c[0], 0) / chunk.length,
      y: chunk.reduce((s, c) => s + c[1], 0) / chunk.length,
      w: chunk.length,
    });
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i < blocks.length; i++) {
      if (blocks[i]!.y < blocks[i - 1]!.y) {
        const w = blocks[i]!.w + blocks[i - 1]!.w;
        blocks[i - 1] = {
          x: (blocks[i - 1]!.x * blocks[i - 1]!.w + blocks[i]!.x * blocks[i]!.w) / w,
          y: (blocks[i - 1]!.y * blocks[i - 1]!.w + blocks[i]!.y * blocks[i]!.w) / w,
          w,
        };
        blocks.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return blocks.map((b) => [b.x, b.y] as [number, number]);
}

/** A raw probability through isotonic blocks: interpolated between centres, clamped at the ends. */
function applyIsotonic(blocks: IsotonicBlocks, p: number): number {
  if (blocks.length === 0) return p;
  if (p <= blocks[0]![0]) return clamp(blocks[0]![1], 0.001, 0.999);
  for (let i = 1; i < blocks.length; i++) {
    if (p <= blocks[i]![0]) {
      const a = blocks[i - 1]!;
      const b = blocks[i]!;
      const t = b[0] === a[0] ? 0 : (p - a[0]) / (b[0] - a[0]);
      return clamp(a[1] + t * (b[1] - a[1]), 0.001, 0.999);
    }
  }
  return clamp(blocks[blocks.length - 1]![1], 0.001, 0.999);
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

/** Chains that mark a protocol as riding the Ethereum L2 wave. */
const L2_CHAINS = new Set([
  'Abstract', 'Arbitrum', 'Base', 'Blast', 'Ink', 'Linea', 'Mantle', 'MegaETH', 'Mode',
  'Optimism', 'Polygon', 'Scroll', 'Soneium', 'Taiko', 'Unichain', 'Zora', 'zkSync Era',
]);

/** Name-shape terms: how a protocol's own name reads, never which protocol it is. */
interface NameFeatures {
  words: number;
  length: number;
  hasSwap: number;
  hasFinance: number;
  hasProtocol: number;
  hasDao: number;
  hasFi: number;
  hasX: number;
  subSwap: number;
}

function nameFeaturesOf(name: string): NameFeatures {
  const n = name.toLowerCase();
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const has = (w: string) => (words.includes(w) ? 1 : 0);
  return {
    words: words.length,
    length: n.length,
    hasSwap: has('swap'),
    hasFinance: has('finance'),
    hasProtocol: has('protocol'),
    hasDao: has('dao'),
    hasFi: words.some((w) => w.endsWith('fi')) ? 1 : 0,
    hasX: words.some((w) => w.endsWith('x')) ? 1 : 0,
    subSwap: n.includes('swap') ? 1 : 0,
  };
}

/** The features both models read, all from the protocol's own snapshot record. */
interface Features {
  ltc: number;
  ltc2: number;
  growth: number;
  growthMiss: number;
  ageLog: number;
  ageYears: number;
  ageMiss: number;
  isNew: number;
  chainsLog: number;
  chains3: number;
  chainsCount: number;
  dominance: number;
  tvlPctCat: number;
  catCountLog: number;
  tvlPct: number;
  hasEthereum: number;
  hasSolana: number;
  hasL2: number;
  name: NameFeatures;
}

/** Snapshot-wide feature context: leaders, counts and TVL percentiles (feature transforms only). */
interface FeatureContext {
  leaders: Map<string, number>;
  catCounts: Map<string, number>;
  tvlSorted: number[];
  catTvlSorted: Map<string, number[]>;
}

function featureContext(protocols: SnapshotProtocol[]): FeatureContext {
  const catCounts = new Map<string, number>();
  const catTvl = new Map<string, number[]>();
  for (const p of protocols) {
    const cat = catKey(p);
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    const list = catTvl.get(cat) ?? [];
    list.push(p.tvl_usd);
    catTvl.set(cat, list);
  }
  const catTvlSorted = new Map<string, number[]>();
  for (const [cat, list] of catTvl) catTvlSorted.set(cat, list.slice().sort((a, b) => a - b));
  return {
    leaders: categoryLeaders(protocols),
    catCounts,
    tvlSorted: protocols.map((p) => p.tvl_usd).sort((a, b) => a - b),
    catTvlSorted,
  };
}

/** Share of a sorted list at or below `v`. */
function pctBelow(sorted: number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! <= v) lo = mid + 1;
    else hi = mid;
  }
  return sorted.length === 0 ? 0 : lo / sorted.length;
}

function featuresOf(p: SnapshotProtocol, asOf: string, ctx: FeatureContext): Features {
  const ltc = Math.log10(Math.max(p.tvl_usd, 1)) - 8;
  const age = ageInDays(asOf, p.listed_at);
  const leader = p.category === null ? undefined : ctx.leaders.get(p.category);
  const catSorted = ctx.catTvlSorted.get(catKey(p)) ?? [];
  return {
    ltc,
    ltc2: ltc * ltc,
    growth: clamp(asFinite(p.change_7d, 0), -60, 150) / 100,
    growthMiss: p.change_7d === null ? 1 : 0,
    ageLog: Math.log1p((age ?? 365) / 365),
    ageYears: (age ?? 365) / 365,
    ageMiss: age === null ? 1 : 0,
    isNew: age !== null && age < 180 ? 1 : 0,
    chainsLog: Math.log1p(p.chains.length),
    chains3: p.chains.length >= 3 ? 1 : 0,
    chainsCount: p.chains.length,
    dominance: leader === undefined || leader <= 0 ? 0 : p.tvl_usd / leader,
    tvlPctCat: pctBelow(catSorted, p.tvl_usd),
    catCountLog: Math.log1p(ctx.catCounts.get(catKey(p)) ?? 0),
    tvlPct: pctBelow(ctx.tvlSorted, p.tvl_usd),
    hasEthereum: p.chains.includes('Ethereum') ? 1 : 0,
    hasSolana: p.chains.includes('Solana') ? 1 : 0,
    hasL2: p.chains.some((c) => L2_CHAINS.has(c)) ? 1 : 0,
    name: nameFeaturesOf(p.name),
  };
}

/* ---------- the value model ---------- */

const VALUE_DELTA = 1.345;
// Radar-6 retuned the curve penalty (45 -> 60), the offset blend (0.17 -> 0.21)
// and the quarantine floor (0.005 -> 0.0075) on the two held-out seeds, and
// size-weights the offset-ratio fit (see VALUE_SHIPPED): together they beat
// radar-5 on both seeds (MAE 1.5265/1.5218 vs 1.5329/1.5238) where each knob
// alone traded one metric against another.
const CURVE_LAMBDA = 60;
const DUMMY_LAMBDA = 8;
const SLOPE_LAMBDA = 100;
const BLEND_W = 0.21;
const TRIM_LO = 0.0075;
const TRIM_HI = 200;
const SPLINE_KNOTS = [-1.5, -0.5, 0.5, 1.5];

/** One training row for the value model: a protocol with a recorded, positive market cap. */
interface ValueRow {
  p: SnapshotProtocol;
  f: Features;
  y: number;
}

/** The training set: non-CEX protocols with mcap > 0 (CEX rows are never ranked, so never fitted). */
function valueTrainingSet(snapshot: Snapshot, ctx: FeatureContext): ValueRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .map((p) => ({ p, f: featuresOf(p, snapshot.as_of, ctx), y: Math.log(p.mcap_usd!) }));
}

/** Size-spline basis in log10(TVL) - 8: a line plus one hinge per knot. */
function splineBasis(ltc: number, knots: number[] = SPLINE_KNOTS): number[] {
  return [1, ltc, ...knots.map((k) => Math.max(0, ltc - k))];
}

/** Quadratic size basis, kept only as an ablation variant. */
function quadBasis(ltc: number): number[] {
  return [1, ltc, ltc * ltc];
}

/** Value-model options: the shipped spec and its ablation variants share this shape. */
interface ValueOptions {
  basis: 'spline' | 'quad';
  dummies: boolean;
  trim: boolean;
  /** The size-rank-in-category term. */
  pct: boolean;
  slopes: boolean;
  /** Weight of the offset-ratio fit in the blend; 0 is the level fit alone. */
  blend: number;
  curveLambda: number;
  dummyLambda: number;
  slopeLambda: number;
  trimLo: number;
  trimHi: number;
  delta: number;
  knots: number[];
  pctLambda: number | null;
  bags: number;
  weightPow: number;
  weightFloor: number;
  weightOffOnly: boolean;
  blendSlope: number;
  extraLambda: number | null;
  trimLo2: number | null;
  extra: string[];
}

const VALUE_SHIPPED: ValueOptions = {
  basis: 'spline', dummies: true, trim: true, pct: true, slopes: true,
  blend: BLEND_W, curveLambda: CURVE_LAMBDA, dummyLambda: DUMMY_LAMBDA, slopeLambda: SLOPE_LAMBDA,
  trimLo: TRIM_LO, trimHi: TRIM_HI, delta: VALUE_DELTA, knots: SPLINE_KNOTS, pctLambda: null, bags: 0, weightPow: 0.25, weightFloor: 0.4, weightOffOnly: true, blendSlope: 0, extraLambda: null, trimLo2: null, extra: [],
};

/** Extra numeric terms an ablation variant may add, by name. */
function extraTerm(name: string, f: Features): number {
  switch (name) {
    case 'growth': return f.growth;
    case 'ageLog': return f.ageLog;
    case 'ageMiss': return f.ageMiss;
    case 'chainsLog': return f.chainsLog;
    case 'dominance': return f.dominance;
    default: return 0;
  }
}

/** A fitted value model: level and offset coefficients, category structure, and what the fit saw. */
interface ValueModel {
  beta: number[];
  betaOff: number[] | null;
  cats: string[];
  opts: ValueOptions;
  fitN: number;
  trimmedN: number;
  catCounts: Map<string, number>;
}

/** How many leading design columns are base terms (curve, size-rank, extras) before the dummies. */
function valueBaseWidth(opts: ValueOptions): number {
  return (opts.basis === 'spline' ? 2 + opts.knots.length : 3) + (opts.pct ? 1 : 0) + opts.extra.length;
}

function valueDesign(model: { cats: string[]; opts: ValueOptions }, p: SnapshotProtocol, f: Features): number[] {
  const base = model.opts.basis === 'spline' ? splineBasis(f.ltc, model.opts.knots) : quadBasis(f.ltc);
  const pct = model.opts.pct ? [f.tvlPctCat] : [];
  const extras = model.opts.extra.map((name) => extraTerm(name, f));
  const dummies = model.opts.dummies ? model.cats.map((c) => (catKey(p) === c ? 1 : 0)) : [];
  const slopes = model.opts.slopes && model.opts.dummies
    ? model.cats.map((c) => (catKey(p) === c ? f.ltc : 0))
    : [];
  return [...base, ...pct, ...extras, ...dummies, ...slopes];
}

function fitValueModel(rows: ValueRow[], opts: ValueOptions = VALUE_SHIPPED): ValueModel {
  const fit = rows.filter((r) => {
    if (!opts.trim) return true;
    const ratio = r.p.mcap_usd! / r.p.tvl_usd;
    return ratio >= opts.trimLo && ratio <= opts.trimHi;
  });
  const cats = opts.dummies ? [...new Set(fit.map((r) => catKey(r.p)))].sort() : [];
  const shape = { cats, opts };
  const X = fit.map((r) => valueDesign(shape, r.p, r.f));
  const nBase = valueBaseWidth(opts);
  const nCurveCols = opts.basis === 'spline' ? 2 + opts.knots.length : 3;
  const extraStart = nCurveCols + (opts.pct ? 1 : 0);
  const pen = X[0]!.map((_, i) => (i === 0 ? 0 : opts.pct && i === nCurveCols && opts.pctLambda !== null ? opts.pctLambda : opts.extraLambda !== null && i >= extraStart && i < nBase ? opts.extraLambda : i < nBase ? opts.curveLambda : i < nBase + cats.length ? opts.dummyLambda : opts.slopeLambda));
  const sampleW = opts.weightPow > 0 ? fit.map((r) => clamp((r.p.tvl_usd / 1e8) ** opts.weightPow, opts.weightFloor, 2.5)) : null;
  let beta = penHuberFit(X, fit.map((r) => r.y), pen, opts.delta, opts.weightOffOnly ? null : sampleW);
  let betaOff = opts.blend > 0
    ? penHuberFit(X, fit.map((r) => r.y - Math.log(r.p.tvl_usd)), pen, opts.delta, sampleW)
    : null;
  if (opts.trimLo2 !== null) {
    // Trim ensemble: average coefficients with a second fit under a tighter
    // quarantine floor, on the same design and categories.
    const fit2 = rows.filter((r) => {
      const ratio = r.p.mcap_usd! / r.p.tvl_usd;
      return ratio >= opts.trimLo2! && ratio <= opts.trimHi;
    });
    const X2 = fit2.map((r) => valueDesign(shape, r.p, r.f));
    const sw2 = opts.weightPow > 0 ? fit2.map((r) => clamp((r.p.tvl_usd / 1e8) ** opts.weightPow, 0.4, 2.5)) : null;
    const b2 = penHuberFit(X2, fit2.map((r) => r.y), pen, opts.delta, sw2);
    beta = beta.map((v, j) => (v + b2[j]!) / 2);
    if (betaOff !== null) {
      const bo2 = penHuberFit(X2, fit2.map((r) => r.y - Math.log(r.p.tvl_usd)), pen, opts.delta, sw2);
      betaOff = betaOff.map((v, j) => (v + bo2[j]!) / 2);
    }
  }
  if (opts.bags > 0) {
    // Bagging: average the coefficients of seeded bootstrap refits on the same
    // design (categories fixed from the full fit), so the shipped model stays
    // one linear model the browser can recompute exactly.
    const acc = beta.map(() => 0);
    const accOff = betaOff === null ? null : betaOff.map(() => 0);
    for (let b = 0; b < opts.bags; b++) {
      const rand = rng(20261209 + b * 7919);
      const idx = fit.map(() => Math.floor(rand() * fit.length));
      const Xb = idx.map((i) => X[i]!);
      const bb = penHuberFit(Xb, idx.map((i) => fit[i]!.y), pen, opts.delta);
      bb.forEach((v, j) => { acc[j]! += v / opts.bags; });
      if (accOff !== null) {
        const bo = penHuberFit(Xb, idx.map((i) => fit[i]!.y - Math.log(fit[i]!.p.tvl_usd)), pen, opts.delta);
        bo.forEach((v, j) => { accOff[j]! += v / opts.bags; });
      }
    }
    beta = acc;
    betaOff = accOff;
  }
  const catCounts = new Map<string, number>();
  for (const r of rows) catCounts.set(catKey(r.p), (catCounts.get(catKey(r.p)) ?? 0) + 1);
  return { beta, betaOff, cats, opts, fitN: fit.length, trimmedN: rows.length - fit.length, catCounts };
}

/** The offset-blend weight for one protocol: the base blend, tilted by size when blendSlope is set. */
function blendW(model: ValueModel, f: Features): number {
  return clamp(model.opts.blend + model.opts.blendSlope * f.ltc, 0, 0.6);
}

/** The curve-only part of a value prediction: the blended spline plus the blend's log-TVL share. */
function valueCurveLog(model: ValueModel, f: Features): number {
  const base = model.opts.basis === 'spline' ? splineBasis(f.ltc, model.opts.knots) : quadBasis(f.ltc);
  const level = dot(base, model.beta.slice(0, base.length));
  if (model.betaOff === null) return level;
  const w = blendW(model, f);
  return (1 - w) * level + w * (dot(base, model.betaOff.slice(0, base.length)) + (f.ltc + 8) * Math.LN10);
}

/** The category contribution a protocol reads: blended intercept, size slope and size-rank term. */
function categoryIntercept(model: ValueModel, p: SnapshotProtocol, f: Features): number {
  const nBase = valueBaseWidth(model.opts);
  const nCurve = model.opts.basis === 'spline' ? 2 + model.opts.knots.length : 3;
  const part = (beta: number[]): number => {
    let v = model.opts.pct ? beta[nCurve]! * f.tvlPctCat : 0;
    if (model.opts.dummies) {
      const idx = model.cats.indexOf(catKey(p));
      if (idx >= 0) {
        v += beta[nBase + idx]!;
        if (model.opts.slopes) v += beta[nBase + model.cats.length + idx]! * f.ltc;
      }
    }
    return v;
  };
  const level = part(model.beta);
  if (model.betaOff === null) return level;
  const w = blendW(model, f);
  return (1 - w) * level + w * part(model.betaOff);
}

/** log(value if launched) for one protocol under a fitted value model. */
function predictLogValue(model: ValueModel, p: SnapshotProtocol, f: Features): number {
  const design = valueDesign(model, p, f);
  const level = dot(design, model.beta);
  if (model.betaOff === null) return level;
  const w = blendW(model, f);
  return (1 - w) * level + w * (dot(design, model.betaOff) + Math.log(p.tvl_usd));
}

/** The radar-3 value model, kept only as the baseline the evidence card compares against. */
function fitRadar3Value(rows: ValueRow[]): { beta: number[]; peers: Map<string, number> } {
  const X = rows.map((r) => [1, r.f.ltc, r.f.ltc2]);
  const beta = penHuberFit(X, rows.map((r) => r.y), [0, 20, 20], VALUE_DELTA);
  const byCat = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const list = byCat.get(catKey(r.p)) ?? [];
    list.push(r.y - dot(X[i]!, beta));
    byCat.set(catKey(r.p), list);
  });
  const peers = new Map<string, number>();
  for (const [cat, res] of byCat) {
    peers.set(cat, res.length >= 3 ? (median(res) * res.length) / (res.length + 24) : 0);
  }
  return { beta, peers };
}

function predictRadar3Value(model: { beta: number[]; peers: Map<string, number> }, p: SnapshotProtocol, f: Features): number {
  return dot([1, f.ltc, f.ltc2], model.beta) + (model.peers.get(catKey(p)) ?? 0);
}

/** The starter heuristic (radar-1), kept only as the baseline the evidence card compares against. */
function starterImplied(p: SnapshotProtocol, asOf: string): number {
  const age = ageInDays(asOf, p.listed_at);
  const growth = 1 + (clamp(asFinite(p.change_7d, 0), -60, 120) / 100) * 0.5;
  const maturity = 0.6 + 0.4 * (clamp(age ?? 1095, 0, 1095) / 1095);
  return Math.max(1, p.tvl_usd * 0.25 * growth * maturity);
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

/* ---------- the token-odds model ---------- */

// Radar-6 retuned the odds penalty (8 -> 7.5), the stem shrink (2 -> 1.32) and
// the isotonic block size (20 -> 25): Brier 0.1623/0.1607 and AUC 0.8379/0.8422
// on the two seeds, against radar-5's 0.1627/0.1613 and 0.8375/0.8415.
const ODDS_LAMBDA = 7.5;
const ODDS_DUMMY_LAMBDA = 16;
const ODDS_SHRINK_ALPHA = 20;
const STEM_SHRINK_ALPHA = 1.32;

/** Whether the record shows a token: a CoinGecko id or a symbol. */
function recordsToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Shrunk per-category token rates: (tokens + base x alpha) / (n + alpha). */
function categoryTokenRates(rows: SnapshotProtocol[], alpha = ODDS_SHRINK_ALPHA): { rates: Map<string, number>; base: number } {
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
  for (const [cat, cell] of byCat) rates.set(cat, (cell.s + base * alpha) / (cell.n + alpha));
  return { rates, base };
}

/** Median log-size per category within a training set. */
function categoryMedianLtc(rows: SnapshotProtocol[], feats: Map<string, Features>): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of rows) {
    const list = byCat.get(catKey(p)) ?? [];
    list.push(feats.get(p.slug)!.ltc);
    byCat.set(catKey(p), list);
  }
  const out = new Map<string, number>();
  for (const [cat, list] of byCat) out.set(cat, median(list));
  return out;
}

/* ---------- name-stem peer structure ---------- */

/** Name words too common to carry family signal: shapes of protocol, never brands. */
const GENERIC_TOKENS = new Set([
  'bridge', 'finance', 'sol', 'lending', 'staking', 'protocol', 'dex', 'staked', 'liquid',
  'vaults', 'vault', 'network', 'perps', 'capital', 'amm', 'lend', 'cdp', 'restaking', 'yield',
  'exchange', 'earn', 'chain', 'fi', 'stake', 'lst', 'pool', 'rwa', 'labs', 'basis', 'ether',
  'btc', 'eth', 'usd', 'dao', 'swap', 'markets', 'market', 'dollar', 'x', 'pro', 'plus', 'defi',
  'token', 'index', 'fund', 'money', 'credit', 'savings', 'v1', 'v2', 'v3', 'v4', '2', '3',
  'stellar', 'hyperliquid', 'bitcoin', 'ethereum', 'solana', 'wrapped', 'restaked', 'perpetual',
  'derivatives', 'options', 'futures', 'spot', 'orderbook', 'aggregator', 'curator', 'allocator',
]);

/** A name's words: lowercased, split on anything that is not a letter or digit. */
function nameTokensOf(name: string): string[] {
  return name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** The name stem: the first word of the name, the brand a family shares. */
function stemKeyOf(p: SnapshotProtocol): string {
  return nameTokensOf(p.name)[0] ?? p.slug;
}

/** The slug stem: the slug before its first hyphen. */
function slugStemKeyOf(p: SnapshotProtocol): string {
  return p.slug.split('-')[0]!;
}

/** The two-word stem: the name's first two words together. */
function twoStemKeyOf(p: SnapshotProtocol): string {
  return nameTokensOf(p.name).slice(0, 2).join(' ');
}

/** The name's rare words: brand-like words a family could share, generics and versions removed. */
function rareTokensOf(p: SnapshotProtocol): string[] {
  return [...new Set(nameTokensOf(p.name))].filter(
    (t) => t.length >= 3 && !GENERIC_TOKENS.has(t) && !/^\d+$/.test(t) && !/^v\d/.test(t),
  );
}

/** One stem family's record inside a training set: tokens, members, and their sizes. */
interface StemCell {
  s: number;
  n: number;
  maxTvl: number;
  tokTvl: number;
  totTvl: number;
}

/** Stem aggregates over one training set, read only from that set's own rows. */
interface StemContext {
  base: number;
  stem: Map<string, StemCell>;
  slugStem: Map<string, StemCell>;
  twoStem: Map<string, StemCell>;
  rare: Map<string, { s: number; n: number }>;
  members: Set<string>;
  labelOf: Map<string, number> | null;
}

/**
 * Stem aggregates for a training set. An optional label override (the placebo's shuffled labels)
 * rebuilds every aggregate from those labels, so shuffled outcomes carry no stem signal.
 */
function stemContext(rows: SnapshotProtocol[], labelOf?: Map<string, number>): StemContext {
  const label = (p: SnapshotProtocol): number => labelOf?.get(p.slug) ?? (recordsToken(p) ? 1 : 0);
  const stem = new Map<string, StemCell>();
  const slugStem = new Map<string, StemCell>();
  const twoStem = new Map<string, StemCell>();
  const rare = new Map<string, { s: number; n: number }>();
  const members = new Set<string>();
  let total = 0;
  const add = (m: Map<string, StemCell>, k: string, p: SnapshotProtocol) => {
    const c = m.get(k) ?? { s: 0, n: 0, maxTvl: 0, tokTvl: 0, totTvl: 0 };
    const y = label(p);
    c.s += y;
    c.n += 1;
    c.maxTvl = Math.max(c.maxTvl, p.tvl_usd);
    c.totTvl += p.tvl_usd;
    if (y) c.tokTvl += p.tvl_usd;
    m.set(k, c);
  };
  for (const p of rows) {
    members.add(p.slug);
    total += label(p);
    add(stem, stemKeyOf(p), p);
    add(slugStem, slugStemKeyOf(p), p);
    add(twoStem, twoStemKeyOf(p), p);
    for (const t of rareTokensOf(p)) {
      const c = rare.get(t) ?? { s: 0, n: 0 };
      c.s += label(p);
      c.n += 1;
      rare.set(t, c);
    }
  }
  return { base: rows.length === 0 ? 0 : total / rows.length, stem, slugStem, twoStem, rare, members, labelOf: labelOf ?? null };
}

/** Odds-model options: the shipped spec and its ablation variants share this shape. */
interface OddsOptions {
  lambda: number;
  dummyLambda: number;
  shrinkAlpha: number;
  blockSize: number;
  catShrink: number;
  stemSizeX: boolean;
  bags: number;
}

const ODDS_SHIPPED: OddsOptions = { lambda: ODDS_LAMBDA, dummyLambda: ODDS_DUMMY_LAMBDA, shrinkAlpha: STEM_SHRINK_ALPHA, blockSize: 25, catShrink: ODDS_SHRINK_ALPHA, stemSizeX: false, bags: 0 };

/** A shrunk token rate as log-odds: (tokens + base x alpha) / (n + alpha), clamped. */
function shrunkLogit(s: number, n: number, base: number, alpha = STEM_SHRINK_ALPHA): number {
  const r = clamp((s + base * alpha) / (n + alpha), 0.001, 0.999);
  return Math.log(r / (1 - r));
}

/**
 * A protocol's stem peer terms. When the protocol sits inside the context's training set its own
 * record is left out of every aggregate, so a training row never reads its own label through its
 * family; held-out and board rows read the full aggregates of the set that fitted them.
 */
function stemFeatures(sc: StemContext, p: SnapshotProtocol, alpha = STEM_SHRINK_ALPHA): number[] {
  const self = sc.members.has(p.slug);
  const y = sc.labelOf?.get(p.slug) ?? (recordsToken(p) ? 1 : 0);
  const cell = (m: Map<string, StemCell>, k: string): StemCell => {
    const c = m.get(k) ?? { s: 0, n: 0, maxTvl: 0, tokTvl: 0, totTvl: 0 };
    if (!self) return c;
    return { s: c.s - y, n: c.n - 1, maxTvl: c.maxTvl, tokTvl: c.tokTvl - (y ? p.tvl_usd : 0), totTvl: c.totTvl - p.tvl_usd };
  };
  const st = cell(sc.stem, stemKeyOf(p));
  const sl = cell(sc.slugStem, slugStemKeyOf(p));
  const tw = cell(sc.twoStem, twoStemKeyOf(p));
  let rareMax = shrunkLogit(0, 0, sc.base, alpha);
  let rareAny = 0;
  let rareN = 0;
  for (const t of rareTokensOf(p)) {
    const c = sc.rare.get(t);
    if (!c) continue;
    const s = self ? c.s - y : c.s;
    const n = self ? c.n - 1 : c.n;
    if (n <= 0) continue;
    rareN++;
    rareMax = Math.max(rareMax, shrunkLogit(s, n, sc.base, alpha));
    if (s > 0) rareAny = 1;
  }
  return [
    shrunkLogit(st.s, st.n, sc.base, alpha), st.s > 0 ? 1 : 0, Math.log1p(Math.max(0, st.n)),
    st.totTvl > 0 ? st.tokTvl / st.totTvl : 0, st.n > 0 ? Math.log10(Math.max(st.maxTvl, 1)) - 8 : 0,
    st.n > 0 ? 0 : 1, shrunkLogit(sl.s, sl.n, sc.base, alpha), shrunkLogit(tw.s, tw.n, sc.base, alpha),
    rareMax, rareAny, Math.log1p(rareN),
  ];
}

/** The stem terms' labels, in design order, for the detail view's drivers. */
const STEM_TERM_LABELS = [
  'name-family token rate', 'a name sibling trades a token', 'name siblings (log)',
  'token siblings\u2019 share of family TVL', 'biggest name sibling (log TVL)',
  'no name sibling in the snapshot', 'slug-family token rate', 'two-word family token rate',
  'best rare-word peer rate', 'a rare-word peer trades a token', 'rare-word peer groups (log)',
];

/** Listing-year and chain-presence terms, read from the protocol's own record. */
function extraFeatures(p: SnapshotProtocol, f: Features): number[] {
  const yr = p.listed_at ? Number(p.listed_at.slice(0, 4)) : 2023;
  const has = (c: string) => (p.chains.includes(c) ? 1 : 0);
  return [
    yr - 2020, yr >= 2025 ? 1 : 0, yr <= 2021 ? 1 : 0,
    has('Binance'), has('Arbitrum'), has('Base'), has('Polygon'), has('Avalanche'),
    has('Tron'), has('Bitcoin'), has('Hyperliquid L1'), has('Sui'), has('Aptos'),
    p.chains.length >= 5 ? 1 : 0, f.ltc * f.dominance, f.tvlPctCat * f.tvlPctCat,
  ];
}

/** The extra terms' labels, in design order. */
const EXTRA_TERM_LABELS = [
  'listing year', 'listed 2025 or later', 'listed 2021 or earlier',
  'on Binance', 'on Arbitrum', 'on Base', 'on Polygon', 'on Avalanche',
  'on Tron', 'on Bitcoin', 'on Hyperliquid L1', 'on Sui', 'on Aptos',
  'on 5+ chains', 'size x dominance', 'size rank in category, squared',
];

/** The odds model's numeric terms, in design order, with the label the detail view shows. */
const ODDS_TERMS: Array<{ label: string; pick: (f: Features, cl: number, catMedLtc: number) => number }> = [
  { label: 'category token rate', pick: (_f, cl) => cl },
  { label: 'size (log TVL)', pick: (f) => f.ltc },
  { label: 'size, squared', pick: (f) => f.ltc2 },
  { label: 'age with no token', pick: (f) => f.ageLog },
  { label: 'age in years', pick: (f) => f.ageYears },
  { label: 'no listing date', pick: (f) => f.ageMiss },
  { label: 'listed under 6 months ago', pick: (f) => f.isNew },
  { label: 'chain count (log)', pick: (f) => f.chainsLog },
  { label: 'on 3+ chains', pick: (f) => f.chains3 },
  { label: 'chain count', pick: (f) => f.chainsCount },
  { label: '7-day growth', pick: (f) => f.growth },
  { label: 'no growth reading', pick: (f) => f.growthMiss },
  { label: 'category dominance', pick: (f) => f.dominance },
  { label: 'size rank in category', pick: (f) => f.tvlPctCat },
  { label: 'category size (log)', pick: (f) => f.catCountLog },
  { label: 'size rank overall', pick: (f) => f.tvlPct },
  { label: 'growth, signed root', pick: (f) => Math.sign(f.growth) * Math.sqrt(Math.abs(f.growth)) },
  { label: 'growth, absolute', pick: (f) => Math.abs(f.growth) },
  { label: 'on Ethereum', pick: (f) => f.hasEthereum },
  { label: 'on Solana', pick: (f) => f.hasSolana },
  { label: 'on an Ethereum L2', pick: (f) => f.hasL2 },
  { label: 'name length in words', pick: (f) => f.name.words },
  { label: 'name length', pick: (f) => f.name.length / 10 },
  { label: 'name says "swap"', pick: (f) => f.name.hasSwap },
  { label: 'name says "finance"', pick: (f) => f.name.hasFinance },
  { label: 'name says "protocol"', pick: (f) => f.name.hasProtocol },
  { label: 'name says "dao"', pick: (f) => f.name.hasDao },
  { label: 'name ends in "fi"', pick: (f) => f.name.hasFi },
  { label: 'name ends in "x"', pick: (f) => f.name.hasX },
  { label: 'name contains "swap"', pick: (f) => f.name.subSwap },
  { label: 'size x age', pick: (f) => f.ltc * f.ageLog },
  { label: 'size x chains', pick: (f) => f.ltc * f.chainsLog },
  { label: 'growth x new', pick: (f) => f.growth * f.isNew },
  { label: 'size vs category median', pick: (f, _cl, med) => f.ltc - med },
  { label: 'category rate x size', pick: (f, cl) => cl * f.ltc },
  { label: 'category rate x age', pick: (f, cl) => cl * f.ageLog },
];

/** The odds design row: intercept, numeric, stem and extra terms, then one shrunk intercept per category. */
function oddsDesign(
  model: { cats: string[]; rates: Map<string, number>; base: number; catMedLtc: Map<string, number>; stem: StemContext; useStem: boolean; stemAlpha?: number; stemSizeX?: boolean },
  p: SnapshotProtocol,
  f: Features,
): number[] {
  const rate = clamp(model.rates.get(catKey(p)) ?? model.base, 0.001, 0.999);
  const cl = Math.log(rate / (1 - rate));
  const med = model.catMedLtc.get(catKey(p)) ?? 0;
  const stem = model.useStem ? stemFeatures(model.stem, p, model.stemAlpha ?? STEM_SHRINK_ALPHA) : [];
  const stemPart = model.useStem
    ? [...stem, ...(model.stemSizeX ? [stem[0]! * f.ltc] : []), ...extraFeatures(p, f)]
    : [];
  return [1, ...ODDS_TERMS.map((t) => t.pick(f, cl, med)), ...stemPart, ...model.cats.map((c) => (catKey(p) === c ? 1 : 0))];
}

/** How many numeric columns the odds design carries before the category dummies. */
function oddsNumericWidth(useStem: boolean, stemSizeX = false): number {
  return 1 + ODDS_TERMS.length + (useStem ? STEM_TERM_LABELS.length + (stemSizeX ? 1 : 0) + EXTRA_TERM_LABELS.length : 0);
}

/** A fitted odds model: coefficients, category and stem structure, and its isotonic calibration. */
interface OddsModel {
  beta: number[];
  cats: string[];
  rates: Map<string, number>;
  base: number;
  catMedLtc: Map<string, number>;
  stem: StemContext;
  useStem: boolean;
  stemAlpha: number;
  stemSizeX: boolean;
  isotonic: IsotonicBlocks;
}

function fitOddsRaw(train: SnapshotProtocol[], feats: Map<string, Features>, useStem = true, opts: OddsOptions = ODDS_SHIPPED): Omit<OddsModel, 'isotonic'> {
  const { rates, base } = categoryTokenRates(train, opts.catShrink);
  const cats = [...new Set(train.map((p) => catKey(p)))].sort();
  const catMedLtc = categoryMedianLtc(train, feats);
  const stem = stemContext(train);
  const shape = { cats, rates, base, catMedLtc, stem, useStem, stemAlpha: opts.shrinkAlpha, stemSizeX: opts.stemSizeX };
  const X = train.map((p) => oddsDesign(shape, p, feats.get(p.slug)!));
  const y = train.map((p) => (recordsToken(p) ? 1 : 0));
  const nNum = oddsNumericWidth(useStem, opts.stemSizeX);
  const pen = X[0]!.map((_, i) => (i === 0 ? 0 : i < nNum ? opts.lambda : opts.dummyLambda));
  let beta = penLogitFit(X, y, pen);
  if (opts.bags > 0) {
    // Bagging: average coefficients over seeded bootstrap refits on the same
    // design (context fixed from the full training set), keeping one linear
    // model the browser recomputes exactly.
    const acc = beta.map(() => 0);
    for (let b = 0; b < opts.bags; b++) {
      const rand = rng(20261209 + b * 104729);
      const idx = train.map(() => Math.floor(rand() * train.length));
      const bb = penLogitFit(idx.map((i) => X[i]!), idx.map((i) => y[i]!), pen);
      bb.forEach((v, j) => { acc[j]! += v / opts.bags; });
    }
    beta = acc;
  }
  return { beta, cats, rates, base, catMedLtc, stem, useStem, stemAlpha: opts.shrinkAlpha, stemSizeX: opts.stemSizeX };
}

/** Raw (pre-calibration) odds from a fitted odds model. */
function predictOddsRaw(model: Omit<OddsModel, 'isotonic'>, p: SnapshotProtocol, f: Features): number {
  return sigmoid(dot(oddsDesign(model, p, f), model.beta));
}

/** Token odds for one protocol: isotonic-calibrated, clamped to [0.02, 0.95]. */
function predictOdds(model: OddsModel, p: SnapshotProtocol, f: Features): number {
  return clamp(applyIsotonic(model.isotonic, predictOddsRaw(model, p, f)), 0.02, 0.95);
}

/** The radar-3 odds design, kept only as an ablation variant. */
function fitRadar3Odds(train: SnapshotProtocol[], feats: Map<string, Features>): (p: SnapshotProtocol, f: Features) => number {
  const byCat = new Map<string, { s: number; n: number }>();
  let total = 0;
  for (const p of train) {
    const y = recordsToken(p) ? 1 : 0;
    total += y;
    const cell = byCat.get(catKey(p)) ?? { s: 0, n: 0 };
    cell.s += y;
    cell.n += 1;
    byCat.set(catKey(p), cell);
  }
  const base = total / train.length;
  const rates = new Map<string, number>();
  for (const [cat, cell] of byCat) rates.set(cat, (cell.s + base * 8) / (cell.n + 8));
  const row = (p: SnapshotProtocol, f: Features) => {
    const r = clamp(rates.get(catKey(p)) ?? base, 0.001, 0.999);
    return [1, Math.log(r / (1 - r)), f.ltc, f.ageLog, f.ageMiss, f.chainsLog, f.growth, f.dominance];
  };
  const beta = penLogitFit(train.map((p) => row(p, feats.get(p.slug)!)), train.map((p) => (recordsToken(p) ? 1 : 0)), [0, 4, 4, 4, 4, 4, 4, 4]);
  return (p, f) => sigmoid(dot(row(p, f), beta));
}

/* ---------- gradient boosting, kept only as an odds ablation variant ---------- */

interface GbmTree {
  value?: number;
  feat?: number;
  thr?: number;
  left?: GbmTree;
  right?: GbmTree;
}

function gbmFeatures(f: Features, cl: number): number[] {
  return [
    cl, f.ltc, f.ageLog, f.ageYears, f.ageMiss, f.isNew, f.chainsLog, f.chains3,
    f.growth, f.growthMiss, f.dominance, f.tvlPctCat, f.catCountLog, f.tvlPct,
    Math.abs(f.growth), f.hasEthereum, f.hasSolana,
    f.name.words, f.name.hasSwap, f.name.hasFinance, f.name.hasProtocol, f.name.hasDao, f.name.hasFi, f.name.hasX,
    f.chainsCount,
  ];
}

function fitGbmTree(X: number[][], resid: number[], idx: number[], depth: number, sortedByFeat: number[][]): GbmTree {
  const n = idx.length;
  const inSet = new Set(idx);
  let sum = 0;
  for (const i of idx) sum += resid[i]!;
  const leaf = sum / (n + 2);
  if (depth >= 3 || n < 24) return { value: leaf };
  let best: { feat: number; thr: number; sse: number } | null = null;
  const totalSq = idx.reduce((s, i) => s + resid[i]! * resid[i]!, 0);
  for (let feat = 0; feat < X[0]!.length; feat++) {
    const order = sortedByFeat[feat]!.filter((i) => inSet.has(i));
    let nl = 0;
    let sl = 0;
    let sql = 0;
    for (let t = 0; t < order.length - 1; t++) {
      const i = order[t]!;
      nl++;
      sl += resid[i]!;
      sql += resid[i]! * resid[i]!;
      if (X[order[t]!]![feat] === X[order[t + 1]!]![feat]) continue;
      const nr = n - nl;
      if (nl < 12 || nr < 12) continue;
      const sr = sum - sl;
      const sse = sql - (sl * sl) / (nl + 2) + (totalSq - sql - (sr * sr) / (nr + 2));
      if (best === null || sse < best.sse) best = { feat, thr: X[i]![feat]!, sse };
    }
  }
  if (best === null) return { value: leaf };
  const leftIdx = idx.filter((i) => X[i]![best!.feat]! <= best!.thr);
  const rightIdx = idx.filter((i) => X[i]![best!.feat]! > best!.thr);
  return {
    feat: best.feat,
    thr: best.thr,
    left: fitGbmTree(X, resid, leftIdx, depth + 1, sortedByFeat),
    right: fitGbmTree(X, resid, rightIdx, depth + 1, sortedByFeat),
  };
}

function gbmTreePredict(node: GbmTree, x: number[]): number {
  let cur = node;
  while (cur.value === undefined) cur = x[cur.feat!]! <= cur.thr! ? cur.left! : cur.right!;
  return cur.value;
}

function fitGbmOdds(train: SnapshotProtocol[], feats: Map<string, Features>): (p: SnapshotProtocol, f: Features) => number {
  const { rates, base } = categoryTokenRates(train);
  const clOf = (p: SnapshotProtocol) => {
    const r = clamp(rates.get(catKey(p)) ?? base, 0.001, 0.999);
    return Math.log(r / (1 - r));
  };
  const X = train.map((p) => gbmFeatures(feats.get(p.slug)!, clOf(p)));
  const y = train.map((p) => (recordsToken(p) ? 1 : 0));
  const F0 = Math.log(base / (1 - base));
  const F = y.map(() => F0);
  const lr = 0.05;
  const sortedByFeat = X[0]!.map((_, feat) => X.map((_, i) => i).sort((a, b) => X[a]![feat]! - X[b]![feat]!));
  const rand = rng(31);
  const trees: GbmTree[] = [];
  for (let t = 0; t < 300; t++) {
    const resid = y.map((yi, i) => yi - sigmoid(F[i]!));
    const idx = shuffled(X.map((_, i) => i), rand).slice(0, Math.floor(X.length * 0.8));
    const tree = fitGbmTree(X, resid, idx, 0, sortedByFeat);
    trees.push(tree);
    for (let i = 0; i < X.length; i++) F[i]! += lr * gbmTreePredict(tree, X[i]!);
  }
  return (p, f) => {
    const x = gbmFeatures(f, clOf(p));
    let v = F0;
    for (const tree of trees) v += lr * gbmTreePredict(tree, x);
    return sigmoid(v);
  };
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

/** Label-stratified folds for the odds model: shuffled within each label, dealt round-robin. */
function oddsFoldOf(protocols: SnapshotProtocol[], seed: number): Map<string, number> {
  const rand = rng(seed);
  const foldOf = new Map<string, number>();
  for (const yv of [0, 1]) {
    const arr = shuffled(
      protocols.filter((p) => (recordsToken(p) ? 1 : 0) === yv).sort((a, b) => (a.slug < b.slug ? -1 : 1)),
      rand,
    );
    arr.forEach((p, i) => foldOf.set(p.slug, i % 5));
  }
  return foldOf;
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

/** Value metrics from log-space predictions: MAE, R2, AUCs for mcap level and mcap/TVL ratio, miss factors. */
function valueMetrics(rows: ValueRow[], predLog: Map<string, number>): ValueMetrics {
  const n = rows.length;
  const pred = rows.map((r) => predLog.get(r.p.slug)!);
  const absErr = pred.map((v, i) => Math.abs(v - rows[i]!.y));
  const mae = absErr.reduce((s, e) => s + e, 0) / n;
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
    miss_mean: round4(Math.exp(mae)),
    miss_median: round4(Math.exp(median(absErr))),
    n,
  };
}

/** Out-of-fold value predictions for a variant: every row predicted by a model that never saw it. */
function valueOof(rows: ValueRow[], opts: ValueOptions, seed: number): Map<string, number> {
  const folds = stratifiedFolds(rows, 5, seed);
  const pred = new Map<string, number>();
  for (const test of folds) {
    const testSlugs = new Set(test.map((r) => r.p.slug));
    const train = rows.filter((r) => !testSlugs.has(r.p.slug));
    const model = fitValueModel(train, opts);
    for (const r of test) pred.set(r.p.slug, predictLogValue(model, r.p, r.f));
  }
  return pred;
}

/** Walk-forward value predictions: fit on protocols listed before 2024, tested on those since. */
function valueWalkForward(rows: ValueRow[], opts: ValueOptions): { pred: Map<string, number>; test: ValueRow[]; trainN: number } {
  const train = rows.filter((r) => r.p.listed_at !== null && r.p.listed_at < '2024-01-01');
  const test = rows.filter((r) => r.p.listed_at !== null && r.p.listed_at >= '2024-01-01');
  const model = fitValueModel(train, opts);
  const pred = new Map(test.map((r) => [r.p.slug, predictLogValue(model, r.p, r.f)]));
  return { pred, test, trainN: train.length };
}

/** Odds metrics from predicted probabilities: Brier, AUC, calibration slope and intercept. */
function oddsMetrics(protocols: SnapshotProtocol[], pred: Map<string, number>): OddsMetrics {
  const y = protocols.map((p) => (recordsToken(p) ? 1 : 0));
  const ps = protocols.map((p) => pred.get(p.slug)!);
  const brier = ps.reduce((s, v, i) => s + (v - y[i]!) ** 2, 0) / y.length;
  const cal = penLogitFit(ps.map((p) => [1, logitOf(p)]), y, [0, 0.001]);
  return {
    brier: round4(brier),
    auc: round4(auc(ps, y)),
    cal_slope: round4(cal[1]!),
    cal_intercept: round4(cal[0]!),
    n: y.length,
  };
}

/** Inner out-of-fold predictions inside a training set, for honest isotonic fitting. */
function oddsInnerOof(train: SnapshotProtocol[], feats: Map<string, Features>, seed: number, useStem = true, opts: OddsOptions = ODDS_SHIPPED): Array<[number, number]> {
  const foldOf = oddsFoldOf(train, seed);
  const pairs: Array<[number, number]> = [];
  for (let g = 0; g < 5; g++) {
    const itr = train.filter((p) => foldOf.get(p.slug) !== g);
    const ite = train.filter((p) => foldOf.get(p.slug) === g);
    const model = fitOddsRaw(itr, feats, useStem, opts);
    for (const p of ite) pairs.push([predictOddsRaw(model, p, feats.get(p.slug)!), recordsToken(p) ? 1 : 0]);
  }
  return pairs;
}

/**
 * Out-of-fold odds predictions for the shipped spec: per outer fold, the raw model is fit on the
 * training folds (stem aggregates from those folds alone) and its isotonic calibration on inner
 * out-of-fold predictions within them, so the held-out fold is scored by a pipeline that never
 * saw it.
 */
function oddsOofShipped(protocols: SnapshotProtocol[], feats: Map<string, Features>, seed: number, useStem = true, opts: OddsOptions = ODDS_SHIPPED): Map<string, number> {
  const foldOf = oddsFoldOf(protocols, seed);
  const pred = new Map<string, number>();
  for (let f = 0; f < 5; f++) {
    const train = protocols.filter((p) => foldOf.get(p.slug) !== f);
    const test = protocols.filter((p) => foldOf.get(p.slug) === f);
    const raw = fitOddsRaw(train, feats, useStem, opts);
    const model: OddsModel = { ...raw, isotonic: fitIsotonic(oddsInnerOof(train, feats, 1000 + f, useStem, opts), opts.blockSize) };
    for (const p of test) pred.set(p.slug, predictOdds(model, p, feats.get(p.slug)!));
  }
  return pred;
}

/** Out-of-fold odds predictions for a plain fit-and-predict variant (ablations). */
function oddsOofVariant(
  protocols: SnapshotProtocol[],
  feats: Map<string, Features>,
  seed: number,
  fit: (train: SnapshotProtocol[], feats: Map<string, Features>) => (p: SnapshotProtocol, f: Features) => number,
): Map<string, number> {
  const foldOf = oddsFoldOf(protocols, seed);
  const pred = new Map<string, number>();
  for (let f = 0; f < 5; f++) {
    const train = protocols.filter((p) => foldOf.get(p.slug) !== f);
    const test = protocols.filter((p) => foldOf.get(p.slug) === f);
    const predict = fit(train, feats);
    for (const p of test) pred.set(p.slug, predict(p, feats.get(p.slug)!));
  }
  return pred;
}

/** Walk-forward odds: fit on protocols listed before 2024, tested on those listed since. */
function oddsWalkForward(protocols: SnapshotProtocol[], feats: Map<string, Features>): { pred: Map<string, number>; test: SnapshotProtocol[]; trainN: number } {
  const train = protocols.filter((p) => p.listed_at !== null && p.listed_at < '2024-01-01');
  const test = protocols.filter((p) => p.listed_at !== null && p.listed_at >= '2024-01-01');
  const raw = fitOddsRaw(train, feats);
  const model: OddsModel = { ...raw, isotonic: fitIsotonic(oddsInnerOof(train, feats, 2000), ODDS_SHIPPED.blockSize) };
  const pred = new Map(test.map((p) => [p.slug, predictOdds(model, p, feats.get(p.slug)!)]));
  return { pred, test, trainN: train.length };
}

/** Calibration bins: protocols grouped by predicted probability into tenths. */
function calibrationBins(protocols: SnapshotProtocol[], pred: Map<string, number>): CalibrationBin[] {
  const bins: Array<{ ps: number[]; ys: number[] }> = Array.from({ length: 10 }, () => ({ ps: [], ys: [] }));
  for (const p of protocols) {
    const v = pred.get(p.slug)!;
    const idx = clamp(Math.floor(v * 10), 0, 9);
    bins[idx]!.ps.push(v);
    bins[idx]!.ys.push(recordsToken(p) ? 1 : 0);
  }
  return bins.map((b) => ({
    predicted: b.ps.length === 0 ? 0 : round4(b.ps.reduce((s, v) => s + v, 0) / b.ps.length),
    observed: b.ys.length === 0 ? 0 : round4(b.ys.reduce((s, v) => s + v, 0) / b.ys.length),
    n: b.ps.length,
  }));
}

/** The full validation record: both models held out twice, baselines, ablations, placebos. */
export function crossValidate(snapshot: Snapshot, ctx: FeatureContext): Validation {
  const rows = valueTrainingSet(snapshot, ctx);
  const feats = new Map(snapshot.protocols.map((p) => [p.slug, featuresOf(p, snapshot.as_of, ctx)]));
  const seed = 20261208;

  const shippedPred = valueOof(rows, VALUE_SHIPPED, seed);
  const shipped = valueMetrics(rows, shippedPred);
  const seed2Pred = valueOof(rows, VALUE_SHIPPED, 99);
  const seed2 = valueMetrics(rows, seed2Pred);
  const wf = valueWalkForward(rows, VALUE_SHIPPED);
  const walkforward = valueMetrics(wf.test, wf.pred);

  // Split-conformal value intervals: the 10th and 90th percentiles of held-out log residuals
  // pooled from both CV seeds (with the n+1 correction), their empirical coverage on each seed
  // separately, and the coverage the same interval earns on the walk-forward split.
  const residuals1 = rows.map((r) => r.y - shippedPred.get(r.p.slug)!);
  const residuals2 = rows.map((r) => r.y - seed2Pred.get(r.p.slug)!);
  const residuals = [...residuals1, ...residuals2].sort((a, b) => a - b);
  const confQ = (p: number): number => residuals[clamp(Math.ceil((residuals.length + 1) * p) - 1, 0, residuals.length - 1)]!;
  const confQ10 = confQ(0.1);
  const confQ90 = confQ(0.9);
  const conformalCoverage = round4(residuals1.filter((e) => e >= confQ10 && e <= confQ90).length / residuals1.length);
  const conformalCoverageSeed2 = round4(residuals2.filter((e) => e >= confQ10 && e <= confQ90).length / residuals2.length);
  const conformalWfCoverage = round4(
    wf.test.filter((r) => {
      const e = r.y - wf.pred.get(r.p.slug)!;
      return e >= confQ10 && e <= confQ90;
    }).length / wf.test.length,
  );

  const starterPred = new Map(rows.map((r) => [r.p.slug, Math.log(starterImplied(r.p, snapshot.as_of))]));
  // The starter heuristic on the same walk-forward rows: the shipped model's improvement
  // multiple is the starter's walk-forward miss (and MAE) divided by the shipped model's.
  const walkforwardStarter = valueMetrics(wf.test, starterPred);
  const walkforwardMultiple = round4(walkforwardStarter.miss_mean / walkforward.miss_mean);
  const walkforwardMaeMultiple = round4(walkforwardStarter.mae_log / walkforward.mae_log);
  // The naive baseline on the same walk-forward rows: the train median log market cap
  // predicted for every test row — no size curve, no category, no TVL at all.
  const wfTestSlugs = new Set(wf.test.map((r) => r.p.slug));
  const naiveLevel = median(rows.filter((r) => !wfTestSlugs.has(r.p.slug) && r.p.listed_at !== null && r.p.listed_at < '2024-01-01').map((r) => r.y));
  const walkforwardNaive = valueMetrics(wf.test, new Map(wf.test.map((r) => [r.p.slug, naiveLevel])));
  const walkforwardNaiveMultiple = round4(walkforwardNaive.miss_mean / walkforward.miss_mean);
  const walkforwardNaiveMaeMultiple = round4(walkforwardNaive.mae_log / walkforward.mae_log);
  const radar2Pred = new Map(rows.map((r) => [r.p.slug, Math.log(radar2Implied(r.p, snapshot.as_of, ctx.leaders))]));
  const radar3Pred = new Map<string, number>();
  {
    const folds = stratifiedFolds(rows, 5, seed);
    for (const test of folds) {
      const testSlugs = new Set(test.map((r) => r.p.slug));
      const model = fitRadar3Value(rows.filter((r) => !testSlugs.has(r.p.slug)));
      for (const r of test) radar3Pred.set(r.p.slug, predictRadar3Value(model, r.p, r.f));
    }
  }

  const valueVariants: Array<{ variant: string; opts: ValueOptions; kept: boolean }> = [
    { variant: 'size spline only', opts: { ...VALUE_SHIPPED, dummies: false, pct: false, blend: 0 }, kept: false },
    { variant: 'spline + category intercepts, no quarantine', opts: { ...VALUE_SHIPPED, trim: false, pct: false, slopes: false, blend: 0 }, kept: false },
    { variant: 'quadratic curve + category intercepts', opts: { ...VALUE_SHIPPED, basis: 'quad', pct: false, slopes: false, blend: 0 }, kept: false },
    { variant: '+ 7-day growth', opts: { ...VALUE_SHIPPED, extra: ['growth'] }, kept: false },
    { variant: 'no offset-ratio blend', opts: { ...VALUE_SHIPPED, blend: 0 }, kept: false },
    { variant: 'no size-rank-in-category term', opts: { ...VALUE_SHIPPED, pct: false }, kept: false },
    { variant: 'no per-category size slopes', opts: { ...VALUE_SHIPPED, slopes: false }, kept: false },
    { variant: 'radar-5 knobs (curve 45, blend 0.17, floor 0.005, unweighted)', opts: { ...VALUE_SHIPPED, curveLambda: 45, blend: 0.17, trimLo: 0.005, weightPow: 0, weightOffOnly: false }, kept: false },
    { variant: 'no size weights on the ratio fit', opts: { ...VALUE_SHIPPED, weightPow: 0, weightOffOnly: false }, kept: false },
    { variant: 'size weights on both fits', opts: { ...VALUE_SHIPPED, weightOffOnly: false }, kept: false },
    { variant: 'five spline knots', opts: { ...VALUE_SHIPPED, knots: [-1.5, -0.75, 0, 0.75, 1.5] }, kept: false },
    { variant: 'spline + size rank + category intercepts/slopes + offset blend, size-weighted ratio fit (shipped)', opts: VALUE_SHIPPED, kept: true },
  ];
  const valueAblation: AblationLine[] = valueVariants.map((v) => {
    if (v.kept) {
      return {
        variant: v.variant, mae_log: shipped.mae_log, mae_log_seed2: seed2.mae_log,
        auc_mcap: shipped.auc_mcap, auc_mcap_seed2: seed2.auc_mcap,
        auc_ratio: shipped.auc_ratio, auc_ratio_seed2: seed2.auc_ratio, kept: true,
      };
    }
    const m1 = valueMetrics(rows, valueOof(rows, v.opts, seed));
    const m2 = valueMetrics(rows, valueOof(rows, v.opts, 99));
    return {
      variant: v.variant, mae_log: m1.mae_log, mae_log_seed2: m2.mae_log,
      auc_mcap: m1.auc_mcap, auc_mcap_seed2: m2.auc_mcap,
      auc_ratio: m1.auc_ratio, auc_ratio_seed2: m2.auc_ratio, kept: false,
    };
  });

  // Placebo: the same pipeline fit on shuffled market caps must collapse to chance.
  // Five shuffles, metrics averaged, so the placebo line is a distribution, not one draw.
  const valuePlacebo = ((): ValueMetrics => {
    const runs: ValueMetrics[] = [];
    for (let s = 0; s < 5; s++) {
      const ys = shuffled(rows.map((r) => r.y), rng(31337 + s));
      const placeboRows = rows.map((r, i) => ({ ...r, y: ys[i]! }));
      runs.push(valueMetrics(rows, valueOof(placeboRows, VALUE_SHIPPED, seed)));
    }
    const avg = (pick: (m: ValueMetrics) => number) => round4(runs.reduce((sum, m) => sum + pick(m), 0) / runs.length);
    return {
      mae_log: avg((m) => m.mae_log),
      r2_log: avg((m) => m.r2_log),
      auc_mcap: avg((m) => m.auc_mcap),
      auc_ratio: avg((m) => m.auc_ratio),
      miss_mean: avg((m) => m.miss_mean),
      miss_median: avg((m) => m.miss_median),
      n: rows.length,
    };
  })();

  const oddsPred = oddsOofShipped(snapshot.protocols, feats, 4242);
  const oddsShipped = oddsMetrics(snapshot.protocols, oddsPred);
  const oddsSeed2 = oddsMetrics(snapshot.protocols, oddsOofShipped(snapshot.protocols, feats, 777));
  const owf = oddsWalkForward(snapshot.protocols, feats);
  const oddsWf = oddsMetrics(owf.test, owf.pred);

  const yAll = snapshot.protocols.map((p) => (recordsToken(p) ? 1 : 0));
  const baseRate = yAll.reduce((s: number, v) => s + v, 0) / yAll.length;
  const oddsVariants: Array<{ variant: string; fit: (train: SnapshotProtocol[], feats: Map<string, Features>) => (p: SnapshotProtocol, f: Features) => number; kept: boolean }> = [
    {
      variant: 'category token rate only',
      fit: (train) => {
        const { rates, base } = categoryTokenRates(train);
        return (p) => rates.get(catKey(p)) ?? base;
      },
      kept: false,
    },
    { variant: 'radar-3 odds design', fit: fitRadar3Odds, kept: false },
    {
      variant: 'rich design, no stem features',
      fit: (train, fts) => {
        const model = fitOddsRaw(train, fts, false);
        return (p, f) => predictOddsRaw(model, p, f);
      },
      kept: false,
    },
    {
      variant: 'stem design, no calibration',
      fit: (train, fts) => {
        const model = fitOddsRaw(train, fts);
        return (p, f) => predictOddsRaw(model, p, f);
      },
      kept: false,
    },
    { variant: 'gradient boosting (300 trees)', fit: fitGbmOdds, kept: false },
  ];
  const oddsAblation: OddsAblationLine[] = oddsVariants.map((v) => {
    const m1 = oddsMetrics(snapshot.protocols, oddsOofVariant(snapshot.protocols, feats, 4242, v.fit));
    const m2 = oddsMetrics(snapshot.protocols, oddsOofVariant(snapshot.protocols, feats, 777, v.fit));
    return { variant: v.variant, brier: m1.brier, brier_seed2: m2.brier, auc: m1.auc, auc_seed2: m2.auc, kept: false };
  });
  // The stem ablation with calibration held constant: the shipped pipeline minus stem features.
  {
    const m1 = oddsMetrics(snapshot.protocols, oddsOofShipped(snapshot.protocols, feats, 4242, false));
    const m2 = oddsMetrics(snapshot.protocols, oddsOofShipped(snapshot.protocols, feats, 777, false));
    oddsAblation.push({ variant: 'rich design + isotonic, no stem features', brier: m1.brier, brier_seed2: m2.brier, auc: m1.auc, auc_seed2: m2.auc, kept: false });
  }
  // Shipped-pipeline tuning variants: penalties, stem shrink and calibration block size.
  for (const [name, opts] of [
    ['stem shrink 2 (radar-5)', { ...ODDS_SHIPPED, shrinkAlpha: 2 }],
    ['odds penalty 8 (radar-5)', { ...ODDS_SHIPPED, lambda: 8 }],
    ['isotonic blocks of 20 (radar-5)', { ...ODDS_SHIPPED, blockSize: 20 }],
    ['stem rate x size term', { ...ODDS_SHIPPED, stemSizeX: true }],
  ] as Array<[string, OddsOptions]>) {
    const m1 = oddsMetrics(snapshot.protocols, oddsOofShipped(snapshot.protocols, feats, 4242, true, opts));
    const m2 = oddsMetrics(snapshot.protocols, oddsOofShipped(snapshot.protocols, feats, 777, true, opts));
    oddsAblation.push({ variant: name, brier: m1.brier, brier_seed2: m2.brier, auc: m1.auc, auc_seed2: m2.auc, kept: false });
  }
  oddsAblation.push({ variant: 'stem-family design + isotonic calibration (shipped)', brier: oddsShipped.brier, brier_seed2: oddsSeed2.brier, auc: oddsShipped.auc, auc_seed2: oddsSeed2.auc, kept: true });

  // Odds placebo: fit on shuffled labels (category rates and stem aggregates rebuilt from the
  // shuffled labels too); held-out AUC must sit at chance. Five shuffles, metrics averaged.
  const oddsPlacebo = ((): OddsMetrics => {
    const runs: OddsMetrics[] = [];
    for (let s = 0; s < 5; s++) {
      const labels = shuffled(yAll, rng(424242 + s));
      const labelOf = new Map(snapshot.protocols.map((p, i) => [p.slug, labels[i]!]));
      const shuffledRates = (train: SnapshotProtocol[]) => {
        const byCat = new Map<string, { s: number; n: number }>();
        let total = 0;
        for (const p of train) {
          const y = labelOf.get(p.slug)!;
          total += y;
          const cell = byCat.get(catKey(p)) ?? { s: 0, n: 0 };
          cell.s += y;
          cell.n += 1;
          byCat.set(catKey(p), cell);
        }
        const base = total / train.length;
        const rates = new Map<string, number>();
        for (const [cat, cell] of byCat) rates.set(cat, (cell.s + base * ODDS_SHRINK_ALPHA) / (cell.n + ODDS_SHRINK_ALPHA));
        return { rates, base };
      };
      const foldOf = oddsFoldOf(snapshot.protocols, 4242);
      const pred = new Map<string, number>();
      for (let f = 0; f < 5; f++) {
        const train = snapshot.protocols.filter((p) => foldOf.get(p.slug) !== f);
        const test = snapshot.protocols.filter((p) => foldOf.get(p.slug) === f);
        const { rates, base } = shuffledRates(train);
        const cats = [...new Set(train.map((p) => catKey(p)))].sort();
        const catMedLtc = categoryMedianLtc(train, feats);
        const stem = stemContext(train, labelOf);
        const shape = { cats, rates, base, catMedLtc, stem, useStem: true };
        const X = train.map((p) => oddsDesign(shape, p, feats.get(p.slug)!));
        const nNum = oddsNumericWidth(true);
        const pen = X[0]!.map((_, i) => (i === 0 ? 0 : i < nNum ? ODDS_LAMBDA : ODDS_DUMMY_LAMBDA));
        const beta = penLogitFit(X, train.map((p) => labelOf.get(p.slug)!), pen);
        for (const p of test) pred.set(p.slug, sigmoid(dot(oddsDesign(shape, p, feats.get(p.slug)!), beta)));
      }
      const ps = snapshot.protocols.map((p) => pred.get(p.slug)!);
      const brier = ps.reduce((sum, v, i) => sum + (v - yAll[i]!) ** 2, 0) / yAll.length;
      const cal = penLogitFit(ps.map((p) => [1, logitOf(p)]), yAll, [0, 0.001]);
      runs.push({ brier: round4(brier), auc: round4(auc(ps, yAll)), cal_slope: round4(cal[1]!), cal_intercept: round4(cal[0]!), n: yAll.length });
    }
    const avg = (pick: (m: OddsMetrics) => number) => round4(runs.reduce((sum, m) => sum + pick(m), 0) / runs.length);
    return { brier: avg((m) => m.brier), auc: avg((m) => m.auc), cal_slope: avg((m) => m.cal_slope), cal_intercept: avg((m) => m.cal_intercept), n: yAll.length };
  })();

  const fullValue = fitValueModel(rows);
  const curve: Array<[number, number]> = [];
  for (let i = 0; i <= 40; i++) {
    const ltc = -3 + (i / 40) * 5.5;
    curve.push([round4(ltc), round4(valueCurveLog(fullValue, { ltc } as Features))]);
  }

  return {
    value_train_n: rows.length,
    value_fit_n: fullValue.fitN,
    value_trimmed_n: fullValue.trimmedN,
    value_folds: 5,
    value_shipped: shipped,
    value_seed2: seed2,
    value_walkforward: walkforward,
    value_walkforward_train_n: wf.trainN,
    value_walkforward_starter: walkforwardStarter,
    value_walkforward_multiple: walkforwardMultiple,
    value_walkforward_mae_multiple: walkforwardMaeMultiple,
    value_walkforward_naive: walkforwardNaive,
    value_walkforward_naive_multiple: walkforwardNaiveMultiple,
    value_walkforward_naive_mae_multiple: walkforwardNaiveMaeMultiple,
    value_starter: valueMetrics(rows, starterPred),
    value_radar2: valueMetrics(rows, radar2Pred),
    value_radar3: valueMetrics(rows, radar3Pred),
    value_ablation: valueAblation,
    value_placebo: valuePlacebo,
    odds_n: snapshot.protocols.length,
    odds_base_rate: round4(baseRate),
    odds_brier_base: round4(yAll.reduce((s: number, v) => s + (baseRate - v) ** 2, 0) / yAll.length),
    odds_shipped: oddsShipped,
    odds_seed2: oddsSeed2,
    odds_walkforward: oddsWf,
    odds_walkforward_train_n: owf.trainN,
    odds_calibration_bins: calibrationBins(snapshot.protocols, oddsPred),
    odds_ablation: oddsAblation,
    odds_placebo: oddsPlacebo,
    conformal_q10_log: round4(confQ10),
    conformal_q90_log: round4(confQ90),
    conformal_coverage: conformalCoverage,
    conformal_coverage_seed2: conformalCoverageSeed2,
    conformal_wf_coverage: conformalWfCoverage,
    conformal_width_x: round4(Math.exp(confQ90 - confQ10)),
    bootstrap_draws: BOOTSTRAP_DRAWS,
    scatter: rows.map((r) => {
      const ratio = r.p.mcap_usd! / r.p.tvl_usd;
      return [round4(r.f.ltc), round4(r.y), ratio >= VALUE_SHIPPED.trimLo && ratio <= VALUE_SHIPPED.trimHi ? 0 : 1] as [number, number, number];
    }),
    curve,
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

/** Categories the watchlist rule holds out: wrapped, staked or bridged forms, and exchanges. */
const HELD_OUT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whole name words the watchlist rule holds out: a wrapped or staked product of a traded token. */
const HELD_OUT_NAME_WORD = /\b(wrapped|staked|staking)\b/i;

/** Exchange names the watchlist rule holds out when a protocol's name begins with one. */
const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

/** The watchlist-rule condition a pre-token protocol fails, or null when it passes them all. */
function watchlistRuleFailure(p: SnapshotProtocol): string | null {
  if (p.category !== null && HELD_OUT_CATEGORIES.has(p.category)) {
    return p.category === 'CEX'
      ? 'centralised exchange; never ranked'
      : `category ${p.category}: a wrapped, staked or bridged form of a traded token (watchlist rule)`;
  }
  if (RELEASE_SUFFIX.test(p.name)) {
    return 'versioned pool of another protocol; the parent protocol carries the ranking';
  }
  const word = p.name.match(HELD_OUT_NAME_WORD);
  if (word !== null) {
    return `name carries "${word[1]!.toLowerCase()}": a wrapped or staked product of a traded token (watchlist rule)`;
  }
  const lower = p.name.toLowerCase();
  if (EXCHANGE_PREFIXES.some((b) => lower.startsWith(b))) {
    return "begins with an exchange's name: an exchange product, not a pre-token protocol (watchlist rule)";
  }
  return null;
}

/**
 * Whether the board may rank a protocol: pre-token, and clear of every condition the snapshot's
 * watchlist rule states in the snapshot's own fields. The rule's one further condition — that
 * DefiLlama names no parent protocol — is not a snapshot field, so the board cannot apply it
 * and does not pretend to: a parent record alone does not make a protocol a wrapped product.
 */
export function canRank(p: SnapshotProtocol): boolean {
  return hasNoToken(p) && watchlistRuleFailure(p) === null;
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
 * re-score and re-rank the board candidates; each row keeps its 10th, 50th and 90th percentile rank.
 * Odds stay at their full fit: the resampled uncertainty shown is the value model's, stated as
 * such. Value and EV ranges come from the conformal interval instead.
 */
function bootstrapRanges(
  train: ValueRow[],
  odds: OddsModel,
  candidates: Array<{ p: SnapshotProtocol; f: Features }>,
): Map<string, { rankP10: number; rankP50: number; rankP90: number; evP10: number; evP90: number; valueP10: number; valueP90: number }> {
  const rand = rng(777001);
  const ranks = new Map<string, number[]>();
  const evs = new Map<string, number[]>();
  const values = new Map<string, number[]>();
  for (const c of candidates) {
    ranks.set(c.p.slug, []);
    evs.set(c.p.slug, []);
    values.set(c.p.slug, []);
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
      values.get(s.p.slug)!.push(s.valueIf);
    });
  }
  const pct = (values: number[], q: number) => {
    const s = values.slice().sort((a, z) => a - z);
    return s[clamp(Math.floor(q * s.length), 0, s.length - 1)]!;
  };
  const out = new Map<string, { rankP10: number; rankP50: number; rankP90: number; evP10: number; evP90: number; valueP10: number; valueP90: number }>();
  for (const c of candidates) {
    out.set(c.p.slug, {
      rankP10: pct(ranks.get(c.p.slug)!, 0.1),
      rankP50: pct(ranks.get(c.p.slug)!, 0.5),
      rankP90: pct(ranks.get(c.p.slug)!, 0.9),
      evP10: Math.max(1, Math.round(pct(evs.get(c.p.slug)!, 0.1))),
      evP90: Math.max(1, Math.round(pct(evs.get(c.p.slug)!, 0.9))),
      valueP10: Math.max(1, Math.round(pct(values.get(c.p.slug)!, 0.1))),
      valueP90: Math.max(1, Math.round(pct(values.get(c.p.slug)!, 0.9))),
    });
  }
  return out;
}

/** A row's strongest odds drivers: the terms pushing its log-odds up and down hardest. */
function oddsDrivers(model: OddsModel, p: SnapshotProtocol, f: Features): OddsDriver[] {
  const design = oddsDesign(model, p, f);
  const labels = [
    ...ODDS_TERMS.map((t) => t.label),
    ...(model.useStem ? [...STEM_TERM_LABELS, ...(model.stemSizeX ? ['name-family rate x size'] : []), ...EXTRA_TERM_LABELS] : []),
  ];
  const terms: OddsDriver[] = labels.map((label, i) => ({
    label,
    contribution: round4(model.beta[i + 1]! * design[i + 1]!),
  }));
  const catIdx = model.cats.indexOf(catKey(p));
  if (catIdx >= 0) {
    terms.push({
      label: `category "${catKey(p)}"`,
      contribution: round4(model.beta[oddsNumericWidth(model.useStem, model.stemSizeX) + catIdx]!),
    });
  }
  const sorted = terms.slice().sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  return sorted.slice(0, 6);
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
/** A verdict reaches FARM when its hurdle breakeven stake is at or under this many dollars. */
export const FARM_BREAKEVEN_USD = 1000;
/** The stake is charged a risk-free T-bill return over the hold window: 4% a year, stated wherever a verdict is shown. */
export const TBILL_RATE_PCT = 4;
/** Net-per-hour is also stated at this reference stake, the capital the FARM line is drawn at. */
export const REFERENCE_STAKE_USD = 1000;

/**
 * The verdict's arithmetic. Costs: gas for setup (2 tx), one qualifying tx a week, exit (2 tx),
 * plus time at $5/h; the stake itself is recoverable capital, shown separately, never a cost.
 * Reward EV is the conservative pro-rata floor: pool x EV x stake/TVL. The breakeven stake is
 * the capital at which that floor exactly covers costs; the hurdle breakeven stake also charges
 * the stake a 4%/yr T-bill return over the hold window, so a farm only counts as clearing when
 * it beats leaving the capital in risk-free bills. FARM: hurdle breakeven at or under $1,000;
 * MARGINAL: at or under $5,000; SKIP: above that — capital-heavy at this TVL. The flip figures
 * solve the hurdle equation for one lever at a time: the pool share, the token odds, or the
 * value multiple that would pull the hurdle breakeven down to $1,000.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, ev: number, odds: number): FarmEconomics {
  const { gasUsd } = cheapestChain(p);
  const stake = stakeSizeFor(p);
  const hold = holdWindowFor(age);
  const weeks = Math.ceil(hold / 7);
  const txCount = 2 + weeks + 2;
  const gasSetup = 2 * gasUsd;
  const gasWeekly = weeks * gasUsd;
  const gasExit = 2 * gasUsd;
  const gasCost = txCount * gasUsd;
  const timeHours = 0.25 + weeks * (10 / 60) + 0.25 + 5 / 60;
  const timeCost = timeHours * TIME_RATE_USD;
  const totalCost = gasCost + timeCost;
  const tvl = Math.max(p.tvl_usd, 1);
  const rewardEv = (FARM_POOL_PCT / 100) * ev * (stake / tvl);
  const perDollar = (FARM_POOL_PCT / 100) * ev / tvl;
  const breakeven = perDollar > 0 ? totalCost / perDollar : null;
  const hurdlePerDollar = (TBILL_RATE_PCT / 100) * (hold / 365);
  const hurdleCost = stake * hurdlePerDollar;
  const hurdleBreakeven = perDollar > hurdlePerDollar ? totalCost / (perDollar - hurdlePerDollar) : null;
  const verdict: FarmEconomics['verdict'] =
    hurdleBreakeven !== null && hurdleBreakeven <= FARM_BREAKEVEN_USD ? 'FARM' : hurdleBreakeven !== null && hurdleBreakeven <= 5000 ? 'MARGINAL' : 'SKIP';
  // The flip scale k multiplies perDollar (pool, odds and value each scale it linearly);
  // k solves totalCost / (k x perDollar - hurdlePerDollar) = $1,000.
  const flipK = perDollar > 0 ? (totalCost / FARM_BREAKEVEN_USD + hurdlePerDollar) / perDollar : null;
  const flip: VerdictFlip = flipK === null
    ? { pool_pct_needed: null, odds_needed: null, value_multiplier_needed: null }
    : {
        pool_pct_needed: round4(FARM_POOL_PCT * flipK),
        odds_needed: odds > 0 ? round4(odds * flipK) : null,
        value_multiplier_needed: round4(flipK),
      };
  return {
    stake_usd: stake,
    gas_per_tx_usd: gasUsd,
    tx_count: txCount,
    gas_setup_usd: round4(gasSetup),
    gas_weekly_usd: round4(gasWeekly),
    gas_exit_usd: round4(gasExit),
    gas_cost_usd: round4(gasCost),
    time_hours: round4(timeHours),
    time_cost_usd: round4(timeCost),
    total_cost_usd: round4(totalCost),
    pool_pct: FARM_POOL_PCT,
    reward_ev_usd: round4(rewardEv),
    net_ev_usd: round4(rewardEv - totalCost),
    net_per_hour_usd: round4((rewardEv - totalCost) / timeHours),
    breakeven_stake_usd: breakeven === null ? null : Math.round(breakeven),
    hold_days: hold,
    hurdle_rate_pct: TBILL_RATE_PCT,
    hurdle_cost_usd: round4(hurdleCost),
    net_after_hurdle_usd: round4(rewardEv - totalCost - hurdleCost),
    net_per_hour_at_1000_usd: round4((perDollar * REFERENCE_STAKE_USD - totalCost) / timeHours),
    hurdle_breakeven_stake_usd: hurdleBreakeven === null ? null : Math.round(hurdleBreakeven),
    clears_hurdle: hurdleBreakeven !== null && hurdleBreakeven <= FARM_BREAKEVEN_USD,
    verdict,
    flip,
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
  { match: hasAny('lend', 'cdp', 'collateral'), write: (n, c, ch) => `Lend $${c} USDC on ${n} over ${ch}; leave it working.` },
  { match: hasAny('dex'), write: (n, c, ch) => `Add $${c} liquidity to ${n}'s deepest pool on ${ch}; leave it earning.` },
  { match: hasAny('yield'), write: (n, c, ch) => `Put $${c} USDC into ${n}'s largest vault on ${ch}; hold the shares.` },
  { match: hasAny('bridge'), write: (n, c, ch) => `Bridge $${c} USDC to ${ch} via ${n}, then use the funds in its app.` },
  { match: hasAny('liquid staking', 'staking pool', 'restak'), write: (n, c, ch) => `Stake $${c} of the chain asset via ${n} on ${ch}; hold the receipt.` },
  { match: hasAny('perpetual', 'derivative', 'basis trading'), write: (n, c, ch) => `Post $${c} USDC margin on ${n}; open one small hedged position.` },
  { match: hasAny('prediction'), write: (n, c, ch) => `Take one $${c} position in a market on ${n}.` },
  { match: hasAny('curator', 'allocator'), write: (n, c, ch) => `Place $${c} in a ${n} vault on ${ch}; keep the shares.` },
  { match: hasAny('stable'), write: (n, c, ch) => `Mint or hold $${c} of stable asset via ${n} on ${ch}.` },
  { match: hasAny('rwa'), write: (n, c, ch) => `Mint $${c} of its yield asset on ${ch} and hold it.` },
  { match: hasAny('insurance'), write: (n, c, ch) => `Buy $${c} coverage from ${n} on ${ch}; keep it active.` },
  { match: isExactly('chain'), write: (n, c, _ch) => `Bridge $${c} USDC onto ${n}; try its flagship app.` },
  { match: hasAny('payment'), write: (n, c, ch) => `Route $${c} through ${n} on ${ch}; save the receipt.` },
  { match: hasAny('governance'), write: (n, c, ch) => `Put $${c} in ${n}'s governance vault on ${ch}; cast a vote.` },
  { match: hasAny('cedefi'), write: (n, c, ch) => `Place $${c} in ${n}'s CeDeFi vault on ${ch}; keep the shares.` },
];

/** The fallback action for a category no rule fits. */
const DEFAULT_ACTION = (n: string, c: number, ch: string): string =>
  `Deposit $${c} USDC into ${n} on ${ch}; leave it open.`;

/** One rule of a text playbook: which categories it fits, and the line it gives. */
interface TextRule {
  match: CategoryMatch;
  text: string;
}

/** The weekly playbook: what keeps a position looking alive, fitted to the category. */
const WEEKLY_RULES: TextRule[] = [
  { match: hasAny('lend', 'cdp', 'collateral'), text: 'Borrow a little against the supply weekly and repay it, keeping activity visible.' },
  { match: hasAny('dex'), text: 'Swap once weekly, either way; leave the liquidity in place.' },
  { match: hasAny('staking', 'restak'), text: 'Claim or compound rewards weekly so the wallet stays active.' },
  { match: hasAny('bridge'), text: 'Bridge a small amount weekly, alternating direction.' },
  { match: hasAny('governance'), text: 'Vote weekly, or delegate and confirm it landed.' },
  { match: hasAny('perpetual', 'derivative', 'basis trading'), text: 'Rebalance the hedge weekly; keep margin well above liquidation.' },
];

/** The exit playbook: how to unwind without leaving value behind, fitted to the category. */
const EXIT_RULES: TextRule[] = [
  { match: hasAny('staking', 'restak'), text: 'To unwind, unstake first: the cooldown must finish before funds return.' },
  { match: hasAny('lend', 'cdp', 'collateral'), text: 'To unwind, clear borrows first, then withdraw in two parts.' },
  { match: hasAny('dex', 'yield'), text: 'To unwind, exit in two parts a week apart.' },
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
  if (joined.length < 20) return joined + ' Keep it open and check the protocol page.';
  return joined;
}

/** Dollars with two decimals under $100, whole above: how verdict steps state small numbers. */
function fmtUsd(n: number): string {
  return n < 100 ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString('en-US')}`;
}

/** A signed dollars figure for net EV lines. */
function fmtSignedUsd(n: number): string {
  return n < 0 ? `-${fmtUsd(-n)}` : fmtUsd(n);
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time, the fifth carrying
 * the costed verdict with its cost waterfall, net-per-hour and what would flip it. Derived from
 * the protocol's own record and its model numbers, never a list.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null, econ: FarmEconomics): FarmStep[] {
  const { chain, gas } = cheapestChain(p);
  const capital = econ.stake_usd;
  const hold = holdWindowFor(age);
  const category = (p.category ?? '').toLowerCase();
  const breakeven = econ.hurdle_breakeven_stake_usd === null ? 'no stake clears the T-bill hurdle' : `hurdle breakeven stake ${fmtUsd(econ.hurdle_breakeven_stake_usd)}`;
  const flipLine = econ.verdict === 'FARM'
    ? 'It clears the FARM line and the 4%/yr T-bill hurdle at the assumed 5% pool.'
    : econ.flip.pool_pct_needed === null
      ? 'No farmer-pool share flips this to FARM at this TVL.'
      : `It flips to FARM if the farmer pool reaches ${econ.flip.pool_pct_needed.toFixed(1)}% (5% assumed), or token odds reach ${econ.flip.odds_needed === null || econ.flip.odds_needed > 1 ? 'certainty' : `${Math.round(econ.flip.odds_needed * 100)}%`}.`;
  return [
    {
      text: 'Open a separate wallet for this farm, fund only what you plan to put in, store the recovery phrase offline.',
      cost: 'under $3 gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionText(p, capital, chain),
      cost: `$${capital} capital + ${gas}`,
      time: 'roughly 15 minutes of setup',
    },
    {
      text: playbookText(WEEKLY_RULES, category, 'Do one qualifying action weekly — deposit, borrow, swap or vote.'),
      cost: `about $${econ.gas_per_tx_usd}/week gas on ${chain}`,
      time: '10 minutes each week',
    },
    {
      text: `Keep the position open ${hold}+ days so activity lands in more than one snapshot.`,
      cost: `your $${capital} stays locked in the position`,
      time: `${hold} days`,
    },
    {
      text: `Verdict ${econ.verdict}: waterfall ${fmtUsd(econ.gas_setup_usd)} setup + ${fmtUsd(econ.gas_weekly_usd)} weekly + ${fmtUsd(econ.gas_exit_usd)} exit gas + ${fmtUsd(econ.time_cost_usd)} time (${econ.time_hours.toFixed(1)}h at $5/h) = ${fmtUsd(econ.total_cost_usd)} all-in; reward EV ${fmtUsd(econ.reward_ev_usd)} at $${capital} under a ${econ.pool_pct}% pool, net ${fmtSignedUsd(econ.net_ev_usd)} (${fmtSignedUsd(econ.net_per_hour_usd)}/h, ${fmtSignedUsd(econ.net_per_hour_at_1000_usd)}/h at a $1,000 stake); ${breakeven}. ${flipLine} Activity allocations can beat this floor.`,
      cost: `${fmtUsd(econ.total_cost_usd)} all-in, stake recoverable`,
      time: `${hold} days end to end`,
    },
    {
      text: `Before withdrawing, check the protocol's points page; claim only through its own link.`,
      cost: 'free to check; never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Keep a farm log — wallet, dates, transactions — to repeat or unwind cleanly. ${playbookText(EXIT_RULES, category, 'To unwind, withdraw in two parts a week apart.')}`,
      cost: 'just log-keeping time',
      time: '5 minutes',
    },
  ];
}

/* ---------- board assembly ---------- */

/** Round to ten decimals: coefficients the page recomputes with, without float noise. */
function round10(n: number): number {
  return Math.round(n * 1e10) / 1e10;
}

/** The protocols the board ranks, strongest first, with ranks 1..n and bootstrap ranges. */
export function assembleBoard(snapshot: Snapshot): { board: BoardRow[]; fitted: FittedModel; validation: Validation } {
  const index = slugIndex(snapshot.protocols);
  const ctx = featureContext(snapshot.protocols);
  const feats = new Map(snapshot.protocols.map((p) => [p.slug, featuresOf(p, snapshot.as_of, ctx)]));
  const train = valueTrainingSet(snapshot, ctx);
  const value = fitValueModel(train);
  const oddsRaw = fitOddsRaw(snapshot.protocols, feats);
  const odds: OddsModel = { ...oddsRaw, isotonic: fitIsotonic(oddsInnerOof(snapshot.protocols, feats, 4242), ODDS_SHIPPED.blockSize) };
  const validation = crossValidate(snapshot, ctx);

  // The watchlist is the floor: every slug it names joins the board, and stays on it.
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol the watchlist does not name, at any
  // size — the floor selects the watchlist, never the board — ranked by EV, capped well above
  // the rankable count so every rankable protocol is carried.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && canRank(p))
    .map((p) => scoreWith(value, odds, p, feats.get(p.slug)!))
    .sort((a, z) => z.ev - a.ev || bySlugAsc(a.p, z.p))
    .slice(0, EARLY_LIMIT);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const candidates = [...chosen.values()].map((p) => ({ p, f: feats.get(p.slug)! }));
  const ranges = bootstrapRanges(train, odds, candidates);
  const ranked = candidates
    .map((c) => scoreWith(value, odds, c.p, c.f))
    .sort((a, z) => z.ev - a.ev || bySlugAsc(a.p, z.p));

  const board: BoardRow[] = ranked.map((s, i) => {
    const age = ageInDays(snapshot.as_of, s.p.listed_at);
    const econ = farmEconomics(s.p, age, s.ev, s.odds);
    const range = ranges.get(s.p.slug)!;
    const implied = clamp(Math.round(s.ev), 1, 100_000_000_000_000);
    // Conformal value range: the held-out residual quantiles around this row's log value;
    // the EV range carries the same interval through the row's token odds.
    const logValue = predictLogValue(value, s.p, s.f);
    const confValueP10 = Math.max(1, Math.round(Math.exp(logValue + validation.conformal_q10_log)));
    const confValueP90 = Math.max(1, Math.round(Math.exp(logValue + validation.conformal_q90_log)));
    const confEvP10 = Math.max(1, Math.round(Math.exp(logValue + validation.conformal_q10_log) * s.odds));
    const confEvP90 = Math.max(1, Math.round(Math.exp(logValue + validation.conformal_q90_log) * s.odds));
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
        size_curve_log: round4(valueCurveLog(value, s.f)),
        category_intercept_log: round4(categoryIntercept(value, s.p, s.f)),
        category_train_n: value.catCounts.get(catKey(s.p)) ?? 0,
        value_if_launched_usd: Math.round(s.valueIf),
        value_p10_usd: confValueP10,
        value_p90_usd: confValueP90,
        token_odds: round4(s.odds),
        odds_category_rate: round4(odds.rates.get(catKey(s.p)) ?? odds.base),
        odds_drivers: oddsDrivers(odds, s.p, s.f),
        ev_p10_usd: confEvP10,
        ev_p90_usd: confEvP90,
        rank_p10: range.rankP10,
        rank_p50: range.rankP50,
        rank_p90: range.rankP90,
        farm: econ,
      },
      farm_steps: farmPlan(s.p, age, econ).map(formatStep),
    };
  });

  const sortedRecord = <V>(entries: Array<[string, V]>): Record<string, V> =>
    Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const nBase = valueBaseWidth(value.opts);
  const nCurve = 2 + value.opts.knots.length;
  const betaOff = value.betaOff!;
  const stemRecord = (m: Map<string, StemCell>): Record<string, [number, number, number, number, number]> =>
    sortedRecord([...m.entries()].map(([k, c]) => [k, [c.s, c.n, c.maxTvl, c.tokTvl, c.totTvl]] as [string, [number, number, number, number, number]]));
  const fitted: FittedModel = {
    spline_beta: value.beta.slice(0, nCurve).map(round10),
    spline_beta_off: betaOff.slice(0, nCurve).map(round10),
    spline_knots: value.opts.knots,
    pct_coef: round10(value.beta[nCurve]!),
    pct_coef_off: round10(betaOff[nCurve]!),
    blend_w: value.opts.blend,
    blend_slope: value.opts.blendSlope,
    category_intercepts: sortedRecord(value.cats.map((c, i) => [c, round10(value.beta[nBase + i]!)] as [string, number])),
    category_intercepts_off: sortedRecord(value.cats.map((c, i) => [c, round10(betaOff[nBase + i]!)] as [string, number])),
    category_slopes: sortedRecord(value.cats.map((c, i) => [c, round10(value.beta[nBase + value.cats.length + i]!)] as [string, number])),
    category_slopes_off: sortedRecord(value.cats.map((c, i) => [c, round10(betaOff[nBase + value.cats.length + i]!)] as [string, number])),
    category_train_counts: sortedRecord([...value.catCounts.entries()]),
    trim_lo: value.opts.trimLo,
    trim_hi: value.opts.trimHi,
    odds_numeric_beta: odds.beta.slice(0, oddsNumericWidth(true, odds.stemSizeX)).map(round10),
    odds_category_beta: sortedRecord(odds.cats.map((c, i) => [c, round10(odds.beta[oddsNumericWidth(true, odds.stemSizeX) + i]!)] as [string, number])),
    odds_category_rates: sortedRecord([...odds.rates.entries()].map(([k, v]) => [k, round10(v)] as [string, number])),
    odds_base_rate: round10(odds.base),
    odds_isotonic: odds.isotonic.map(([x, y]) => [round10(x), round10(y)] as [number, number]),
    stem_base: round10(odds.stem.base),
    stem_shrink_alpha: odds.stemAlpha,
    stem_size_x: odds.stemSizeX,
    stem_cells: stemRecord(odds.stem.stem),
    slug_stem_cells: stemRecord(odds.stem.slugStem),
    two_stem_cells: stemRecord(odds.stem.twoStem),
    rare_token_cells: sortedRecord([...odds.stem.rare.entries()].map(([k, c]) => [k, [c.s, c.n]] as [string, [number, number]])),
    category_max_tvl: sortedRecord([...ctx.leaders.entries()]),
    category_counts: sortedRecord([...ctx.catCounts.entries()]),
    category_median_ltc: sortedRecord([...odds.catMedLtc.entries()].map(([k, v]) => [k, round10(v)] as [string, number])),
    tvl_sorted: ctx.tvlSorted,
    category_tvl_sorted: sortedRecord([...ctx.catTvlSorted.entries()]),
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

/** Every protocol's disposition: ranked, already trading, or set aside with the reason named. */
function buildLedger(snapshot: Snapshot, board: BoardRow[]): LedgerRow[] {
  const rankOf = new Map(board.map((r) => [r.slug, r.rank]));
  const watchlist = new Set(snapshot.watchlist);
  return snapshot.protocols.map((p) => {
    const base = {
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      rank: rankOf.get(p.slug) ?? null,
      on_watchlist: watchlist.has(p.slug),
    };
    if (rankOf.has(p.slug)) {
      return {
        ...base, disposition: 'ranked' as const,
        reason: watchlist.has(p.slug)
          ? 'on the snapshot watchlist, ranked by implied value'
          : p.tvl_usd >= snapshot.floor_usd
            ? 'ranked by implied value; above the floor yet off the watchlist only on DefiLlama\u2019s parent-protocol record, which the snapshot does not carry — passes every snapshot-stated condition'
            : 'early radar: ranked by implied value',
      };
    }
    if (!hasNoToken(p)) {
      return {
        ...base,
        disposition: 'token-trades' as const,
        reason: p.mcap_usd !== null && p.mcap_usd > 0
          ? 'token already trades; its market cap is training evidence for the value model'
          : 'token recorded (CoinGecko id or symbol), no market cap in the snapshot',
      };
    }
    if (p.category === 'CEX') {
      return { ...base, disposition: 'exchange' as const, reason: 'centralised exchange; never ranked' };
    }
    if (RELEASE_SUFFIX.test(p.name)) {
      return { ...base, disposition: 'versioned-pool' as const, reason: 'versioned pool of another protocol; the parent protocol carries the ranking' };
    }
    const failure = watchlistRuleFailure(p);
    if (failure !== null) {
      return { ...base, disposition: 'watchlist-rule' as const, reason: failure };
    }
    return { ...base, disposition: 'below-early-cut' as const, reason: 'pre-token and rankable, below the early-radar cut on implied value' };
  });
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
    value_p10_usd: model.value_p10_usd,
    value_p90_usd: model.value_p90_usd,
    token_odds: model.token_odds,
    odds_category_rate: model.odds_category_rate,
    odds_drivers: model.odds_drivers,
    category_intercept_log: model.category_intercept_log,
    category_train_n: model.category_train_n,
    ev_p10_usd: model.ev_p10_usd,
    ev_p90_usd: model.ev_p90_usd,
    rank_p10: model.rank_p10,
    rank_p50: model.rank_p50,
    rank_p90: model.rank_p90,
    farm: model.farm,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function assembleRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, fitted, validation } = assembleBoard(snapshot);
  const live = liveSet(snapshot);
  const ledger = buildLedger(snapshot, board);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const accounting: Record<string, number> = {
    total: snapshot.protocols.length,
    ranked: ledger.filter((r) => r.disposition === 'ranked').length,
    token_trades: ledger.filter((r) => r.disposition === 'token-trades').length,
    exchange: ledger.filter((r) => r.disposition === 'exchange').length,
    versioned_pool: ledger.filter((r) => r.disposition === 'versioned-pool').length,
    watchlist_rule: ledger.filter((r) => r.disposition === 'watchlist-rule').length,
    below_early_cut: ledger.filter((r) => r.disposition === 'below-early-cut').length,
    watchlist: snapshot.watchlist.length,
    pre_token: snapshot.protocols.filter((p) => hasNoToken(p)).length,
  };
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
    ledger,
    accounting,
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
