/**
 * Determinism and invariants of the cascade (TZ §3.4, §7), task 2.
 * For every seed: build the town, then every act on every cell, twice — the two runs must be identical.
 * Invariants: no step cap hit, residents are never lost (nobody dies), score is a finite safe integer,
 * every event's cause precedes it, events are in time order.
 * Usage: tsx src/check-determinism.ts [seeds=500]
 */
import { ACTS, DEFAULT_RULES, N, makeRng, randomCity, resolve } from '@fm/sim';

const SEEDS = Number(process.argv[2] ?? 500);
let cascades = 0;
let maxSteps = 0;
let maxEvents = 0;
let maxScore = 0;
const fail: string[] = [];

for (let s = 0; s < SEEDS; s++) {
  const seed = `det-${s}`;
  const a = randomCity(makeRng(seed));
  const b = randomCity(makeRng(seed));
  if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(`${seed}: town differs`);
  const people = a.people.reduce((x, y) => x + y, 0);
  for (const act of ACTS)
    for (let target = 0; target < N; target++) {
      const c1 = resolve(a, act, target, DEFAULT_RULES, { frames: true });
      const c2 = resolve(a, act, target, DEFAULT_RULES, { frames: true });
      cascades++;
      const where = `${seed} ${act}@${target}`;
      if (JSON.stringify(c1) !== JSON.stringify(c2)) fail.push(`${where}: not deterministic`);
      if (c1.capped) fail.push(`${where}: hit the step cap`);
      if (c1.board.people.reduce((x, y) => x + y, 0) !== people) fail.push(`${where}: residents lost`);
      if (!Number.isSafeInteger(c1.score) || c1.score < 0) fail.push(`${where}: bad score ${c1.score}`);
      if (c1.frames!.length !== Math.max(1, c1.steps)) fail.push(`${where}: frames ${c1.frames!.length} vs steps ${c1.steps}`);
      let t = 0;
      for (const e of c1.events) {
        if (e.cause >= e.id) fail.push(`${where}: event ${e.id} caused by later ${e.cause}`);
        if (e.t < t) fail.push(`${where}: events out of time order`);
        t = e.t;
      }
      maxSteps = Math.max(maxSteps, c1.steps);
      maxEvents = Math.max(maxEvents, c1.events.length);
      maxScore = Math.max(maxScore, c1.score);
    }
  // the input board is never mutated
  if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(`${seed}: resolve mutated its input`);
}

console.log(`seeds ${SEEDS}, cascades ${cascades}, max steps ${maxSteps}, max events ${maxEvents}, max score ${maxScore}`);
if (fail.length) {
  console.log(`FAIL (${fail.length}):\n${fail.slice(0, 20).join('\n')}`);
  process.exit(1);
}
console.log('OK: deterministic, no caps, nobody lost, scores finite');
