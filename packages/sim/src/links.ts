/**
 * Placement preview (TZ §1, §4): who a building would hit on the first step of a cascade, who would hit it,
 * and where residents would run. Pure geometry over the current board — the cascade itself is exact (resolve).
 */
import { refuge } from './resolve';
import { N, W, idx, inside, xOf, yOf, type Board, type Kind } from './types';
import { DEFAULT_RULES, type Rules } from './rules';

const ORTHO = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Cells a building at `at` reaches when it fires (first step only). */
export function reach(board: Board, kind: Kind, at: number, rules: Rules = DEFAULT_RULES): number[] {
  const x = xOf(at);
  const y = yOf(at);
  const out: number[] = [];
  const add = (cx: number, cy: number) => {
    if (inside(cx, cy)) out.push(idx(cx, cy));
  };
  switch (kind) {
    case 'grove':
    case 'zoo':
    case 'windmill':
      for (const [dx, dy] of ORTHO) add(x + dx, y + dy);
      break;
    case 'gas':
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) add(x + dx, y + dy);
      break;
    case 'fireworks':
      for (const [dx, dy] of ORTHO) for (let k = 1; k <= rules.fireworksRange; k++) add(x + dx * k, y + dy * k);
      break;
    case 'tower':
      for (let cx = 0; cx < W; cx++) if (cx !== x) add(cx, y);
      break;
    case 'house':
    case 'church':
    case 'food': {
      const r = refuge(board, at);
      if (r >= 0) out.push(r);
      break;
    }
    case 'bank':
    case 'tv':
      break;
  }
  return out;
}

export interface Links {
  /** buildings this one would hit */
  out: number[];
  /** buildings that would hit this cell */
  in: number[];
  /** houses whose residents would run here (church / free food) */
  crowd: number[];
}

/** Links of `kind` placed at `at` (the board as if it were already standing there). */
export function links(board0: Board, kind: Kind, at: number, rules: Rules = DEFAULT_RULES): Links {
  const cells = board0.cells.slice();
  cells[at] = { b: kind, ruin: null, was: null };
  const board: Board = { cells, people: board0.people };
  const out = reach(board, kind, at, rules).filter((i) => cells[i]!.b !== null && i !== at);
  const inn: number[] = [];
  const crowd: number[] = [];
  for (let i = 0; i < N; i++) {
    const b = cells[i]!.b;
    if (!b || i === at) continue;
    const r = reach(board, b, i, rules);
    if (!r.includes(at)) continue;
    if (b === 'house' && (kind === 'church' || kind === 'food')) crowd.push(i);
    else if (b !== 'house' && b !== 'church' && b !== 'food') inn.push(i);
  }
  return { out, in: inn, crowd };
}
