/**
 * Build delta preview (iteration 2 §5.1): "with this: ⚡ 360 → 1 120" for every act in hand, by the full resolve()
 * at each act's best cell; and the best cell for the selected building (outlined on the board).
 */
import { N, canPlaceKind, canStrikeAt, ctxFor, isOmen, resolve, strikeTargets, xOf, yOf, type Act, type Board, type Kind, type ResolveCtx, type Rules, type RunState } from '@fm/sim';

export interface ActBest {
  act: Act;
  before: number;
  after: number;
}

/** Best score of each distinct act in hand on a board. */
export function bestByAct(s: RunState, rules: Rules, board: Board, ctx: ResolveCtx): Map<Act, number> {
  const m = new Map<Act, number>();
  for (const act of new Set(s.hand)) {
    let best = 0;
    for (const t of strikeTargets(act)) if (canStrikeAt(s, t)) best = Math.max(best, resolve(board, act, t, rules, {}, ctx).score);
    m.set(act, best);
  }
  return m;
}

export function withBuilding(board: Board, kind: Kind, at: number, perHouse: number): Board {
  const cells = board.cells.slice();
  cells[at] = { b: kind, ruin: null, was: null, mine: true };
  const people = board.people.slice();
  people[at] = kind === 'house' ? perHouse : 0;
  return { cells, people };
}

/** Delta for one building on one cell, for every act in hand (≤ 30 ms: one full pass per act and board). */
export function buildDelta(s: RunState, rules: Rules, kind: Kind, at: number, before: Map<Act, number>): ActBest[] {
  const ctx = ctxFor(s, rules);
  const after = bestByAct(s, rules, withBuilding(s.board, kind, at, rules.perHouse), { ...ctx, mayorAt: at });
  return [...before.entries()].map(([act, b]) => ({ act, before: b, after: after.get(act) ?? 0 }));
}

/** The best cell for a building: the largest best-strike score, over a limited set of targets (fast). */
export function bestCell(s: RunState, rules: Rules, kind: Kind): number {
  const ctx = ctxFor(s, rules);
  const base = new Map<Act, number[]>();
  for (const act of new Set(s.hand)) {
    if (isOmen(act)) continue;
    base.set(
      act,
      strikeTargets(act)
        .map((t) => ({ t, v: resolve(s.board, act, t, rules, {}, ctx).score }))
        .sort((a, b) => b.v - a.v)
        .slice(0, 6)
        .map((x) => x.t),
    );
  }
  let best = -1;
  let bv = -1;
  for (let at = 0; at < N; at++) {
    if (!canPlaceKind(s, kind, at)) continue;
    const board = withBuilding(s.board, kind, at, rules.perHouse);
    let v = 0;
    for (const [act, ts] of base) {
      const set = new Set(ts);
      for (let i = 0; i < N; i++) if (Math.abs(xOf(i) - xOf(at)) + Math.abs(yOf(i) - yOf(at)) <= 1) set.add(i);
      for (const t of set) if (canStrikeAt(s, t)) v = Math.max(v, resolve(board, act, t, rules, {}, { ...ctx, mayorAt: at }).score);
    }
    // replacing one of the player's buildings is a loss the score does not show
    if (s.board.cells[at]!.mine) v *= 0.8;
    if (v > bv) {
      bv = v;
      best = at;
    }
  }
  return best;
}
