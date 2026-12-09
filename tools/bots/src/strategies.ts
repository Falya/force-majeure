/**
 * Bot strategies (TZ §7): random, greedy by preview, omniscient, tourist, and "planner" bots that commit to
 * one family of buildings (to find winning archetypes).
 * A strategy sees the same information as the player. Greedy uses only what the UI shows: placement links
 * and the strike preview (first 2 steps). Omniscient and planners also read full cascades.
 */
import {
  N,
  links,
  previewScore,
  resolve,
  strikeTargets,
  type Action,
  type Kind,
  type Rng,
  type Rules,
  type RunState,
} from '@fm/sim';

export type Strategy = (s: RunState, rules: Rules, rng: Rng) => Action;

export const FAMILIES: Record<string, Kind[]> = {
  fire: ['grove', 'gas', 'fireworks'],
  water: ['tower'],
  herd: ['zoo', 'windmill'],
  crowd: ['church', 'food', 'house'],
  money: ['bank', 'tv'],
};
export const FAMILY_OF: Record<Kind, string> = Object.fromEntries(
  Object.entries(FAMILIES).flatMap(([f, ks]) => ks.map((k) => [k, f])),
) as Record<Kind, string>;

export interface StrikeOption {
  card: number;
  target: number;
  preview: number;
  full: number;
}

/** Every distinct strike in hand with its preview and full score. */
export function strikeOptions(s: RunState, rules: Rules, previewSteps = 2): StrikeOption[] {
  const out: StrikeOption[] = [];
  const seen = new Set<string>();
  s.hand.forEach((act, card) => {
    if (seen.has(act)) return;
    seen.add(act);
    for (const target of strikeTargets(act)) {
      const c = resolve(s.board, act, target, rules);
      out.push({ card, target, preview: previewScore(c, previewSteps), full: c.score });
    }
  });
  return out;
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

/** Value of the board for the next strike: the best single act in hand (full cascade). Targets: building cells and rows only. */
function bestStrikeValue(s: RunState, rules: Rules, board = s.board): number {
  let best = 0;
  const acts = [...new Set(s.hand)];
  for (const act of acts)
    for (const target of act === 'flood' || act === 'quake' ? [0, 7, 14, 21, 28, 35, 42] : Array.from({ length: N }, (_, i) => i)) {
      if (act !== 'flood' && act !== 'quake' && act !== 'tornado' && act !== 'meteor' && !board.cells[target]!.b) continue;
      const sc = resolve(board, act, target, rules).score;
      if (sc > best) best = sc;
    }
  return best;
}

function placeWith(s: RunState, offer: number, target: number) {
  const cells = s.board.cells.slice();
  cells[target] = { b: s.offers[offer]!, ruin: null, was: null };
  const people = s.board.people.slice();
  people[target] = s.offers[offer] === 'house' ? 3 : 0;
  return { cells, people };
}

export const randomBot: Strategy = (s, _rules, rng) => {
  if (s.phase === 'strike') {
    const card = rng.int(s.hand.length);
    const ts = strikeTargets(s.hand[card]!);
    return { type: 'strike', card, target: rng.pick(ts) };
  }
  if (s.phase === 'build') return { type: 'place', offer: rng.int(s.offers.length), target: rng.int(N) };
  return { type: 'next' };
};

/** Placement value from what the preview shows: links out + links in + crowd, never on a standing building of value. */
function linkValue(s: RunState, rules: Rules, offer: number, target: number): number {
  const kind = s.offers[offer]!;
  const l = links(s.board, kind, target, rules);
  const replaced = s.board.cells[target]!.b ? 2 : 0;
  return l.out.length + l.in.length + l.crowd.length * 1.5 - replaced;
}

export const greedyBot: Strategy = (s, rules) => {
  if (s.phase === 'strike') {
    const o = argmax(strikeOptions(s, rules), (x) => x.preview + x.full * 1e-9);
    return { type: 'strike', card: o.card, target: o.target };
  }
  if (s.phase === 'build') {
    const opts: { offer: number; target: number }[] = [];
    for (let offer = 0; offer < s.offers.length; offer++) for (let target = 0; target < N; target++) opts.push({ offer, target });
    const o = argmax(opts, (x) => linkValue(s, rules, x.offer, x.target));
    return { type: 'place', ...o };
  }
  return { type: 'next' };
};

/** Greedy with the full preview (A/B flag preview=full): placement by links, strike by the full cascade. */
export const greedyFullBot: Strategy = (s, rules, rng) => {
  if (s.phase === 'strike') return strikeFull(s, rules);
  return greedyBot(s, rules, rng);
};

/** Strike with full knowledge: best full score (second act sees the board left by the first). */
export const strikeFull = (s: RunState, rules: Rules): Action => {
  const o = argmax(strikeOptions(s, rules), (x) => x.full);
  return { type: 'strike', card: o.card, target: o.target };
};

/**
 * Planner: places to maximise the best next strike; `focus` (a family) gets a bonus so the bot commits to an archetype.
 * Cells considered: the 20 best by preview links (keeps it fast).
 */
export function plannerBot(focus: string | null, focusBonus = 1.6): Strategy {
  return (s, rules) => {
    if (s.phase === 'strike') return strikeFull(s, rules);
    if (s.phase === 'build') {
      let best = { offer: 0, target: 0 };
      let bv = -Infinity;
      for (let offer = 0; offer < s.offers.length; offer++) {
        const kind = s.offers[offer]!;
        const bonus = focus && FAMILY_OF[kind] === focus ? focusBonus : 1;
        const cand = Array.from({ length: N }, (_, i) => i)
          .map((target) => ({ target, v: linkValue(s, rules, offer, target) }))
          .sort((a, b) => b.v - a.v || a.target - b.target)
          .slice(0, 12);
        for (const { target } of cand) {
          const v = bestStrikeValue(s, rules, placeWith(s, offer, target)) * bonus;
          if (v > bv) {
            bv = v;
            best = { offer, target };
          }
        }
      }
      return { type: 'place', ...best };
    }
    return { type: 'next' };
  };
}

export const omniscientBot: Strategy = plannerBot(null);

/** A newcomer: places next to whatever is already there, strikes the best-looking of a few options it notices. */
export const touristBot: Strategy = (s, rules, rng) => {
  if (s.phase === 'strike') {
    const all = strikeOptions(s, rules);
    const noticed = all.filter(() => rng.int(3) === 0);
    const o = argmax(noticed.length ? noticed : all, (x) => x.preview);
    return { type: 'strike', card: o.card, target: o.target };
  }
  if (s.phase === 'build') {
    const offer = rng.int(s.offers.length);
    const opts = Array.from({ length: N }, (_, target) => ({ target, v: linkValue(s, rules, offer, target) + rng.int(3) }));
    return { type: 'place', offer, target: argmax(opts, (x) => x.v).target };
  }
  return { type: 'next' };
};
