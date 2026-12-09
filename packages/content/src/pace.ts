/**
 * Screen timing shared by the game and the pace bot (TZ §4): a cascade step lasts 0.15–0.6 s
 * (0.4 → 0.6 on 2026-12-09 so the animation reads),
 * a whole cascade at ×1 fits in 8 s; holding speeds it up ×3.
 */
export const STEP_MIN_MS = 150;
export const STEP_MAX_MS = 600;
export const CASCADE_MAX_MS = 8000;
export const HOLD_SPEEDUP = 3;
/** beat after a cascade: the total, then the council rebuilds the town */
export const AFTER_CASCADE_MS = 900;
export const REBUILD_MS = 700;

export function stepMs(steps: number): number {
  if (steps <= 0) return STEP_MAX_MS;
  return Math.max(STEP_MIN_MS, Math.min(STEP_MAX_MS, Math.floor(CASCADE_MAX_MS / steps)));
}

export function cascadeMs(steps: number): number {
  return Math.min(CASCADE_MAX_MS, Math.max(1, steps) * stepMs(steps)) + AFTER_CASCADE_MS;
}
