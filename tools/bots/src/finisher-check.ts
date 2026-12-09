/**
 * Task 11 check: the finisher after a cascade is chosen by the event, never by chance.
 * 200 cascades from greedy runs: finisherFor() is a pure function of the cascade (same input → same output, twice,
 * also after a JSON round-trip), and each choice matches its rule. Prints the distribution.
 * Usage: tsx src/finisher-check.ts [cascades=200]
 */
import { finisherFor, stampFor } from '@fm/content';
import { DEFAULT_RULES, applyAction, makeRng, newRun, type Cascade } from '@fm/sim';
import { greedyBot } from './strategies';

const WANT = Number(process.argv[2] ?? 200);
const rules = DEFAULT_RULES;
const cascades: Cascade[] = [];
for (let i = 0; cascades.length < WANT && i < 500; i++) {
  let s = newRun(`fin-${i}`, rules);
  const rng = makeRng(`fin:${i}`);
  while (s.phase !== 'won' && s.phase !== 'lost' && cascades.length < WANT) {
    const a = greedyBot(s, rules, rng);
    s = applyAction(s, rules, a);
    if (a.type === 'strike' && s.last) cascades.push(s.last);
  }
}
const expect = (c: Cascade) =>
  c.scoringSteps <= 2 ? 'clap' : c.events.some((e) => e.hit === 'hose') ? 'hose' : c.cows.length ? 'cow' : c.events.some((e) => e.mayor) ? 'mayor' : 'firetruck';
const dist: Record<string, number> = {};
let bad = 0;
for (const c of cascades) {
  const f1 = finisherFor(c);
  const f2 = finisherFor(JSON.parse(JSON.stringify(c)) as Cascade);
  if (f1 !== f2 || f1 !== expect(c) || stampFor(c) !== stampFor(JSON.parse(JSON.stringify(c)) as Cascade)) bad++;
  dist[f1] = (dist[f1] ?? 0) + 1;
}
console.log(`cascades ${cascades.length}; finishers: ${Object.entries(dist).map(([k, v]) => `${k} ${v}`).join(', ')}; mismatches ${bad}`);
if (bad) process.exit(1);
console.log('OK: the finisher depends only on the cascade events');
