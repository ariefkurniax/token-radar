// Token Radar's scoring model (radar-2): the sealed snapshot goes in, a ranked board comes out.
//
// What the board holds: every protocol on the snapshot's watchlist — the floor, never the ceiling —
// plus the strongest pre-token protocols below that floor, picked by the model's own numbers. A
// protocol counts as pre-token when its record shows no market cap, no CoinGecko id and no symbol.
// Protocols whose token already trades are kept in a separate live view at their market values and
// never enter the ranking.
//
// How a protocol is scored (scoreProtocol): only its own snapshot figures, combined in five steps.
//   base       tvl_usd x 0.25 — a token's fully diluted value per dollar locked
//   growth     the seven-day TVL change, clamped to [-60, +150]%, weighted 0.6 on the way up and
//              0.35 on the way down: a weekly dip is usually the market, growth is the protocol
//   maturity   0.55 + 0.45 x sqrt(min(age, 1460) / 1460): age pays off fast, then flattens out
//              (a protocol with no listing date is read as a year old)
//   chains     1 + 0.03 per chain past the first, capped at seven extra chains
//   dominance  0.85 + 0.30 x (tvl / the category's biggest TVL): the leader of a category is
//              worth more per TVL dollar than a small name in a crowded field
//   implied    max(1, round(base x growth x maturity x chains x dominance))
// Names are never special-cased: one function scores every row, and each row carries the
// multipliers so the dashboard can show the working.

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

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  base_multiple: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight_up: number;
  growth_weight_down: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_cap: number;
  dominance_floor: number;
  dominance_range: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_floor: -60,
  growth_cap: 150,
  growth_weight_up: 0.6,
  growth_weight_down: 0.35,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1460,
  unknown_age_days: 365,
  chain_step: 0.03,
  chain_cap: 7,
  dominance_floor: 0.85,
  dominance_range: 0.3,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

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

/** One row's model breakdown: every multiplier the dashboard shows. */
export interface ModelBreakdown {
  base_multiple: number;
  age_days: number | null;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  dominance_multiplier: number;
  category_share: number | null;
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
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  dominance_multiplier: number;
  category_share: number | null;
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

/** Everything the dashboard renders: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: ModelConstants;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  category_max_tvl: Record<string, number>;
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

/** Round to four decimals, for the multipliers the dashboard shows. */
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

/** The growth factor: the seven-day change, clamped, with gains counting more than losses. */
export function growthFactor(change7d: number | null, model: ModelConstants): { growthPct: number; factor: number } {
  const growthPct = clamp(asFinite(change7d, 0), model.growth_floor, model.growth_cap);
  const weight = growthPct < 0 ? model.growth_weight_down : model.growth_weight_up;
  return { growthPct, factor: 1 + (growthPct / 100) * weight };
}

/** The maturity factor: age pays off fast, then flattens; an unknown age reads as one year. */
export function maturityFactor(age: number | null, model: ModelConstants): number {
  const years = clamp(age ?? model.unknown_age_days, 0, model.maturity_days) / model.maturity_days;
  return model.maturity_floor + Math.sqrt(years) * model.maturity_range;
}

/** The chain factor: each chain past the first adds a little, up to the cap. */
export function chainFactor(chains: string[], model: ModelConstants): number {
  const extra = clamp(chains.length - 1, 0, model.chain_cap);
  return 1 + extra * model.chain_step;
}

/** The dominance factor: TVL against the category's biggest TVL, or neutral with no category. */
export function dominanceFactor(
  protocol: SnapshotProtocol,
  leaders: Map<string, number>,
  model: ModelConstants,
): { factor: number; share: number | null } {
  if (protocol.category === null) return { factor: 1, share: null };
  const leader = leaders.get(protocol.category);
  if (leader === undefined || leader <= 0) return { factor: 1, share: null };
  const share = protocol.tvl_usd / leader;
  return { factor: model.dominance_floor + share * model.dominance_range, share };
}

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

/**
 * The scoring function: one protocol's implied value under the model, with its full breakdown.
 * It reads only the protocol's own snapshot fields and the category leaders, never a name.
 */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  leaders: Map<string, number>,
  model: ModelConstants,
): { implied: number; breakdown: ModelBreakdown } {
  const age = ageInDays(asOf, protocol.listed_at);
  const growth = growthFactor(protocol.change_7d, model);
  const maturity = maturityFactor(age, model);
  const chains = chainFactor(protocol.chains, model);
  const dominance = dominanceFactor(protocol, leaders, model);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growth.factor * maturity * chains * dominance.factor));
  return {
    implied,
    breakdown: {
      base_multiple: model.base_multiple,
      age_days: age,
      growth_pct: growth.growthPct,
      growth_multiplier: round4(growth.factor),
      maturity_multiplier: round4(maturity),
      chain_multiplier: round4(chains),
      dominance_multiplier: round4(dominance.factor),
      category_share: dominance.share === null ? null : round4(dominance.share),
    },
  };
}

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

/** Implied value descending, slug ascending: the board's one ordering. */
function byImpliedDesc(a: { implied: number; slug: string }, b: { implied: number; slug: string }): number {
  return b.implied - a.implied || bySlugAsc(a, b);
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function assembleBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = slugIndex(snapshot.protocols);
  const leaders = categoryLeaders(snapshot.protocols);
  const scored = new Map<string, { p: SnapshotProtocol; implied: number; breakdown: ModelBreakdown }>();
  const score = (p: SnapshotProtocol) => {
    let entry = scored.get(p.slug);
    if (entry === undefined) {
      const { implied, breakdown } = scoreProtocol(p, snapshot.as_of, leaders, model);
      entry = { p, implied, breakdown };
      scored.set(p.slug, entry);
    }
    return entry;
  };

  // The watchlist is the floor: every slug it names joins the board, and stays on it.
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: the pre-token protocols below the watchlist floor with the highest implied
  // value, capped. A protocol already chosen is never displaced by an early one.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && canRank(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => ({ slug: p.slug, implied: score(p).implied }))
    .sort(byImpliedDesc)
    .slice(0, EARLY_LIMIT);
  for (const e of early) {
    const p = index.get(e.slug);
    if (p !== undefined) chosen.set(e.slug, p);
  }

  const ranked = [...chosen.values()].map((p) => score(p)).sort((a, b) => byImpliedDesc(
    { implied: a.implied, slug: a.p.slug },
    { implied: b.implied, slug: b.p.slug },
  ));
  return ranked.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    implied_value_usd: s.implied,
    token_status: 'pre-token',
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.breakdown.age_days,
    mcap_usd: s.p.mcap_usd,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    model: s.breakdown,
    farm_steps: farmPlan(s.p, s.breakdown.age_days).map(formatStep),
  }));
}

/** Chains where one transaction costs about a dollar or less. */
const CHEAP_CHAIN_LIST = [
  'Abstract', 'Aptos', 'Arbitrum', 'Avalanche', 'Base', 'Berachain', 'Binance', 'Blast',
  'Celo', 'Fantom', 'Gnosis', 'Hyperliquid L1', 'Ink', 'Linea', 'Mantle', 'MegaETH',
  'Mode', 'Monad', 'NEAR', 'Optimism', 'Polygon', 'Scroll', 'Sei', 'Solana', 'Sonic',
  'Starknet', 'Sui', 'Taiko', 'Tron', 'Unichain', 'World Chain', 'Zora', 'zkSync Era',
];
const CHEAP_CHAINS = new Set(CHEAP_CHAIN_LIST);

/** The cheapest chain to farm a protocol on, and what a transaction there costs. */
export function cheapestChain(p: SnapshotProtocol): { chain: string; gas: string } {
  for (const c of p.chains) {
    if (CHEAP_CHAINS.has(c)) return { chain: c, gas: 'around $1 in gas' };
  }
  if (p.chains.includes('Ethereum')) return { chain: 'Ethereum', gas: 'around $12 in gas' };
  if (p.chains.length > 0) return { chain: p.chains[0]!, gas: 'around $3 in gas' };
  return { chain: 'its main chain', gas: 'around $3 in gas' };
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

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const { chain, gas } = cheapestChain(p);
  const capital = stakeSizeFor(p);
  const hold = holdWindowFor(age);
  const category = (p.category ?? '').toLowerCase();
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
      cost: 'roughly $2 in gas per week',
      time: '10 minutes each week',
    },
    {
      text: `Keep the position open for at least ${hold} days so your activity lands in more than one snapshot.`,
      cost: `your $${capital} stays locked in the position`,
      time: `${hold} days`,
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
    growth_multiplier: model.growth_multiplier,
    maturity_multiplier: model.maturity_multiplier,
    chain_multiplier: model.chain_multiplier,
    dominance_multiplier: model.dominance_multiplier,
    category_share: model.category_share,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function assembleRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = assembleBoard(snapshot, model);
  const live = liveSet(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const leaders = categoryLeaders(snapshot.protocols);
  const category_max_tvl = Object.fromEntries([...leaders.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    category_max_tvl,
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
