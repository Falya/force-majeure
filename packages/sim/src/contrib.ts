/**
 * Contribution of each building to a cascade (iteration 2 §5.4): the score with the building minus the score
 * without it (the same strike on the board with that plot left empty). Pure; ~1 resolve per building that fired.
 */
import { resolve, type ResolveCtx } from './resolve';
import { DEFAULT_RULES, type Rules } from './rules';
import type { Act, Board, Cascade, Kind } from './types';

export interface Contribution {
  at: number;
  kind: Kind;
  /** score(with) − score(without) */
  delta: number;
  /** the player's building */
  mine: boolean;
}

export function contributions(board0: Board, c: Cascade, rules: Rules = DEFAULT_RULES, ctx: ResolveCtx = {}, limit = 24): Contribution[] {
  const cells = new Map<number, Kind>();
  for (const e of c.events) if (e.type === 'react' && e.b && board0.cells[e.at]?.b === e.b && !cells.has(e.at)) cells.set(e.at, e.b);
  const out: Contribution[] = [];
  for (const [at, kind] of [...cells.entries()].slice(0, limit)) {
    const b: Board = { cells: board0.cells.map((x, i) => (i === at ? { b: null, ruin: null, was: null } : x)), people: board0.people.map((n, i) => (i === at && kind !== 'house' ? n : i === at ? 0 : n)), holy: board0.holy ?? [] };
    const without = resolve(b, c.act as Act, c.target, rules, {}, ctx).score;
    out.push({ at, kind, delta: c.score - without, mine: !!board0.cells[at]!.mine });
  }
  return out.sort((a, b) => b.delta - a.delta || a.at - b.at);
}
