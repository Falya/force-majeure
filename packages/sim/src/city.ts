/** The starting town, built by seed (TZ §3.1: "город уже частично застроен по сиду"). */
import { makeRng, type Rng } from './rng';
import { resolve } from './resolve';
import { DEFAULT_RULES, type Rules } from './rules';
import { N, W, idx, type Board, type Cell, type Kind } from './types';

/** Buildings every starting town has; the rest of the plots are empty or old ruins. */
const BASE: Kind[] = ['church', 'house', 'house', 'house', 'house', 'house', 'house', 'grove', 'grove', 'grove', 'grove', 'gas', 'tower', 'fireworks'];
const EXTRA: Kind[] = ['zoo', 'food', 'bank', 'tv', 'windmill'];

export function emptyBoard(): Board {
  return { cells: Array.from({ length: N }, (): Cell => ({ b: null, ruin: null, was: null })), people: new Array<number>(N).fill(0) };
}

/** Residents go home: every house gets `perHouse`, every other cell is empty of people. */
export function homes(board: Board, rules: Rules = DEFAULT_RULES): Board {
  return { cells: board.cells, people: board.cells.map((c) => (c.b === 'house' ? rules.perHouse : 0)) };
}

/**
 * A playable starting town: the first town by seed whose best single strike (⚡, 🔥 or ☄ anywhere) reaches `minBest`.
 * Deterministic: candidates are tried in order from the same seed.
 */
export function newCity(seed: string, rules: Rules = DEFAULT_RULES, minBest = 150): Board {
  let best: Board | null = null;
  let bestScore = -1;
  for (let n = 0; n < 40; n++) {
    const b = randomCity(makeRng(`${seed}#${n}`), rules);
    let top = 0;
    for (const act of ['bolt', 'spark', 'meteor'] as const) for (let i = 0; i < N; i++) top = Math.max(top, resolve(b, act, i, rules).score);
    if (top >= minBest) return b;
    if (top > bestScore) {
      bestScore = top;
      best = b;
    }
  }
  return best!;
}

export function randomCity(rng: Rng, rules: Rules = DEFAULT_RULES): Board {
  const b = emptyBoard();
  const kinds = [...BASE, ...rng.shuffle(EXTRA).slice(0, 2)];
  // the church sits in the middle 3×3 so crowds can reach it; everything else anywhere
  const middle = [16, 17, 18, 23, 24, 25, 30, 31, 32];
  const church = rng.pick(middle);
  b.cells[church]!.b = 'church';
  const free = rng.shuffle(Array.from({ length: N }, (_, i) => i).filter((i) => i !== church));
  let k = 0;
  for (const kind of kinds.slice(1)) b.cells[free[k++]!]!.b = kind;
  // two old ruins from earlier disasters
  b.cells[free[k++]!]!.ruin = 'crater';
  b.cells[free[k++]!]!.ruin = 'rubble';
  return homes(b, rules);
}

/** Hand-made board for a text/console view. */
export function boardFromRows(rows: string[], rules: Rules = DEFAULT_RULES): Board {
  const map: Record<string, Kind> = { G: 'grove', S: 'gas', F: 'fireworks', T: 'tower', C: 'church', V: 'tv', Z: 'zoo', E: 'food', B: 'bank', M: 'windmill', h: 'house' };
  const ruins: Record<string, Cell['ruin']> = { o: 'crater', a: 'ash', r: 'rubble', w: 'pond' };
  const b = emptyBoard();
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = b.cells[idx(x, y)]!;
      if (map[ch]) c.b = map[ch]!;
      else if (ruins[ch]) c.ruin = ruins[ch]!;
    }),
  );
  return homes(b, rules);
}

export function boardToRows(board: Board): string[] {
  const rev: Record<string, string> = { grove: 'G', gas: 'S', fireworks: 'F', tower: 'T', church: 'C', tv: 'V', zoo: 'Z', food: 'E', bank: 'B', windmill: 'M', house: 'h' };
  const rr: Record<string, string> = { crater: 'o', ash: 'a', rubble: 'r', pond: 'w' };
  const rows: string[] = [];
  for (let y = 0; y < N / W; y++) {
    let s = '';
    for (let x = 0; x < W; x++) {
      const c = board.cells[idx(x, y)]!;
      s += c.b ? rev[c.b] : c.ruin ? rr[c.ruin] : '.';
    }
    rows.push(s);
  }
  return rows;
}
