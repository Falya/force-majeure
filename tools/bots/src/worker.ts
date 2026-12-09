/** Worker thread: plays a range of seeds for one bot and posts the summaries back. */
import { parentPort, workerData } from 'node:worker_threads';
import { DEFAULT_RULES, type Rules } from '@fm/sim';
import { play } from './play';

const { bot, from, to, measure, patch } = workerData as { bot: string; from: number; to: number; measure: boolean; patch?: Partial<Rules> };
const rules: Rules = { ...DEFAULT_RULES, ...(patch ?? {}) };
const out = [];
for (let i = from; i < to; i++) {
  const r = play(`s${i}`, bot, rules, measure);
  // keep chains only for long cascades (the top list), to keep messages small
  for (const st of r.strikes) if (st.steps < 14) st.chain = '';
  out.push(r);
}
parentPort!.postMessage(out);
