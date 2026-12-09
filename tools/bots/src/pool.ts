/** Runs bots over seeds in worker threads (2–N cores). */
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import type { Rules } from '@fm/sim';
import type { RunSum } from './play';

const workerUrl = new URL('./worker.ts', import.meta.url);

export async function runMany(bot: string, runs: number, measure = false, patch: Partial<Rules> = {}, threads = availableParallelism()): Promise<RunSum[]> {
  const n = Math.max(1, Math.min(threads, runs));
  const per = Math.ceil(runs / n);
  const parts = await Promise.all(
    Array.from({ length: n }, (_, k) => {
      const from = k * per;
      const to = Math.min(runs, from + per);
      if (from >= to) return Promise.resolve([] as RunSum[]);
      return new Promise<RunSum[]>((res, rej) => {
        const w = new Worker(workerUrl, { workerData: { bot, from, to, measure, patch }, execArgv: ['--import', 'tsx'] });
        w.once('message', (m: RunSum[]) => res(m));
        w.once('error', rej);
      });
    }),
  );
  return parts.flat();
}
