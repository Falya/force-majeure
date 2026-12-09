/**
 * Playtest logs → summary (iteration 2 §0). Usage: tsx src/playtest-report.ts <dir with fm-*.json>
 * Writes docs/playtest/report.md: automatic metrics + verbatim answers (the "I placed… and it…" retellings are scored by a human).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Rec {
  t: number;
  name: string;
  payload: Record<string, unknown>;
}
interface Log {
  sessionId: string;
  meta: { pausedMs?: number };
  events: Rec[];
}

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const dir = resolve(process.argv[2] ?? join(root, 'docs/playtest/logs'));
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const logs = files.map((f) => ({ f, log: JSON.parse(readFileSync(join(dir, f), 'utf8')) as Log }));
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)]!;
};

const rows: string[] = [];
const retell: string[] = [];
const funny: string[] = [];
const unclear: string[] = [];
const againScale: number[] = [];
const intent: Record<string, number> = {};
let restarted = 0;
for (const { f, log } of logs) {
  const ev = log.events;
  const start = ev.find((e) => e.name === 'run_start');
  const firstStrike = ev.find((e) => e.name === 'strike');
  const DECISIONS = ['strike', 'place', 'buy', 'discard', 'decree', 'reroll', 'plot', 'fair_leave', 'round_end'];
  const decisions = ev.filter((e) => DECISIONS.includes(e.name)).map((e) => Number(e.payload.sinceLastDecisionMs ?? 0));
  const firstBuy = ev.find((e) => e.name === 'buy' && Number(e.payload.price ?? 0) > 0);
  const fairs = ev.filter((e) => e.name === 'fair_time').map((e) => Number(e.payload.ms ?? 0));
  const combos = new Set(ev.filter((e) => e.name === 'cascade').flatMap((e) => (e.payload.combos as string[] | undefined) ?? []));
  const news = ev.filter((e) => e.name === 'news');
  const again = ev.some((e) => e.name === 'run_restart');
  if (again) restarted++;
  const end = ev.filter((e) => e.name === 'run_end').at(-1);
  const minutes = ((ev.at(-1)!.t - ev[0]!.t - (log.meta.pausedMs ?? 0)) / 60000).toFixed(1);
  rows.push(
    `| ${f} | ${start && firstStrike ? ((firstStrike.t - start.t) / 1000).toFixed(1) : '—'} с | ${(median(decisions) / 1000).toFixed(1)} с | ${start && firstBuy ? ((firstBuy.t - start.t) / 1000).toFixed(0) + ' с' : '—'} | ${(median(fairs) / 1000).toFixed(1)} с | ${ev.filter((e) => e.name === 'buy').length}/${ev.filter((e) => e.name === 'reroll').length}/${ev.filter((e) => e.name === 'discard').length}/${ev.filter((e) => e.name === 'decree').length} | ${combos.size} | ${news.filter((e) => e.payload.mine).length}/${news.length} | ${ev.filter((e) => e.name === 'cascade_skip').length} | ${ev.filter((e) => e.name === 'chain_highlight').length} | ${end ? `${end.payload.result}, раунд ${Number(end.payload.round) + 1}, $${end.payload.money ?? '?'}` : '—'} | ${again ? 'да' : 'нет'} | ${minutes} |`,
  );
  for (const s of ev.filter((e) => e.name === 'survey')) {
    const a = (s.payload.answers ?? {}) as Record<string, string | number>;
    if (a.q1_best) retell.push(`- ${f}: «${a.q1_best}»`);
    if (a.q2_intent) intent[String(a.q2_intent)] = (intent[String(a.q2_intent)] ?? 0) + 1;
    if (a.q3_funny) funny.push(`- ${f}: «${a.q3_funny}»`);
    if (typeof a.q4_again === 'number') againScale.push(a.q4_again);
    if (a.q5_unclear) unclear.push(`- ${f}: «${a.q5_unclear}»`);
  }
}

const L = [
  '# Плейтест: сводка логов',
  '',
  `*${new Date().toISOString().slice(0, 10)}. Логов: ${logs.length}. Команда: \`pnpm --filter @fm/bots playtest ${process.argv[2] ?? 'docs/playtest/logs'}\`.*`,
  '',
  `- **Тяга:** сами запустили ещё забег — ${restarted} из ${logs.length}. «Сыграл бы ещё» (1–10): медиана ${median(againScale) || '—'}.`,
  `- **Задумал или так вышло** (последний удар): ${Object.entries(intent).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}.`,
  '',
  '| Лог | Первый удар (цель < 10 с) | Медиана между решениями | Первая покупка (цель < 150 с) | Ярмарка, медиана (≤ 25 с) | Покупки / реролы / сбросы / указы | Разных комбо | Новости с 🔨 | Пропусков каскада | Подсветок цепочки | Итог | Ещё забег | Минут без пауз |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows,
  '',
  '## Пересказ лучшего каскада (оценить 0/1 по протоколу: «я поставил… и оно…»)',
  ...(retell.length ? retell : ['—']),
  '',
  '## Смешно? Что?',
  ...(funny.length ? funny : ['—']),
  '',
  '## Что было непонятно',
  ...(unclear.length ? unclear : ['—']),
  '',
];
mkdirSync(join(root, 'docs/playtest'), { recursive: true });
writeFileSync(join(root, 'docs/playtest/report.md'), L.join('\n'));
console.log(L.join('\n'));
