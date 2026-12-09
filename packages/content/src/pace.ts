/**
 * Screen timing shared by the game and the pace bot (iteration 2 §4.2):
 *  - cascade steps 1–3 last 600 ms, then −40 ms a step down to 250 ms; the whole cascade fits in 8 s (longer ones are compressed);
 *  - the main link (the step with the largest gain) gets +300 ms of slow motion and a 150 ms freeze;
 *  - the end: 300 ms of silence → count-up ≤ 1.5 s → one finisher ≤ 1 s (0.9 s) → the council's stamp.
 *  From the strike to the next decision ≤ 11 s. Holding speeds it up ×3; a click skips to the end.
 */
export const STEP_FIRST_MS = 600;
export const STEP_DROP_MS = 40;
export const STEP_MIN_MS = 250;
/** 7.6 s of steps + ~0.3 s of rendering on a slow machine stays under the 8 s of the spec */
export const CASCADE_MAX_MS = 7600;
export const MAIN_SLOW_MS = 300;
export const MAIN_FREEZE_MS = 150;
export const HOLD_SPEEDUP = 3;
export const SILENCE_MS = 300;
export const COUNT_MS = 1500;
export const FINISHER_MS = 900;
/** silence + count-up + finisher: the beat after a cascade before the next decision */
export const AFTER_CASCADE_MS = SILENCE_MS + COUNT_MS + FINISHER_MS;
export const REBUILD_MS = 700;
/** the news after a round */
export const NEWS_MS = 3000;

/** Duration of every step of a cascade with `steps` steps; `main` = the step of the main link (-1 = none). */
export function stepDurations(steps: number, main = -1): number[] {
  const n = Math.max(1, steps);
  const raw = Array.from({ length: n }, (_, i) => Math.max(STEP_MIN_MS, STEP_FIRST_MS - STEP_DROP_MS * Math.max(0, i - 2)) + (i === main ? MAIN_SLOW_MS + MAIN_FREEZE_MS : 0));
  const total = raw.reduce((a, b) => a + b, 0);
  if (total <= CASCADE_MAX_MS) return raw;
  const k = CASCADE_MAX_MS / total;
  return raw.map((d) => Math.floor(d * k));
}

export function cascadeMs(steps: number, main = -1): number {
  return stepDurations(steps, main).reduce((a, b) => a + b, 0);
}

/** Legacy helper (pace bot): the average step length. */
export function stepMs(steps: number): number {
  return Math.round(cascadeMs(steps) / Math.max(1, steps));
}
