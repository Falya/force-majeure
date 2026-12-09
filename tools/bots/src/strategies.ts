/**
 * Bot strategies (iteration 2 §7): random, tourist (strikes a "NOT HERE" sign, buys at random), greedy with the full preview and
 * the "buyer" (greedy by score delta per dollar), omniscient (plans two strikes ahead), planners by family and by special building.
 * A strategy sees what the player sees: the full strike preview and the build delta preview (both are exact resolve() calls).
 */
import {
  COMMON,
  N,
  canBurn,
  canPlaceKind,
  canPlayAct,
  canStrikeAt,
  collection,
  ctxFor,
  isOmen,
  isSpecial,
  links,
  plotPrice,
  rebuild,
  rerollPrice,
  resolve,
  strikeTargets,
  xOf,
  yOf,
  type Act,
  type Action,
  type Board,
  type Kind,
  type ResolveCtx,
  type Rng,
  type Rules,
  type RunState,
  type SpecialKind,
} from '@fm/sim';

export type Strategy = (s: RunState, rules: Rules, rng: Rng) => Action;

export const FAMILIES: Record<string, Kind[]> = {
  fire: ['grove', 'gas', 'fireworks'],
  water: ['tower'],
  herd: ['zoo', 'windmill'],
  crowd: ['church', 'food', 'house'],
  money: ['bank', 'tv'],
};
export const FAMILY_OF: Record<string, string> = Object.fromEntries(Object.entries(FAMILIES).flatMap(([f, ks]) => ks.map((k) => [k, f])));

export interface StrikeOption {
  card: number;
  act: Act;
  target: number;
  full: number;
}

const argmax = <T>(xs: T[], f: (x: T) => number): T => {
  let best = xs[0] as T;
  let bv = -Infinity;
  for (const x of xs) {
    const v = f(x);
    if (v > bv) {
      bv = v;
      best = x;
    }
  }
  return best;
};

/** Every distinct playable strike in hand with its full (exact) score. */
export function strikeOptions(s: RunState, rules: Rules, board: Board = s.board, ctx: ResolveCtx = ctxFor(s, rules)): StrikeOption[] {
  const out: StrikeOption[] = [];
  const seen = new Set<string>();
  s.hand.forEach((act, card) => {
    if (seen.has(act) || !canPlayAct(s, act)) return;
    seen.add(act);
    for (const target of strikeTargets(act)) {
      if (!canStrikeAt(s, target)) continue;
      out.push({ card, act, target, full: resolve(board, act, target, rules, {}, ctx).score });
    }
  });
  return out;
}

/** The three "NOT HERE" signs (§4.1 gag 1): the three best cells for an act by the full preview. */
export function signs(s: RunState, rules: Rules, act: Act): number[] {
  const ctx = ctxFor(s, rules);
  return strikeTargets(act)
    .filter((t) => canStrikeAt(s, t))
    .map((t) => ({ t, v: resolve(s.board, act, t, rules, {}, ctx).score }))
    .sort((a, b) => b.v - a.v || a.t - b.t)
    .slice(0, 3)
    .map((x) => x.t);
}

// ---------------------------------------------------------------- strikes

/** Best single strike; an omen goes first when only one strike is left (omens are free). */
function bestStrike(s: RunState, rules: Rules): StrikeOption {
  const opts = strikeOptions(s, rules);
  const omens = opts.filter((o) => isOmen(o.act) && o.full > 0);
  if (omens.length && s.strikesLeft <= 1) return argmax(omens, (o) => o.full);
  return argmax(opts, (o) => o.full);
}

/** Upper estimate of what the hand can still score this round: best per card, top strikes + best omen. */
export function handPotential(s: RunState, rules: Rules): { est: number; perCard: number[] } {
  const ctx = ctxFor(s, rules);
  const best = new Map<Act, number>();
  for (const act of new Set(s.hand)) {
    let b = 0;
    for (const t of strikeTargets(act)) if (canStrikeAt(s, t)) b = Math.max(b, resolve(s.board, act, t, rules, {}, ctx).score);
    best.set(act, b);
  }
  const perCard = s.hand.map((a) => best.get(a) ?? 0);
  const strikes = s.hand.map((a, i) => ({ a, v: perCard[i]! })).filter((x) => !isOmen(x.a)).sort((a, b) => b.v - a.v);
  const omen = Math.max(0, ...s.hand.map((a, i) => (isOmen(a) && s.omensLeft > 0 ? perCard[i]! : 0)));
  const est = strikes.slice(0, s.strikesLeft).reduce((x, y) => x + y.v, 0) + omen;
  return { est, perCard };
}

/** Discard when the hand cannot make the quota: keep the best strike card (and a good omen), throw the rest. */
function maybeDiscard(s: RunState, rules: Rules): Action | null {
  if (s.discardsLeft <= 0) return null;
  const need = s.quota - s.roundScore;
  if (need <= 0) return null;
  const { est, perCard } = handPotential(s, rules);
  if (est >= need) return null;
  const bestStrikeCard = argmax(
    s.hand.map((a, i) => ({ a, i })).filter((x) => !isOmen(x.a)),
    (x) => perCard[x.i]!,
  );
  const cards = s.hand.map((_, i) => i).filter((i) => i !== bestStrikeCard?.i && perCard[i]! < need / 2);
  return cards.length ? { type: 'discard', cards } : null;
}

export const strikeFull = (s: RunState, rules: Rules): Action => {
  const d = maybeDiscard(s, rules);
  if (d) return d;
  const o = bestStrike(s, rules);
  return { type: 'strike', card: o.card, target: o.target };
};

/** Omniscient strike: tries the 6 best first strikes and the best follow-up on the board each leaves. */
export const strikePlanned = (s: RunState, rules: Rules): Action => {
  const d = maybeDiscard(s, rules);
  if (d) return d;
  const opts = strikeOptions(s, rules).sort((a, b) => b.full - a.full);
  if (s.strikesLeft + s.omensLeft <= 1 || opts.length === 0) return { type: 'strike', card: opts[0]!.card, target: opts[0]!.target };
  let best = opts[0]!;
  let bv = -1;
  const seen = new Set<string>();
  for (const o of opts) {
    if (seen.size >= 6) break;
    const key = `${o.act}`;
    if (seen.has(`${key}:${o.target}`)) continue;
    seen.add(`${key}:${o.target}`);
    const ctx = ctxFor(s, rules);
    const c = resolve(s.board, o.act, o.target, rules, {}, ctx);
    const hand = s.hand.slice();
    hand.splice(o.card, 1);
    const after: RunState = {
      ...s,
      board: rebuild(c.board, rules, false),
      hand,
      strikesLeft: s.strikesLeft - (isOmen(o.act) ? 0 : 1),
      omensLeft: s.omensLeft - (isOmen(o.act) ? 1 : 0),
      strikeNo: s.strikeNo + 1,
      paidRound: [...s.paidRound, ...c.paid],
      money: s.money + c.money,
    };
    const follow = after.strikesLeft > 0 && hand.length ? Math.max(0, ...strikeOptions(after, rules).map((x) => x.full)) : 0;
    const v = o.full + follow;
    if (v > bv) {
      bv = v;
      best = o;
    }
  }
  return { type: 'strike', card: best.card, target: best.target };
};

// ---------------------------------------------------------------- building value

/** Placement links (what the preview arrows show): links out + links in + crowd, minus replacing a building. */
function linkValue(s: RunState, rules: Rules, kind: Kind, target: number): number {
  const l = links(s.board, kind, target, rules);
  const replaced = s.board.cells[target]!.b ? (s.board.cells[target]!.mine ? 4 : 2) : 0;
  return l.out.length + l.in.length + l.crowd.length * 1.5 - replaced;
}

function withBuilding(board: Board, kind: Kind, target: number, perHouse: number): Board {
  const cells = board.cells.slice();
  cells[target] = { b: kind, ruin: null, was: null, mine: true };
  const people = board.people.slice();
  people[target] = kind === 'house' ? perHouse : 0;
  return { cells, people };
}

/** Value of a board for the next strike: the best single strike act in hand, over a limited set of targets (keeps bots fast). */
function boardValue(s: RunState, rules: Rules, board: Board, ctx: ResolveCtx, targets: Map<Act, number[]>, near: number): number {
  let best = 0;
  for (const [act, base] of targets) {
    const ts = new Set(base);
    if (near >= 0 && act !== 'flood' && act !== 'quake')
      for (let i = 0; i < N; i++) if (Math.abs(xOf(i) - xOf(near)) + Math.abs(yOf(i) - yOf(near)) <= 2) ts.add(i);
    if (near >= 0 && (act === 'flood' || act === 'quake')) ts.add(yOf(near) * 7);
    for (const t of ts) {
      if (!canStrikeAt(s, t)) continue;
      const v = resolve(board, act, t, rules, {}, ctx).score;
      if (v > best) best = v;
    }
  }
  return best;
}

/** Base targets: the 8 best cells per strike act in hand on the current board. */
function baseTargets(s: RunState, rules: Rules): Map<Act, number[]> {
  const ctx = ctxFor(s, rules);
  const m = new Map<Act, number[]>();
  for (const act of new Set(s.hand)) {
    if (isOmen(act)) continue;
    m.set(
      act,
      strikeTargets(act)
        .map((t) => ({ t, v: resolve(s.board, act, t, rules, {}, ctx).score }))
        .sort((a, b) => b.v - a.v || a.t - b.t)
        .slice(0, 8)
        .map((x) => x.t),
    );
  }
  return m;
}

/** Passive specials have no strike value of their own; the buyer counts them as a share of the quota. */
const PASSIVE: Partial<Record<SpecialKind, number>> = { office: 0.6, newsroom: 0.4, museum: 0.3, pawnshop: 0.3 };

export interface Candidate {
  source: 'free' | 'buy';
  index: number;
  kind: Kind;
  price: number;
  target: number;
  delta: number;
}

/** Score delta of every candidate building on its 5 best-linked cells (the build delta preview, §5.1). */
export function candidates(s: RunState, rules: Rules, cells = 5): Candidate[] {
  const fair = s.fair!;
  const targets = baseTargets(s, rules);
  const ctx = ctxFor(s, rules);
  const base = boardValue(s, rules, s.board, ctx, targets, -1);
  const out: Candidate[] = [];
  const items: { source: 'free' | 'buy'; index: number; kind: Kind; price: number }[] = [];
  if (!fair.freeUsed) fair.free.forEach((kind, index) => items.push({ source: 'free', index, kind, price: 0 }));
  fair.shop.forEach((it, index) => {
    if (!it.sold && it.price <= s.money) items.push({ source: 'buy', index, kind: it.kind, price: it.price });
  });
  for (const it of items) {
    const passive = isSpecial(it.kind) ? (PASSIVE[it.kind] ?? 0) : 0;
    const cand = Array.from({ length: N }, (_, i) => i)
      .filter((i) => canPlaceKind(s, it.kind, i) && !(isSpecial(s.board.cells[i]!.b) && s.board.cells[i]!.b !== it.kind))
      .map((target) => ({ target, v: linkValue(s, rules, it.kind, target) - (passive && s.board.cells[target]!.b ? 5 : 0) }))
      .sort((a, b) => b.v - a.v || a.target - b.target)
      .slice(0, cells);
    for (const { target } of cand) {
      const board = withBuilding(s.board, it.kind, target, rules.perHouse);
      const v = boardValue(s, rules, board, { ...ctx, mayorAt: target }, targets, target);
      out.push({ ...it, target, delta: v - base + passive * s.quota });
    }
  }
  return out;
}

const STRIKE_COUNT = (s: RunState, act: Act) => collection(s).filter((a) => a === act).length;

/**
 * The buyer: free build first (best delta), then buildings by delta per dollar, then decrees, a plot when a special
 * is blocked, one reroll when nothing was worth buying, then "Next".
 * `bonus(kind)` lets planners commit to a family or a special building.
 */
export function buyer(bonus: (k: Kind) => number = () => 1, opts: { cells?: number; reserve?: number } = {}): Strategy {
  return (s, rules) => {
    const fair = s.fair!;
    const cands = candidates(s, rules, opts.cells ?? 5);
    if (!fair.freeUsed) {
      const free = cands.filter((c) => c.source === 'free');
      const b = argmax(free, (c) => c.delta * bonus(c.kind));
      if (b) return { type: 'free', offer: b.index, target: b.target };
    }
    const buys = cands.filter((c) => c.source === 'buy' && c.price <= s.money);
    const good = buys.filter((c) => c.delta * bonus(c.kind) > 0 || (bonus(c.kind) > 1.5 && isSpecial(c.kind)));
    if (good.length) {
      const b = argmax(good, (c) => (c.delta * bonus(c.kind) + (bonus(c.kind) > 1.5 ? 1e6 : 0)) / Math.max(1, c.price));
      return { type: 'buy', slot: b.index, target: b.target };
    }
    // a plot when a wanted special is blocked
    const blocked = fair.shop.find((it) => !it.sold && isSpecial(it.kind) && !Array.from({ length: N }, (_, i) => i).some((i) => canPlaceKind(s, it.kind, i)));
    const pp = plotPrice(s, rules);
    if (blocked && pp !== null && s.money >= pp + blocked.price) return { type: 'plot' };
    // decrees: upgrade an act we hold twice or more; burn an omen when rich
    for (let i = 0; i < fair.decrees.length; i++) {
      const d = fair.decrees[i]!;
      if (d.sold || d.price > s.money - (opts.reserve ?? 0)) continue;
      if (d.type === 'upgrade' && STRIKE_COUNT(s, d.act) >= 2) return { type: 'decree', slot: i };
      if (d.type === 'burn' && s.money >= d.price + 4) {
        const omen = (['quake', 'flood'] as const).find((a) => canBurn(s, rules, a));
        if (omen) return { type: 'decree', slot: i, act: omen };
      }
    }
    if (fair.rerolls === 0 && s.money >= rerollPrice(s, rules) + 8) return { type: 'reroll' };
    return { type: 'leave' };
  };
}

// ---------------------------------------------------------------- bots

export const randomBot: Strategy = (s, rules, rng) => {
  if (s.phase === 'strike') {
    const playable = s.hand.map((a, i) => ({ a, i })).filter((x) => canPlayAct(s, x.a));
    const { a, i } = rng.pick(playable);
    const ts = strikeTargets(a).filter((t) => canStrikeAt(s, t));
    return { type: 'strike', card: i, target: rng.pick(ts) };
  }
  if (s.phase === 'fair') {
    if (!s.fair!.freeUsed) return { type: 'free', offer: rng.int(s.fair!.free.length), target: rng.int(N) };
    return { type: 'leave' };
  }
  return { type: 'next' };
};

/**
 * A newcomer: strikes one of the three "NOT HERE" signs of a random card; picks the free build and purchases at random,
 * but puts them on the cell the build preview circles as best (§5.1) — what a newcomer would do on screen.
 */
export const touristBot: Strategy = (s, rules, rng) => {
  if (s.phase === 'strike') {
    const playable = s.hand.map((a, i) => ({ a, i })).filter((x) => canPlayAct(s, x.a));
    const { a, i } = rng.pick(playable);
    return { type: 'strike', card: i, target: rng.pick(signs(s, rules, a)) };
  }
  if (s.phase === 'fair') {
    const fair = s.fair!;
    const bestCell = (source: 'free' | 'buy', index: number) => {
      const cs = candidates(s, rules, 4).filter((c) => c.source === source && c.index === index);
      return cs.length ? argmax(cs, (c) => c.delta).target : -1;
    };
    if (!fair.freeUsed) {
      const offer = rng.int(fair.free.length);
      const target = bestCell('free', offer);
      if (target >= 0) return { type: 'free', offer, target };
    }
    const afford = fair.shop.map((it, i) => ({ it, i })).filter((x) => !x.it.sold && x.it.price <= s.money);
    if (afford.length && rng.int(2) === 0) {
      const { i } = rng.pick(afford);
      const target = bestCell('buy', i);
      if (target >= 0) return { type: 'buy', slot: i, target };
    }
    return { type: 'leave' };
  }
  return { type: 'next' };
};

/** Greedy with the full strike preview and the buyer (delta per dollar). */
export const greedyBot: Strategy = (s, rules, rng) => {
  if (s.phase === 'strike') return strikeFull(s, rules);
  if (s.phase === 'fair') return buyer()(s, rules, rng);
  return { type: 'next' };
};

/** Planner: buyer with a bonus for its focus (a family or a special building), two-strike planning. */
export function plannerBot(focus: string | null): Strategy {
  const special = focus && !(focus in FAMILIES) ? focus : null;
  const bonus = (k: Kind) => (special ? (k === special ? 3 : 1) : focus && FAMILY_OF[k] === focus ? 1.6 : 1);
  const buy = buyer(bonus, { cells: 6 });
  return (s, rules, rng) => {
    if (s.phase === 'strike') return strikePlanned(s, rules);
    if (s.phase === 'fair') {
      // a special planner buys a plot early when its building is on sale and no plot is free
      if (special) {
        const it = s.fair!.shop.find((x) => !x.sold && x.kind === special);
        const pp = plotPrice(s, rules);
        if (it && !Array.from({ length: N }, (_, i) => i).some((i) => canPlaceKind(s, it.kind, i)) && pp !== null && s.money >= pp + it.price) return { type: 'plot' };
      }
      return buy(s, rules, rng);
    }
    return { type: 'next' };
  };
}

export const omniscientBot: Strategy = plannerBot(null);

export const COMMON_KINDS = COMMON;
