/**
 * Task 7 check: the build delta preview (apps/game/src/preview.ts — the same calls) fits in 30 ms.
 * For fairs of greedy runs: one "with this" computation = the best strike of every act in hand on the board with the building.
 * Usage: tsx src/delta-timing.ts [runs=20]
 */
import { DEFAULT_RULES, N, applyAction, canStrikeAt, ctxFor, makeRng, newRun, resolve, strikeTargets, type Act, type Board, type RunState } from '@fm/sim';
import { greedyBot } from './strategies';

const RUNS = Number(process.argv[2] ?? 20);
const rules = DEFAULT_RULES;
function bestByAct(s: RunState, board: Board): Map<Act, number> {
  const ctx = ctxFor(s, rules);
  const m = new Map<Act, number>();
  for (const act of new Set(s.hand)) {
    let best = 0;
    for (const t of strikeTargets(act)) if (canStrikeAt(s, t)) best = Math.max(best, resolve(board, act, t, rules, {}, ctx).score);
    m.set(act, best);
  }
  return m;
}
const times: number[] = [];
for (let i = 0; i < RUNS; i++) {
  let s = newRun(`dt-${i}`, rules);
  const rng = makeRng(`dt:${i}`);
  while (s.phase !== 'won' && s.phase !== 'lost') {
    if (s.phase === 'fair') {
      for (let k = 0; k < 5; k++) {
        const at = (k * 11) % N;
        const cells = s.board.cells.slice();
        cells[at] = { b: 'bank', ruin: null, was: null, mine: true };
        const t0 = performance.now();
        bestByAct(s, { cells, people: s.board.people });
        times.push(performance.now() - t0);
      }
    }
    s = applyAction(s, rules, greedyBot(s, rules, rng));
  }
}
times.sort((a, b) => a - b);
const q = (p: number) => times[Math.floor(p * (times.length - 1))]!.toFixed(1);
console.log(`delta preview: ${times.length} samples, median ${q(0.5)} ms, p95 ${q(0.95)} ms, max ${q(1)} ms (budget 30 ms)`);
