/**
 * Balance probe: raw round scores of bots with a rules patch (quotas set to 1 = nobody loses, to read the score curve).
 * Usage: tsx src/tune.ts '<json patch>' [greedyRuns=60] [touristRuns=300] [omniRuns=20]
 */
import { DEFAULT_RULES } from '@fm/sim';
import { runMany } from './pool';

const patch = JSON.parse(process.argv[2] ?? '{}');
const G = Number(process.argv[3] ?? 60);
const T = Number(process.argv[4] ?? 300);
const O = Number(process.argv[5] ?? 20);
const real = !!patch.real;
delete patch.real;
const p = real ? patch : { ...patch, quotas: new Array(9).fill(1) };
const q = (xs: number[], f: number) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * f))]!) : 0;
};
for (const [bot, n] of [['tourist', T], ['greedy', G], ['omniscient', O]] as const) {
  const runs = await runMany(bot, n, false, p);
  const wins = runs.filter((r) => r.won).length;
  const money = runs.map((r) => r.earnedBy6);
  const income: Record<string, number> = {};
  for (const r of runs) for (const [k, v] of Object.entries(r.income)) income[k] = (income[k] ?? 0) + v;
  console.log(`${bot}: win ${((100 * wins) / n).toFixed(0)}%  earned by r6 med $${q(money, 0.5)}  income ${JSON.stringify(income)}`);
  for (const f of [0.15, 0.5, 0.85]) console.log(`  p${f * 100}: ` + Array.from({ length: 9 }, (_, i) => q(runs.filter((r) => r.rounds[i]).map((r) => r.rounds[i]!.score), f)).join(' / '));
  if (real) console.log('  quota: ' + (p.quotas ?? DEFAULT_RULES.quotas).join(' / ') + '  lostAt: ' + JSON.stringify(runs.reduce((a, r) => (r.lostAt >= 0 && (a[r.lostAt] = (a[r.lostAt] ?? 0) + 1), a), [] as number[])));
}
