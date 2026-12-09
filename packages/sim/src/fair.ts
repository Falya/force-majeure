/**
 * The contractors' fair (iteration 2 §2.3, §2.4): between rounds. Five items and a visible "Next":
 * the council's free build (1 of 3 common), 3 buildings for sale, 2 decrees; reroll and plots.
 * Everything is generated from the seed, the round and the number of rerolls — the same fair every time.
 */
import { makeRng } from './rng';
import type { Rules } from './rules';
import { COMMON, SPECIALS, STRIKE_ACTS, isSpecial, rarityOf, type Board, type CommonKind, type Kind, type SpecialKind } from './types';

export type StrikeAct = (typeof STRIKE_ACTS)[number];

export interface ShopItem {
  kind: Kind;
  price: number;
  sold: boolean;
}

export type Decree =
  | { type: 'upgrade'; act: StrikeAct; price: number; sold: boolean }
  | { type: 'burn'; price: number; sold: boolean }
  | { type: 'buyAct'; act: StrikeAct; price: number; sold: boolean };

export interface Fair {
  /** the council's free build: 1 of these, once per fair */
  free: CommonKind[];
  freeUsed: boolean;
  shop: ShopItem[];
  decrees: Decree[];
  rerolls: number;
}

function pickCommon(rng: ReturnType<typeof makeRng>, rules: Rules, not: readonly Kind[]): CommonKind {
  const pool = COMMON.filter((k) => !not.includes(k));
  const total = pool.reduce((s, k) => s + rules.offerWeight[k], 0);
  let r = rng.int(total);
  for (const k of pool) {
    r -= rules.offerWeight[k];
    if (r < 0) return k;
  }
  return pool[0]!;
}

export function freeOffers(seed: string, round: number, rules: Rules): CommonKind[] {
  const rng = makeRng(`${seed}|free:${round}`);
  const out: CommonKind[] = [];
  while (out.length < rules.offers) out.push(pickCommon(rng, rules, out));
  return out;
}

/** A special that suits the town (iteration 2 §5, "first purchase"): a cheap deterministic heuristic over what stands. */
export function suitedSpecial(board: Board, not: readonly Kind[] = []): SpecialKind {
  const n = (k: Kind) => board.cells.filter((c) => c.b === k).length;
  const order: [SpecialKind, number][] = [
    ['belfry', n('church') * 3 + n('house')],
    ['barn', n('zoo') * 4 + n('windmill') * 2],
    ['telecom', n('tv') * 5 + n('bank') * 2],
    ['firehouse', n('gas') + n('fireworks') + n('bank') * 2],
    ['monument', 4],
  ];
  order.sort((a, b) => b[1] - a[1]);
  return order.find(([k]) => !not.includes(k))?.[0] ?? 'monument';
}

export interface ShopOpts {
  /** a special is guaranteed among the buildings (boss beaten / second fair) */
  special?: SpecialKind | true;
  /** slot 0 is this building, free (first fair: the insurance office) */
  gift?: Kind;
  /** upgraded acts (no second upgrade of the same act) */
  up: readonly string[];
}

export function shopFor(seed: string, round: number, rerolls: number, rules: Rules, board: Board, o: ShopOpts): { shop: ShopItem[]; decrees: Decree[] } {
  const rng = makeRng(`${seed}|shop:${round}:${rerolls}`);
  const onBoard = board.cells.map((c) => c.b).filter((b): b is Kind => !!b);
  const kinds: Kind[] = [];
  for (let i = 0; i < rules.shopSlots; i++) {
    const r = rng.int(100);
    let k: Kind;
    const freeSpecials = SPECIALS.filter((s) => !kinds.includes(s) && !onBoard.includes(s));
    if (r >= rules.rarity[0] + rules.rarity[1] && !kinds.includes('circus') && !onBoard.includes('circus')) k = 'circus';
    else if (r >= rules.rarity[0] && freeSpecials.length) k = rng.pick(freeSpecials);
    else k = pickCommon(rng, rules, kinds);
    kinds.push(k);
  }
  if (o.special && !kinds.some((k) => isSpecial(k))) {
    const pool = SPECIALS.filter((s) => !kinds.includes(s) && !onBoard.includes(s));
    const want = o.special === true ? (pool.length ? rng.pick(pool) : null) : o.special;
    if (want) kinds[1] = want;
  }
  if (o.gift && !onBoard.includes(o.gift)) kinds[0] = o.gift;
  const shop = kinds.map((kind, i) => ({ kind, price: i === 0 && o.gift === kind ? 0 : rules.price[rarityOf(kind)], sold: false }));
  const decrees: Decree[] = [];
  for (let i = 0; i < rules.decreeSlots; i++) {
    const canUp = STRIKE_ACTS.filter((a) => !o.up.includes(a) && !decrees.some((d) => d.type === 'upgrade' && d.act === a));
    const types = ['upgrade', 'burn', 'buyAct'].filter((t) => (t === 'upgrade' ? canUp.length > 0 : !decrees.some((d) => d.type === t)));
    const type = rng.pick(types);
    if (type === 'upgrade') decrees.push({ type, act: rng.pick(canUp), price: rules.upgradePrice, sold: false });
    else if (type === 'burn') decrees.push({ type, price: rules.burnPrice, sold: false });
    else decrees.push({ type: 'buyAct', act: rng.pick(STRIKE_ACTS), price: rules.buyActPrice, sold: false });
  }
  return { shop, decrees };
}
