/**
 * Bots and metrics (TZ §7) → docs/bots/latest.md (+ tools/bots/out/top-cascades.json).
 * Usage: tsx src/run.ts [runs=10000] [plannerRuns=200]
 *  - random / greedy / tourist: `runs` runs each;
 *  - omniscient and five "planner" bots (one per building family): `plannerRuns` each (they read full cascades — slow).
 * Metrics: win rate, rounds survived, cascade length, quiet cascades (≤ 2 scoring steps), preview accuracy,
 * winning archetypes (clusters by the set of buildings placed), top-10 longest/strangest cascades.
 * Invariants on every run: replay determinism, no cascade hits the step cap, score is a safe integer.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_RULES, applyAction, makeRng, newRun, xOf, yOf, type Act, type Kind, type Rules, type RunState } from '@fm/sim';
import { FAMILIES, FAMILY_OF, greedyBot, greedyFullBot, omniscientBot, plannerBot, randomBot, strikeOptions, touristBot, type Strategy } from './strategies';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolvePath(here, '../../..');
const RUNS = Number(process.argv[2] ?? 10000);
const PLANNER_RUNS = Number(process.argv[3] ?? 200);
const rules: Rules = DEFAULT_RULES;

interface CascadeNote {
  seed: string;
  bot: string;
  round: number;
  act: Act;
  target: number;
  steps: number;
  events: number;
  score: number;
  chain: string;
  kinds: number;
}

interface Stats {
  runs: number;
  wins: number;
  roundsSurvived: number;
  strikes: number;
  quiet: number;
  stepsSum: number;
  scoreByRound: number[][];
  previewHits: number;
  previewDecisions: number;
  archetypes: Map<string, number>;
  capped: number;
  nondet: number;
  badScore: number;
  lostAt: number[];
}

const EMOJI: Record<Kind, string> = { grove: '🌲', gas: '⛽', fireworks: '🎆', tower: '🚰', church: '🔔', tv: '📺', zoo: '🦓', food: '🍔', bank: '🏦', windmill: '🌀', house: '🏠' };
const ACT_EMOJI: Record<Act, string> = { bolt: '⚡', flood: '🌊', meteor: '☄', tornado: '🌪', spark: '🔥', quake: '🫨' };
const top: CascadeNote[] = [];

/** Archetype of a run = the families that make up ≥ 30 % of its placements (sorted), e.g. "fire+crowd". */
function archetype(s: RunState): string {
  const count: Record<string, number> = {};
  for (const p of s.placed) count[FAMILY_OF[p.kind]] = (count[FAMILY_OF[p.kind]] ?? 0) + 1;
  const total = s.placed.length || 1;
  const fams = Object.entries(count)
    .filter(([, n]) => n / total >= 0.3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([f]) => f);
  return fams.length ? fams.sort().join('+') : 'mixed';
}

function play(seed: string, bot: Strategy, name: string, st: Stats, measurePreview: boolean): RunState {
  const rng = makeRng(`bot:${name}:${seed}`);
  let s = newRun(seed, rules);
  const actions = [];
  let guard = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < 200) {
    if (measurePreview && s.phase === 'strike') {
      const opts = strikeOptions(s, rules);
      let bestFull = 0;
      let bestPrev = -1;
      let prevFull = 0;
      for (const o of opts) {
        bestFull = Math.max(bestFull, o.full);
        if (o.preview > bestPrev) {
          bestPrev = o.preview;
          prevFull = o.full;
        }
      }
      st.previewDecisions++;
      if (prevFull >= bestFull) st.previewHits++;
    }
    const a = bot(s, rules, rng);
    actions.push(a);
    const act = a.type === 'strike' ? s.hand[a.card]! : null;
    s = applyAction(s, rules, a);
    if (a.type === 'strike' && s.last) {
      const c = s.last;
      st.strikes++;
      st.stepsSum += c.steps;
      if (c.scoringSteps <= 2) st.quiet++;
      if (c.capped) st.capped++;
      if (!Number.isSafeInteger(c.score)) st.badScore++;
      (st.scoreByRound[s.round] ??= []).push(c.score);
      const reacts = c.events.filter((e) => e.type === 'react' && e.b);
      const kinds = new Set(reacts.map((e) => e.b)).size;
      const note: CascadeNote = {
        seed,
        bot: name,
        round: s.round + 1,
        act: act!,
        target: a.target,
        steps: c.steps,
        events: c.events.length,
        score: c.score,
        kinds,
        chain: `${ACT_EMOJI[act!]}(${xOf(a.target)},${yOf(a.target)}) → ${reacts.map((e) => EMOJI[e.b!]).join('')} = ${c.chips}×${c.mult}`,
      };
      if (top.length < 10 || note.steps * 10 + kinds > top[top.length - 1]!.steps * 10 + top[top.length - 1]!.kinds) {
        top.push(note);
        top.sort((x, y) => y.steps * 10 + y.kinds - (x.steps * 10 + x.kinds) || y.score - x.score);
        top.length = Math.min(top.length, 10);
      }
    }
  }
  // replay determinism: the same actions on the same seed give the same run
  let r = newRun(seed, rules);
  for (const a of actions) r = applyAction(r, rules, a);
  if (JSON.stringify({ ...r, last: null }) !== JSON.stringify({ ...s, last: null })) st.nondet++;
  st.runs++;
  if (s.phase === 'won') {
    st.wins++;
    const at = archetype(s);
    st.archetypes.set(at, (st.archetypes.get(at) ?? 0) + 1);
  }
  if (s.phase === 'lost') st.lostAt[s.round] = (st.lostAt[s.round] ?? 0) + 1;
  st.roundsSurvived += s.rounds.filter((x) => x.score >= x.quota).length;
  return s;
}

function newStats(): Stats {
  return { runs: 0, wins: 0, roundsSurvived: 0, strikes: 0, quiet: 0, stepsSum: 0, scoreByRound: [], previewHits: 0, previewDecisions: 0, archetypes: new Map(), capped: 0, nondet: 0, badScore: 0, lostAt: [] };
}

const bots: { name: string; bot: Strategy; runs: number; preview: boolean }[] = [
  { name: 'random', bot: randomBot, runs: RUNS, preview: false },
  { name: 'tourist', bot: touristBot, runs: RUNS, preview: false },
  { name: 'greedy', bot: greedyBot, runs: RUNS, preview: true },
  { name: 'greedy-full', bot: greedyFullBot, runs: RUNS, preview: false },
  { name: 'omniscient', bot: omniscientBot, runs: PLANNER_RUNS, preview: false },
  ...Object.keys(FAMILIES).map((f) => ({ name: `planner:${f}`, bot: plannerBot(f), runs: PLANNER_RUNS, preview: false })),
];

const results: { name: string; st: Stats; ms: number }[] = [];
const allWins = new Map<string, number>();
for (const b of bots) {
  const st = newStats();
  const t0 = performance.now();
  for (let i = 0; i < b.runs; i++) play(`s${i}`, b.bot, b.name, st, b.preview);
  const ms = performance.now() - t0;
  results.push({ name: b.name, st, ms });
  for (const [k, v] of st.archetypes) allWins.set(k, (allWins.get(k) ?? 0) + v);
  console.log(`${b.name}: ${st.runs} runs, win ${((100 * st.wins) / st.runs).toFixed(1)}%, ${(ms / 1000).toFixed(0)} s`);
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');
const med = (xs: number[]) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const totalWins = [...allWins.values()].reduce((a, b) => a + b, 0);
const archRows = [...allWins.entries()].sort((a, b) => b[1] - a[1]);
const winningArchetypes = archRows.filter(([, n]) => n / totalWins >= 0.05);
// skilled play: omniscient + planners (they read full cascades, like a player who has learned the rules)
const skilled = new Map<string, number>();
for (const r of results) if (r.name === 'omniscient' || r.name.startsWith('planner')) for (const [k, v] of r.st.archetypes) skilled.set(k, (skilled.get(k) ?? 0) + v);
const skilledTotal = [...skilled.values()].reduce((a, b) => a + b, 0);
const skilledRows = [...skilled.entries()].sort((a, b) => b[1] - a[1]);
const skilledWinning = skilledRows.filter(([k, n]) => k !== 'mixed' && n / skilledTotal >= 0.05);
const archOf = (name: string) =>
  [...results.find((r) => r.name === name)!.st.archetypes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, n]) => `${k} ${n}`)
    .join(', ');
const inv = results.reduce((a, r) => ({ capped: a.capped + r.st.capped, nondet: a.nondet + r.st.nondet, bad: a.bad + r.st.badScore }), { capped: 0, nondet: 0, bad: 0 });

const L: string[] = [
  '# Боты: метрики (ТЗ §7)',
  '',
  `*${new Date().toISOString().slice(0, 10)}. Команда: \`pnpm --filter @fm/bots bots ${RUNS} ${PLANNER_RUNS}\`. Случайный, турист и жадный — по ${RUNS} забегов; всеведущий и 5 «плановиков» (каждый держится одного семейства зданий) — по ${PLANNER_RUNS}. Квоты раундов: ${rules.quotas.join(' / ')}.*`,
  '',
  '| Бот | Забегов | Побед | Раундов пройдено (ср.) | Средняя длина каскада, шагов | Тихие каскады (≤ 2 шагов со счётом) | Где проигрывает (раунд: доля забегов) |',
  '|---|---|---|---|---|---|---|',
  ...results.map(
    ({ name, st }) =>
      `| ${name} | ${st.runs} | ${pct(st.wins, st.runs)} | ${(st.roundsSurvived / st.runs).toFixed(1)} | ${(st.stepsSum / st.strikes).toFixed(1)} | ${pct(st.quiet, st.strikes)} | ${st.lostAt
        .map((n, r) => (n ? `р${r + 1}: ${pct(n, st.runs)}` : ''))
        .filter(Boolean)
        .join(', ')} |`,
  ),
  '',
  `**Превью.** Жадный бот выбирает удар по превью (первые 2 шага). В ${pct(results.find((r) => r.name === 'greedy')!.st.previewHits, results.find((r) => r.name === 'greedy')!.st.previewDecisions)} решений лучший по превью удар оказался и лучшим по полному каскаду.`,
  '',
  `**Выигрышные архетипы.** Архетип забега — семейства зданий, из которых ≥ 30 % его построек. Умелая игра (всеведущий + 5 плановиков, ${skilledTotal} побед): архетипов с долей ≥ 5 % побед — **${skilledWinning.length}** (цель ≥ 4): ${skilledWinning.map(([k, n]) => `${k} ${pct(n, skilledTotal)}`).join(', ')}. По всем ботам (${totalWins} побед, в основном жадные): с долей ≥ 5 % — ${winningArchetypes.length}, с долей ≥ 1 % — ${archRows.filter(([, n]) => n / totalWins >= 0.01).length}.`,
  '',
  '| Бот | Самые частые выигрышные архетипы (побед) |',
  '|---|---|',
  ...results.filter((r) => r.st.wins > 0).map((r) => `| ${r.name} | ${archOf(r.name)} |`),
  '',
  '| Архетип (все боты) | Побед | Доля |',
  '|---|---|---|',
  ...archRows.slice(0, 10).map(([k, n]) => `| ${k} | ${n} | ${pct(n, totalWins)} |`),
  '',
  `Семейства: ${Object.entries(FAMILIES).map(([f, ks]) => `${f} = ${ks.map((k) => EMOJI[k]).join('')}`).join('; ')}.`,
  '',
  ...['greedy', 'greedy-full', 'omniscient'].map((n) => `**Очки за удар по раундам, медиана (${n}):** ` + results.find((r) => r.name === n)!.st.scoreByRound.map((xs, i) => `р${i + 1} ${med(xs)}`).join(', ') + '  '),
  '',
  '**Топ-10 самых длинных и странных каскадов** (материал для GIF; сид, раунд, акт → кто сработал → фишки×множитель):',
  '',
  ...top.map((n, i) => `${i + 1}. \`${n.seed}\` (${n.bot}), раунд ${n.round}: ${n.chain} — ${n.steps} шагов, ${n.events} событий, ${n.kinds} видов зданий`),
  '',
  `**Инварианты:** повтор забега по тем же действиям совпал во всех ${results.reduce((a, r) => a + r.st.runs, 0)} забегах — расхождений ${inv.nondet}; каскадов, упёршихся в лимит шагов, — ${inv.capped}; некорректных счётов — ${inv.bad}.`,
  '',
];
mkdirSync(join(root, 'docs/bots'), { recursive: true });
writeFileSync(join(root, 'docs/bots/latest.md'), L.join('\n'));
mkdirSync(join(here, '../out'), { recursive: true });
writeFileSync(join(here, '../out/top-cascades.json'), JSON.stringify(top, null, 2));
console.log(L.join('\n'));
