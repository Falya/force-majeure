/**
 * Pace check (TZ §1, task 7): a newcomer plays on the game's own screen timing (packages/content/src/pace.ts).
 * Measures the first decision and every gap between decisions; flags gaps > 15 s. Also estimates a full run's length.
 * Usage: tsx src/pace.ts [runs=300] → docs/bots/pace.md
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFTER_CASCADE_MS, NEWS_MS, REBUILD_MS, cascadeMs } from '@fm/content';
import { DEFAULT_RULES, applyAction, makeRng, newRun, type RunState } from '@fm/sim';
import { greedyBot, touristBot, type Strategy } from './strategies';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const N = Number(process.argv[2] ?? 300);
const rules = DEFAULT_RULES;

/** A newcomer's think time per decision, ms (generous: reading the hand, hovering a few cells, reading the preview). */
const THINK = { menu: 1500, firstStrike: 3000, strike: 6000, omen: 5000, discard: 4000, fairItem: 6000, decree: 4000, fairLeave: 2000, result: 2000 };

interface Gap {
  t: number;
  what: string;
  gap: number;
}

function run(seed: string, i: number, bot: Strategy, tutorial: boolean): { gaps: Gap[]; total: number; s: RunState; fairs: number[] } {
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
  const fairs: number[] = [];
  let fairStart = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < 400) {
    const a = bot(s, rules, rng);
    if (a.type === 'strike') {
      const omen = s.hand[a.card] === 'flood' || s.hand[a.card] === 'quake';
      decide(`r${s.round + 1} strike`, first ? THINK.firstStrike : omen ? THINK.omen : THINK.strike);
      first = false;
      s = applyAction(s, rules, a);
      const c = s.last!;
      t += cascadeMs(c.steps, c.main >= 0 ? c.events[c.main]!.t : -1) + AFTER_CASCADE_MS;
      if (s.phase === 'strike') t += REBUILD_MS;
      else if (s.roundScore >= s.quota) t += NEWS_MS;
    } else if (a.type === 'discard') {
      decide(`r${s.round + 1} discard`, THINK.discard);
      s = applyAction(s, rules, a);
    } else if (a.type === 'free' || a.type === 'buy') {
      decide(`r${s.round + 1} ${a.type}`, THINK.fairItem);
      s = applyAction(s, rules, a);
    } else if (a.type === 'decree' || a.type === 'reroll' || a.type === 'plot') {
      decide(`r${s.round + 1} ${a.type}`, THINK.decree);
      s = applyAction(s, rules, a);
    } else if (a.type === 'leave') {
      decide(`r${s.round + 1} leave`, THINK.fairLeave);
      fairs.push(t - fairStart);
      s = applyAction(s, rules, a);
    } else {
      decide(`r${s.round + 1} result`, THINK.result);
      s = applyAction(s, rules, a);
      fairStart = t;
    }
  }
  return { gaps: out, total: t, s, fairs };
}

const sec = (ms: number) => (ms / 1000).toFixed(1);
const L: string[] = [
  '# Темп: проверка «туристом»',
  '',
  `*${new Date().toISOString().slice(0, 10)}. Тайминги экрана из \`packages/content/src/pace.ts\` (те же, что в игре: шаги каскада 600 → 250 мс, главное звено +450 мс, каскад ≤ 8 с; после каскада тишина + подсчёт + добивка ${AFTER_CASCADE_MS / 1000} с; «отстроить заново» ${REBUILD_MS / 1000} с; новости ${NEWS_MS / 1000} с). Время на раздумье новичка: ${Object.entries(THINK).map(([k, v]) => `${k} ${v / 1000} с`).join(', ')}. Команда: \`pnpm --filter @fm/bots pace\`.*`,
  '',
];
for (const [name, bot] of [
  ['турист', touristBot],
  ['жадный с полным превью и покупателем (доходит дальше — для длины забега)', greedyBot],
] as const) {
  const all = Array.from({ length: N }, (_, i) => run(i === 0 ? 'pace-tutorial' : `pace-${i}`, i, bot, i === 0));
  const gaps = all.flatMap((r) => r.gaps.slice(1).map((g) => g.gap));
  const sorted = gaps.slice().sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]!;
  const firstDecision = all[0]!.gaps[1]!.t;
  const over15 = gaps.filter((g) => g > 15000).length;
  const won = all.filter((r) => r.s.phase === 'won');
  const fairsAll = all.flatMap((r) => r.fairs).sort((a, b) => a - b);
  const lens = (won.length ? won : all).map((r) => r.total).sort((a, b) => a - b);
  L.push(
    `## ${name}`,
    '',
    `- Первое решение (удар) после старта: **${sec(firstDecision)} с** (первый забег — учебный город, цель < 10 с).`,
    `- Промежутки между решениями: медиана **${sec(q(0.5))} с**, p90 ${sec(q(0.9))} с, максимум **${sec(sorted[sorted.length - 1]!)} с**; дольше 15 с — ${((100 * over15) / gaps.length).toFixed(1)}% промежутков (цель: решение каждые 10–15 с).`,
    `- Ярмарка (от кнопки «На ярмарку» до «Дальше»): медиана **${sec(fairsAll[Math.floor(fairsAll.length / 2)] ?? 0)} с**, p90 ${sec(fairsAll[Math.floor(fairsAll.length * 0.9)] ?? 0)} с, максимум ${sec(fairsAll[fairsAll.length - 1] ?? 0)} с (цель ≤ 25 с).`,
    `- Длина ${won.length ? 'выигранного' : ''} забега: медиана **${sec(lens[Math.floor(lens.length / 2)]! / 60)} мин**, p90 ${sec(lens[Math.floor(lens.length * 0.9)]! / 60)} мин (побед ${won.length} из ${N}).`,
    '',
  );
}
L.push(
  'Промежуток после удара включает каскад (до 8 с), подсчёт и добивку (2,8 с), а в конце раунда — новости (3 с): игрок смотрит, а не ждёт. Удержание ускоряет ×3, клик пропускает каскад.',
  '',
);
mkdirSync(join(root, 'docs/bots'), { recursive: true });
writeFileSync(join(root, 'docs/bots/pace.md'), L.join('\n'));
console.log(L.join('\n'));
