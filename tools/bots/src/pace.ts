/**
 * Pace check (TZ §1, task 7): a newcomer plays on the game's own screen timing (packages/content/src/pace.ts).
 * Measures the first decision and every gap between decisions; flags gaps > 15 s. Also estimates a full run's length.
 * Usage: tsx src/pace.ts [runs=300] → docs/bots/pace.md
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFTER_CASCADE_MS, REBUILD_MS, cascadeMs } from '@fm/content';
import { DEFAULT_RULES, applyAction, makeRng, newRun, type RunState } from '@fm/sim';
import { greedyFullBot, touristBot, type Strategy } from './strategies';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const N = Number(process.argv[2] ?? 300);
const rules = DEFAULT_RULES;

/** A newcomer's think time per decision, ms (generous: reading the hand, hovering a few cells, reading the preview). */
const THINK = { menu: 1500, firstStrike: 3000, strike: 6000, place: 6000, result: 2000 };

interface Gap {
  t: number;
  what: string;
  gap: number;
}

function run(seed: string, i: number, bot: Strategy, tutorial: boolean): { gaps: Gap[]; total: number; s: RunState } {
  const rng = makeRng(`pace:${i}`);
  let s = newRun(seed, rules, { tutorial });
  let t = THINK.menu;
  const out: Gap[] = [{ t, what: 'menu', gap: t }];
  let last = t;
  const decide = (what: string, think: number) => {
    t += think;
    out.push({ t, what, gap: t - last });
    last = t;
  };
  let first = true;
  let guard = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < 300) {
    const a = bot(s, rules, rng);
    if (a.type === 'strike') {
      decide(`r${s.round + 1} strike`, first ? THINK.firstStrike : THINK.strike);
      first = false;
      s = applyAction(s, rules, a);
      t += cascadeMs(s.last!.steps);
      if (s.phase === 'strike') t += REBUILD_MS;
    } else if (a.type === 'place') {
      decide(`r${s.round + 1} place`, THINK.place);
      s = applyAction(s, rules, a);
    } else {
      decide(`r${s.round + 1} result`, THINK.result);
      s = applyAction(s, rules, a);
    }
  }
  return { gaps: out, total: t, s };
}

const sec = (ms: number) => (ms / 1000).toFixed(1);
const L: string[] = [
  '# Темп: проверка «туристом»',
  '',
  `*${new Date().toISOString().slice(0, 10)}. Тайминги экрана из \`packages/content/src/pace.ts\` (те же, что в игре: шаг каскада 0,15–0,4 с, каскад ≤ 8 с, пауза после итога ${AFTER_CASCADE_MS / 1000} с, «отстроить заново» ${REBUILD_MS / 1000} с). Время на раздумье новичка: ${Object.entries(THINK).map(([k, v]) => `${k} ${v / 1000} с`).join(', ')}. Команда: \`pnpm --filter @fm/bots pace\`.*`,
  '',
];
for (const [name, bot] of [
  ['турист', touristBot],
  ['жадный с полным превью (доходит дальше — для длины забега)', greedyFullBot],
] as const) {
  const all = Array.from({ length: N }, (_, i) => run(i === 0 ? 'pace-tutorial' : `pace-${i}`, i, bot, i === 0));
  const gaps = all.flatMap((r) => r.gaps.slice(1).map((g) => g.gap));
  const sorted = gaps.slice().sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]!;
  const firstDecision = all[0]!.gaps[1]!.t;
  const over15 = gaps.filter((g) => g > 15000).length;
  const won = all.filter((r) => r.s.phase === 'won');
  const lens = (won.length ? won : all).map((r) => r.total).sort((a, b) => a - b);
  L.push(
    `## ${name}`,
    '',
    `- Первое решение (удар) после старта: **${sec(firstDecision)} с** (первый забег — учебный город, цель < 10 с).`,
    `- Промежутки между решениями: медиана **${sec(q(0.5))} с**, p90 ${sec(q(0.9))} с, максимум **${sec(sorted[sorted.length - 1]!)} с**; дольше 15 с — ${((100 * over15) / gaps.length).toFixed(1)}% промежутков (цель: решение каждые 10–15 с).`,
    `- Длина ${won.length ? 'выигранного' : ''} забега: медиана **${sec(lens[Math.floor(lens.length / 2)]! / 60)} мин**, p90 ${sec(lens[Math.floor(lens.length * 0.9)]! / 60)} мин (побед ${won.length} из ${N}).`,
    '',
  );
}
L.push(
  'Промежуток после удара включает проигрывание каскада (до 8 с) — игрок в это время смотрит, а не ждёт: шаги каскада идут каждые 0,15–0,4 с, удержание ускоряет ×3.',
  '',
);
mkdirSync(join(root, 'docs/bots'), { recursive: true });
writeFileSync(join(root, 'docs/bots/pace.md'), L.join('\n'));
console.log(L.join('\n'));
