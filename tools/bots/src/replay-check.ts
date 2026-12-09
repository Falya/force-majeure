/** Task 4 check: N random-bot runs replayed bit for bit (in worker threads). Usage: tsx src/replay-check.ts [runs=20000] */
import { runMany } from './pool';

const N = Number(process.argv[2] ?? 20000);
const runs = await runMany('random', N);
const bad = runs.filter((r) => r.nondet).length;
const capped = runs.reduce((a, r) => a + r.capped, 0);
console.log(`random: ${runs.length} runs replayed, mismatches ${bad}, capped cascades ${capped}`);
if (bad || capped) process.exit(1);
