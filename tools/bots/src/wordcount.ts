/** TZ §2: ≤ 800 words of player-facing text per language. Usage: tsx src/wordcount.ts */
import { allHelpText, allText } from '@fm/content';
import { SURVEY } from '@fm/telemetry';

const LIMIT = 800;
let fail = false;
for (const lang of ['ru', 'en'] as const) {
  const strings = [...allText(lang), ...allHelpText(lang), ...SURVEY.flatMap((q) => [q.q[lang], ...(q.kind === 'choice' ? q.options.map((o) => o[lang]) : [])])];
  const words = strings.join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  console.log(`${lang}: ${words} words (limit ${LIMIT})`);
  if (words > LIMIT) fail = true;
}
if (fail) process.exit(1);
