// Launch Radar's value model: one sealed snapshot in, one ranked board of
// pre-token protocols out. Every figure on the board is derived from the
// snapshot's own numbers by the formulas below. No protocol is ever named in
// the model: the same arithmetic scores every row.
//
// THE MODEL (also stated on the dashboard, in the same words):
//
//   1. Peer multiple. For every protocol in the snapshot that already records
//      a token with a market cap, form the ratio mcap / TVL. Single ratios
//      are winsorised at the whole field's 5th and 95th percentiles first,
//      because one low-float token can sit at several hundred times its TVL
//      and poison every median it touches. A category's multiple is the
//      median of its own protocols' winsorised ratios, then shrunk toward
//      the global median with a prior weight of 8 peers, because most
//      categories have only a handful of tokened peers:
//          multiple(cat) = (n x median(cat) + 8 x median(all)) / (n + 8)
//      and no category multiple may exceed the field's 90th-percentile
//      ratio: no launch in the record supports more. A protocol with no
//      category, or a category with no tokened peers, takes the global
//      median. The board publishes each multiple with the peer count
//      behind it.
//   2. Custody and managed-asset haircut. In Bridge, Canonical Bridge, Cross
//      Chain Bridge, Liquid Staking, Liquid Restaking, Restaking, Restaked
//      BTC, Risk Curators and Onchain Capital Allocator, the TVL is other
//      people's assets — in transit, in custody, or deposited into vaults
//      the protocol manages — and a token captures only fees on it, so the
//      multiple is cut by 40%.
//   3. Thin categories. A category with fewer than three tokened peers has
//      its multiple pulled halfway back to the global median: one or two
//      survivors are an anecdote, not a market.
//   3. Momentum. The 7-day TVL change, clamped to [-40%, +80%], moves the
//      value by at most -6% / +12%: factor = 1 + 0.15 x change / 100.
//      A protocol that reports no change is scored at factor 1.
//   4. Track record. A protocol DefiLlama has tracked longer has a longer
//      public record behind it: factor = 0.70 + 0.30 x min(age, 1460) / 1460
//      days. A protocol with no listed date is scored at the field's median
//      age, computed from the snapshot, never a constant.
//
//   implied_value_usd = round(TVL x multiple x haircut x momentum x record)
//
// The board ranks every protocol that records no token, minus the ones that
// are not launches of their own: centralised exchanges, versioned pools of a
// parent protocol, and wrapped or staked products of a token that already
// trades (the same exclusions the house's watchlist rule states). Every
// watchlist slug is on the board. Protocols that already record a token are
// never ranked: they are set aside as the live set, at the market's own
// values, and the dashboard shows them apart from the board.

import { farmSteps } from './farm.ts';

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The model's constants, as the dashboard states them. */
export const MODEL = {
  prior_weight: 8,
  ratio_winsor_lo: 0.05,
  ratio_winsor_hi: 0.95,
  multiple_cap_percentile: 0.9,
  custody_haircut: 0.6,
  custody_categories: ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaking', 'Restaked BTC', 'Risk Curators', 'Onchain Capital Allocator'],
  thin_peer_threshold: 3,
  momentum_weight: 0.15,
  momentum_floor: -40,
  momentum_cap: 80,
  record_floor: 0.7,
  record_range: 0.3,
  record_days: 1460,
} as const;

export const MODEL_VERSION = 'launch-radar-1';

/** One category's peer evidence: how many tokened peers, and the multiple they produce. */
export interface CategoryMultiple {
  category: string;
  peers: number;
  median_ratio: number;
  multiple: number;
  custody: boolean;
}

/** The whole peer table the model derived from the snapshot, for the dashboard to publish. */
export interface PeerTable {
  global_median: number;
  tokened_peers: number;
  median_age_days: number;
  categories: CategoryMultiple[];
}

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A percentile of a sorted list, by nearest rank. */
function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[at]!;
}

/** Winsorise a list between two of its own percentiles: extremes are pulled in, never dropped. */
function winsorised(values: number[], lo: number, hi: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const loV = percentile(sorted, lo);
  const hiV = percentile(sorted, hi);
  return values.map((v) => Math.min(hiV, Math.max(loV, v)));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A wrapped asset's own ticker as a whole name: W plus the asset's symbol (WBTC, WETH, WSOL). */
const WRAPPED_TICKER = /^W[A-Z]{2,4}$/;

/** A bridged variant of a stablecoin: the stablecoin's ticker with a trailing digit (USDT0). */
const BRIDGED_STABLE = /^(USDT|USDC|USDE|DAI|USD)\d+$/i;

/**
 * Whether a pre-token protocol is a launch candidate of its own, not an
 * exchange, a versioned pool, a deployment of a protocol whose token already
 * trades, or a wrapped or staked product of one. The house's watchlist rule
 * states the same exclusions; the last two patterns are the naming
 * conventions wrapped and bridged assets carry, which is how the record's
 * WBTC and USDT0 read. `tokenedNames` is the snapshot's own list of names
 * that already record a token: a protocol whose name is one of those names
 * plus a suffix (a chain, a product line) is that protocol's deployment,
 * and its value already trades under the parent's token.
 */
export function isLaunchCandidate(p: SnapshotProtocol, tokenedNames: ReadonlySet<string> = new Set()): boolean {
  if (!isPreToken(p)) return false;
  if (p.category === 'CEX') return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_TICKER.test(p.name) || BRIDGED_STABLE.test(p.name)) return false;
  for (const parent of tokenedNames) {
    if (p.name.startsWith(`${parent} `)) return false;
  }
  const words = p.name.toLowerCase().split(/[^a-z]+/);
  if (words.includes('wrapped') || words.includes('staked') || words.includes('staking')) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** Derive the peer table from the snapshot: category multiples, the global median, the median age. */
export function buildPeerTable(snapshot: Snapshot): PeerTable {
  const tokened = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  // One pass of winsorising over the whole field first: a single low-float
  // token at hundreds of times its TVL must not reach any category's median.
  const allRatios = winsorised(
    tokened.map((p) => p.mcap_usd! / p.tvl_usd),
    MODEL.ratio_winsor_lo,
    MODEL.ratio_winsor_hi,
  );
  const ratioBySlug = new Map(tokened.map((p, i) => [p.slug, allRatios[i]!]));
  const globalMedian = median(allRatios);
  const multipleCap = percentile([...allRatios].sort((a, b) => a - b), MODEL.multiple_cap_percentile);

  const byCategory = new Map<string, number[]>();
  for (const p of tokened) {
    if (p.category === null) continue;
    const list = byCategory.get(p.category) ?? [];
    list.push(ratioBySlug.get(p.slug)!);
    byCategory.set(p.category, list);
  }
  const categories: CategoryMultiple[] = [...byCategory.entries()]
    .map(([category, ratios]) => {
      const med = median(ratios);
      const shrunk = (ratios.length * med + MODEL.prior_weight * globalMedian) / (ratios.length + MODEL.prior_weight);
      return {
        category,
        peers: ratios.length,
        median_ratio: round4(med),
        multiple: round4(Math.min(shrunk, multipleCap)),
        custody: (MODEL.custody_categories as readonly string[]).includes(category),
      };
    })
    .sort((a, b) => (a.category < b.category ? -1 : 1));

  const ages = snapshot.protocols
    .map((p) => ageDays(snapshot.as_of, p.listed_at))
    .filter((a): a is number => a !== null);

  return {
    global_median: round4(globalMedian),
    tokened_peers: tokened.length,
    median_age_days: Math.round(median(ages)),
    categories,
  };
}

/** The multiple one protocol is scored with, and whether the custody haircut applied. */
export function multipleFor(p: SnapshotProtocol, peers: PeerTable): { multiple: number; raw: number; peers_n: number; custody: boolean; thin: boolean } {
  const row = p.category === null ? undefined : peers.categories.find((c) => c.category === p.category);
  let raw = row ? row.multiple : peers.global_median;
  const thin = row !== undefined && row.peers < MODEL.thin_peer_threshold;
  if (thin) raw = (raw + peers.global_median) / 2;
  const custody = p.category !== null && (MODEL.custody_categories as readonly string[]).includes(p.category);
  return { multiple: custody ? raw * MODEL.custody_haircut : raw, raw, peers_n: row ? row.peers : 0, custody, thin };
}

/** The momentum factor from a 7-day change, clamped as the model states. */
export function momentumFactor(change7d: number | null): { pct: number; factor: number } {
  const raw = finite(change7d ?? Number.NaN, 0);
  const pct = change7d === null ? 0 : Math.min(MODEL.momentum_cap, Math.max(MODEL.momentum_floor, raw));
  return { pct, factor: 1 + (pct / 100) * MODEL.momentum_weight };
}

/** The track-record factor from an age in days, as the model states. */
export function recordFactor(age: number | null, medianAge: number): number {
  const days = age ?? medianAge;
  return MODEL.record_floor + (Math.min(Math.max(days, 0), MODEL.record_days) / MODEL.record_days) * MODEL.record_range;
}

/** One protocol's full scoring breakdown. */
export interface Scoring {
  implied: number;
  multiple: number;
  raw_multiple: number;
  peers_n: number;
  custody: boolean;
  thin: boolean;
  momentum_pct: number;
  momentum_factor: number;
  record_factor: number;
  age_days: number | null;
}

/** Score one protocol under the model. */
export function score(p: SnapshotProtocol, snapshot: Snapshot, peers: PeerTable): Scoring {
  const m = multipleFor(p, peers);
  const mom = momentumFactor(p.change_7d);
  const age = ageDays(snapshot.as_of, p.listed_at);
  const rec = recordFactor(age, peers.median_age_days);
  const implied = Math.max(1, Math.round(p.tvl_usd * m.multiple * mom.factor * rec));
  return {
    implied,
    multiple: round4(m.multiple),
    raw_multiple: round4(m.raw),
    peers_n: m.peers_n,
    custody: m.custody,
    thin: m.thin,
    momentum_pct: mom.pct,
    momentum_factor: round4(mom.factor),
    record_factor: round4(rec),
    age_days: age,
  };
}

/** One row of board.json: the ranked board's row, with the model's breakdown attached. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    raw_multiple: number;
    category_peers: number;
    custody_haircut: boolean;
    thin_peer_pull: boolean;
    momentum_pct: number;
    momentum_factor: number;
    record_factor: number;
  };
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so it is shown at the market's own value, never ranked. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  symbol: string | null;
}

/** Everything the dashboard renders: the board, the live set, the peer table and the model statement. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: typeof MODEL;
  peers: PeerTable;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
}

/** Build the ranked board: every launch candidate, every watchlist slug, strongest first. */
export function buildBoard(snapshot: Snapshot, peers: PeerTable): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const tokenedNames = new Set(snapshot.protocols.filter((p) => !isPreToken(p)).map((p) => p.name));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    if (isLaunchCandidate(p, tokenedNames) || watch.has(p.slug)) {
      if (isPreToken(p)) chosen.set(p.slug, p);
    }
  }
  const scored = [...chosen.values()].map((p) => ({ p, s: score(p, snapshot, peers) }));
  scored.sort(
    (a, b) =>
      b.s.implied - a.s.implied ||
      b.p.tvl_usd - a.p.tvl_usd ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    listed_at: p.listed_at,
    token_status: 'pre-token' as const,
    watchlist: watch.has(p.slug),
    age_days: s.age_days,
    implied_value_usd: s.implied,
    model: {
      multiple: s.multiple,
      raw_multiple: s.raw_multiple,
      category_peers: s.peers_n,
      custody_haircut: s.custody,
      thin_peer_pull: s.thin,
      momentum_pct: s.momentum_pct,
      momentum_factor: s.momentum_factor,
      record_factor: s.record_factor,
    },
    farm_steps: farmSteps(p, s.age_days),
  }));
}

/** The live set: protocols that already record a token, by market cap, set aside from the board. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      symbol: p.symbol,
    }));
}

/** Everything the entry hands in: the board and the dashboard's data, from one snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const peers = buildPeerTable(snapshot);
  const board = buildBoard(snapshot, peers);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: MODEL,
    peers,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) if (!known.has(r.slug)) return `${r.slug} is not one of the snapshot's protocols`;
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `rank ${i + 1} outranks rank ${i} on implied value`;
  }
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) {
    return 'every row carries the same implied value: a board that ranks nothing by value is not a ranking';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
