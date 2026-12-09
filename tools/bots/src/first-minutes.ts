/**
 * Task 12 / iteration 2 §5 "first 2 minutes": the tutorial run on its fixed town.
 * Round 1: one ⚡ on the 🎆 depot. Fair 1: the gifted 🏢 office ($0) + the free build. Round 2: greedy.
 * Fair 2 must offer a special building that suits the town; check: the best strike of round 3 with it ≥ ×5 of the quota.
 * Usage: tsx src/first-minutes.ts
 */
import { DEFAULT_RULES, applyAction, isSpecial, makeRng, newRun } from '@fm/sim';
import { buyer, strikeFull, strikePlanned } from './strategies';

const rules = DEFAULT_RULES;
const rng = makeRng('first');
let s = newRun('tutorial', rules, { tutorial: true });
const fw = s.board.cells.findIndex((c) => c.b === 'fireworks');
s = applyAction(s, rules, { type: 'strike', card: 0, target: fw });
console.log(`r1: ⚡ on 🎆 = ${s.last!.score} (${s.last!.chips} × ${s.last!.mult}), quota ${s.quota}`);
s = applyAction(s, rules, { type: 'next' });
console.log(`fair 1: $${s.money}; shop: ${s.fair!.shop.map((x) => `${x.kind} $${x.price}`).join(', ')}`);
const buy = buyer();
let guard = 0;
while (s.phase === 'fair' && guard++ < 20) s = applyAction(s, rules, buy(s, rules, rng));
while (s.phase === 'strike') s = applyAction(s, rules, strikeFull(s, rules));
console.log(`r2: ${s.roundScore} / ${s.quota}, $${s.money} (insurance this round $${s.roundInsurance})`);
s = applyAction(s, rules, { type: 'next' });
const special = s.fair!.shop.find((x) => isSpecial(x.kind));
console.log(`fair 2: $${s.money}; shop: ${s.fair!.shop.map((x) => `${x.kind} $${x.price}`).join(', ')}`);
if (!special) {
  console.log('FAIL: no special building at the second fair');
  process.exit(1);
}
guard = 0;
while (s.phase === 'fair' && guard++ < 20) s = applyAction(s, rules, buy(s, rules, rng));
const bought = s.placed.filter((p) => p.round === s.round).map((p) => p.kind);
// the round as played (the ordinance of round 3 may make the first strike weak and the second strong)
const scores: number[] = [];
while (s.phase === 'strike') {
  const a = strikePlanned(s, rules);
  s = applyAction(s, rules, a);
  if (a.type === 'strike') scores.push(s.last!.score);
}
const best = Math.max(...scores);
console.log(`boss ${s.boss}, hand ${s.hand.join(",")}`);
console.log(`r3: strikes ${scores.join(' / ')}, round ${s.roundScore}; bought ${bought.join(', ')}; best strike ${best} vs quota ${s.quota} → ×${(best / s.quota).toFixed(1)} (target ≥ ×5)`);
if (best < 5 * s.quota) process.exit(1);
