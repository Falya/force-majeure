/**
 * Bots and metrics (iteration 2 §7.1) → docs/bots/latest.md (+ tools/bots/out/top-cascades.json).
 * Usage: tsx src/run.ts [simpleRuns=10000] [skilledRuns=200] [greedyRuns=1000]
 *  - random, tourist: `simpleRuns` each;
 *  - greedy (full preview + buyer): `greedyRuns`;
 *  - omniscient, 5 family planners, 10 special-building planners: `skilledRuns` each.
 * Runs in worker threads. Invariants on every run: replay determinism, no step cap, finite scores.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMBOS, DEFAULT_RULES } from '@fm/sim';
import { FAMILIES } from './strategies';
import { SPECIAL_KINDS, type RunSum } from './play';
import { runMany } from './pool';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolvePath(here, '../../..');
const SIMPLE = Number(process.argv[2] ?? 10000);
const SKILLED = Number(process.argv[3] ?? 200);
const GREEDY = Number(process.argv[4] ?? 1000);
const rules = DEFAULT_RULES;

const bots: { name: string; runs: number; measure: boolean }[] = [
  { name: 'random', runs: SIMPLE, measure: false },
  { name: 'tourist', runs: SIMPLE, measure: false },
  { name: 'greedy', runs: GREEDY, measure: true },
  { name: 'omniscient', runs: SKILLED, measure: false },
  ...Object.keys(FAMILIES).map((f) => ({ name: `planner:${f}`, runs: SKILLED, measure: false })),
  ...SPECIAL_KINDS.map((k) => ({ name: `planner:${k}`, runs: Math.max(20, Math.round(SKILLED / 2)), measure: false })),
];

const results: { name: string; runs: RunSum[]; ms: number }[] = [];
for (const b of bots) {
  const t0 = performance.now();
  const runs = await runMany(b.name, b.runs, b.measure);
  const ms = performance.now() - t0;
  results.push({ name: b.name, runs, ms });
  console.log(`${b.name}: ${runs.length} runs, win ${((100 * runs.filter((r) => r.won).length) / runs.length).toFixed(1)}%, ${(ms / 1000).toFixed(0)} s`);
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');
const med = (xs: number[]) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const R = (name: string) => results.find((r) => r.name === name)!.runs;
const all = results.flatMap((r) => r.runs);
const wins = (rs: RunSum[]) => rs.filter((r) => r.won).length;

// ---- per bot table
const botRows = results.map(({ name, runs, ms }) => {
  const strikes = runs.flatMap((r) => r.strikes);
  const quiet = strikes.filter((s) => s.scoringSteps <= 2).length;
  const lost: number[] = [];
  for (const r of runs) if (r.lostAt >= 0) lost[r.lostAt] = (lost[r.lostAt] ?? 0) + 1;
  const rounds = runs.reduce((a, r) => a + r.rounds.filter((x) => x.score >= x.quota).length, 0);
  return `| ${name} | ${runs.length} | **${pct(wins(runs), runs.length)}** | ${(rounds / runs.length).toFixed(1)} | ${(strikes.reduce((a, s) => a + s.steps, 0) / Math.max(1, strikes.length)).toFixed(1)} | ${pct(quiet, strikes.length)} | ${lost
    .map((n, r) => (n ? `р${r + 1}: ${pct(n, runs.length)}` : ''))
    .filter(Boolean)
    .join(', ')} | ${(ms / runs.length / 1000).toFixed(2)} |`;
});

// ---- surplus (score / quota)
const surplus = (rs: RunSum[], round: number) => med(rs.filter((r) => r.rounds[round]).map((r) => r.rounds[round]!.score / r.rounds[round]!.quota));
const omni = R('omniscient');
const greedy = R('greedy');
const surplusRow = (name: string) => `| ${name} | ${Array.from({ length: 9 }, (_, i) => `×${surplus(R(name), i).toFixed(1)}`).join(' | ')} |`;

// ---- dead hands (greedy)
const handRounds = greedy.reduce((a, r) => a + r.handRounds, 0);
const dead = greedy.reduce((a, r) => a + r.deadHands, 0);

// ---- bosses: share of greedy runs that reached a boss round and died there
const bossRows: string[] = [];
for (const b of ['fire', 'crowd', 'money', 'herd', 'sky', 'press'] as const) {
  for (const bot of ['greedy', 'omniscient']) {
    const rs = R(bot);
    let met = 0;
    let killed = 0;
    for (const r of rs)
      r.rounds.forEach((x, i) => {
        if (x.boss !== b) return;
        met++;
        if (r.lostAt === i) killed++;
      });
    bossRows.push(`| ${b} | ${bot} | ${met} | ${pct(killed, met)} |`);
  }
}

// ---- money (greedy = the buyer)
const fairs = greedy.flatMap((r) => r.fairBuys);
const inc = greedy.reduce(
  (a, r) => ({ insurance: a.insurance + r.income.insurance, quota: a.quota + r.income.quota, overkill: a.overkill + r.income.overkill, interest: a.interest + r.income.interest, boss: a.boss + r.income.boss }),
  { insurance: 0, quota: 0, overkill: 0, interest: 0, boss: 0 },
);
const incTotal = inc.insurance + inc.quota + inc.overkill + inc.interest + inc.boss;
const reached6 = greedy.filter((r) => r.rounds.length >= 6);

// ---- combos (greedy)
const gStrikes = greedy.flatMap((r) => r.strikes);
const roundsWithCombo = new Map<string, boolean>();
for (const r of greedy) for (const s of r.strikes) roundsWithCombo.set(`${r.seed}:${s.round}`, (roundsWithCombo.get(`${r.seed}:${s.round}`) ?? false) || s.combos.length > 0);
const comboCount: Record<string, number> = {};
for (const s of gStrikes) for (const c of s.combos) comboCount[c] = (comboCount[c] ?? 0) + 1;
const comboTotal = Object.values(comboCount).reduce((a, b) => a + b, 0);
const mineTop = gStrikes.filter((s) => s.mineTop).length;

// ---- archetypes (skilled play: omniscient + planners)
const skilled = results.filter((r) => r.name === 'omniscient' || r.name.startsWith('planner')).flatMap((r) => r.runs);
const arch = new Map<string, number>();
for (const r of skilled) if (r.won) arch.set(r.archetype, (arch.get(r.archetype) ?? 0) + 1);
const archTotal = [...arch.values()].reduce((a, b) => a + b, 0);
const archRows = [...arch.entries()].sort((a, b) => b[1] - a[1]);
const winningArch = archRows.filter(([k, n]) => k !== 'mixed' && n / archTotal >= 0.05);

// ---- specials in wins (all bots)
const allWins = all.filter((r) => r.won);
const spRows = SPECIAL_KINDS.map((k) => `${k} ${pct(allWins.filter((r) => r.specialsAtEnd.includes(k)).length, allWins.length)}`);

// ---- invariants
const inv = { nondet: all.filter((r) => r.nondet).length, capped: all.reduce((a, r) => a + r.capped, 0), bad: all.reduce((a, r) => a + r.badScore, 0) };

// ---- top cascades
const top = all
  .flatMap((r) => r.strikes.filter((s) => s.chain).map((s) => ({ ...s, seed: r.seed, bot: r.bot })))
  .sort((a, b) => b.steps * 10 + b.kinds - (a.steps * 10 + a.kinds) || b.score - a.score)
  .slice(0, 10);

const L: string[] = [
  '# Боты: метрики (итерация 2, §7.1)',
  '',
  `*${new Date().toISOString().slice(0, 10)}. Команда: \`pnpm --filter @fm/bots bots ${SIMPLE} ${SKILLED} ${GREEDY}\`. Случайный и турист — по ${SIMPLE} забегов; жадный (полное превью + покупатель) — ${GREEDY}; всеведущий и плановики по семействам — по ${SKILLED}; плановики по особым зданиям — по ${Math.max(20, Math.round(SKILLED / 2))}. Квоты: ${rules.quotas.join(' / ')}.*`,
  '',
  '| Бот | Забегов | Побед | Раундов пройдено (ср.) | Каскад, шагов (ср.) | Тихие каскады (≤ 2 шагов со счётом) | Где проигрывает | с/забег |',
  '|---|---|---|---|---|---|---|---|',
  ...botRows,
  '',
  '## Запас (счёт раунда / квота, медиана)',
  '',
  '| Бот | р1 | р2 | р3 | р4 | р5 | р6 | р7 | р8 | р9 |',
  '|---|---|---|---|---|---|---|---|---|---|',
  surplusRow('greedy'),
  surplusRow('omniscient'),
  '',
  `Цели: всеведущий в р9 ≤ ×10 — **×${surplus(omni, 8).toFixed(1)}**; жадный в р1–2 ≤ ×3 — **×${surplus(greedy, 0).toFixed(1)} / ×${surplus(greedy, 1).toFixed(1)}**.`,
  '',
  `**Невыигрываемые руки** (жадный: оценка руки на старте раунда — лучшие 2 удара + предвестник — ниже квоты, и сброс не спас): **${pct(dead, handRounds)}** из ${handRounds} раундов (цель < 3 %).`,
  '',
  '## Боссы (доля встреч, где забег закончился на этом боссе; цель ≤ 25 % у жадного)',
  '',
  '| Постановление | Бот | Встреч | Убил |',
  '|---|---|---|---|',
  ...bossRows,
  '',
  '## Деньги (жадный-покупатель)',
  '',
  `- Покупка (здание, указ, участок или рерол) в **${pct(fairs.filter(Boolean).length, fairs.length)}** Ярмарок (цель ≥ 70 %).`,
  `- Доход: страховка ${pct(inc.insurance, incTotal)}, квота ${pct(inc.quota, incTotal)}, **перевыполнение ${pct(inc.overkill, incTotal)}** (цель ≥ 20 %), проценты ${pct(inc.interest, incTotal)}, боссы ${pct(inc.boss, incTotal)}.`,
  `- Колода изменена указом в **${pct(greedy.filter((r) => r.deckChanged).length, greedy.length)}** забегов (цель ≥ 40 %).`,
  `- К раунду 6 (дошедшие, ${reached6.length}): заработано медиана **$${med(reached6.map((r) => r.earnedBy6))}**, потрачено **$${med(reached6.map((r) => r.spentBy6))}** (ориентир $35–60).`,
  '',
  '## Именованные комбо (жадный)',
  '',
  `- Раундов, где было ≥ 1 комбо: **${pct([...roundsWithCombo.values()].filter(Boolean).length, roundsWithCombo.size)}** (цель ≥ 60 %).`,
  `- Доли срабатываний (цель: ни одно > 25 %): ${COMBOS.map((c) => `${c} ${pct(comboCount[c] ?? 0, comboTotal)}`).join(', ')}.`,
  `- Удары, где в тройке главных вкладов есть здание игрока 🔨: **${pct(mineTop, gStrikes.length)}** (новости называют 🔨; цель ≥ 80 %).`,
  '',
  '## Архетипы',
  '',
  `Умелая игра (всеведущий и плановики, ${archTotal} побед). Архетип забега — особое здание (★), если оно в тройке главных вкладов в ≥ 50 % раундов после постройки; иначе семейства, из которых ≥ 30 % обычных построек. Архетипов с долей ≥ 5 %: **${winningArch.length}** (цель ≥ 5, из них ≥ 1 ★; ни один > 35 %): ${winningArch.map(([k, n]) => `${k} ${pct(n, archTotal)}`).join(', ')}.`,
  '',
  '| Архетип | Побед | Доля |',
  '|---|---|---|',
  ...archRows.slice(0, 14).map(([k, n]) => `| ${k} | ${n} | ${pct(n, archTotal)} |`),
  '',
  `**Особые здания в победах** (на поле в конце, все боты; цель ≥ 3 % каждое): ${spRows.join(', ')}.`,
  '',
  `Семейства: ${Object.entries(FAMILIES).map(([f, ks]) => `${f} = ${ks.join('/')}`).join('; ')}.`,
  '',
  '**Топ-10 самых длинных каскадов** (сид, бот, раунд, акт → кто сработал → фишки×множитель):',
  '',
  ...top.map((n, i) => `${i + 1}. \`${n.seed}\` (${n.bot}), раунд ${n.round + 1}: ${n.chain} — ${n.steps} шагов, ${n.kinds} видов зданий${n.combos.length ? `, комбо: ${n.combos.join(', ')}` : ''}`),
  '',
  `**Инварианты:** повтор забега по тем же действиям совпал во всех ${all.length} забегах — расхождений ${inv.nondet}; каскадов, упёршихся в лимит шагов, — ${inv.capped}; некорректных счётов — ${inv.bad}.`,
  '',
];
mkdirSync(join(root, 'docs/bots'), { recursive: true });
writeFileSync(join(root, 'docs/bots/latest.md'), L.join('\n'));
mkdirSync(join(here, '../out'), { recursive: true });
writeFileSync(join(here, '../out/top-cascades.json'), JSON.stringify(top, null, 2));
console.log(L.join('\n'));
