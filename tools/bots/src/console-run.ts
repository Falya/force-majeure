/** Task 3: one run played in the console. Usage: tsx src/console-run.ts [seed] [bot=greedy|omniscient|random|tourist] */
import { DEFAULT_RULES, applyAction, boardToRows, makeRng, newRun, xOf, yOf } from '@fm/sim';
import { greedyBot, omniscientBot, randomBot, touristBot, type Strategy } from './strategies';

const seed = process.argv[2] ?? 'console-1';
const bots: Record<string, Strategy> = { greedy: greedyBot, omniscient: omniscientBot, random: randomBot, tourist: touristBot };
const bot = bots[process.argv[3] ?? 'greedy']!;
const rules = DEFAULT_RULES;
const rng = makeRng(`bot:${seed}`);
let s = newRun(seed, rules);
console.log(`run ${seed}\n${boardToRows(s.board).join('\n')}`);
const at = (i: number) => `${xOf(i)},${yOf(i)}`;
while (s.phase !== 'won' && s.phase !== 'lost') {
  const a = bot(s, rules, rng);
  if (a.type === 'strike') {
    const act = s.hand[a.card];
    s = applyAction(s, rules, a);
    const c = s.last!;
    console.log(`  r${s.round + 1} ${act} @${at(a.target)}: ${c.chips} × ${Math.round(c.mult * 10) / 10} = ${c.score} (${c.steps} steps)${c.money ? ` +$${c.money}` : ''}${c.combos.length ? ` [${c.combos.map((x) => x.id).join(', ')}]` : ''}`);
    if (s.phase === 'score') console.log(`  round ${s.round + 1}: ${s.roundScore} / ${s.quota} ${s.roundScore >= s.quota ? 'OK' : 'FAIL'}`);
  } else if (a.type === 'free' || a.type === 'buy') {
    const kind = a.type === 'free' ? s.fair!.free[a.offer] : s.fair!.shop[a.slot]!.kind;
    const price = a.type === 'free' ? 0 : s.fair!.shop[a.slot]!.price;
    s = applyAction(s, rules, a);
    console.log(`  r${s.round + 1} ${a.type} ${kind} $${price} @${at(a.target)} → $${s.money}`);
  } else if (a.type === 'next') {
    s = applyAction(s, rules, a);
    const p = s.rounds[s.rounds.length - 1]?.payout;
    if (p) console.log(`  payout: insurance $${p.insurance}, quota $${p.quota}, overkill $${p.overkill}, interest $${p.interest}, boss $${p.boss} → $${s.money}${s.boss ? ` · ordinance next round: ${s.boss}` : ''}`);
  } else {
    const desc = JSON.stringify(a);
    s = applyAction(s, rules, a);
    console.log(`  r${s.round + 1} ${desc} → $${s.money}`);
  }
}
console.log(`${s.phase.toUpperCase()} after round ${s.round + 1}\n${boardToRows(s.board).join('\n')}`);
