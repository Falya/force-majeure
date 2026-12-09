/**
 * The finisher after a cascade (iteration 2 §4.1 gags 3, 4, 6; §4.2 "the end"): one short beat chosen by what happened,
 * never by chance. Pure, so a script can check it on many cascades.
 */
import type { Cascade } from '@fm/sim';

export type Finisher = 'clap' | 'firetruck' | 'cow' | 'mayor' | 'hose';
export type Stamp = 'planned' | 'noVictims';

export function finisherFor(c: Cascade): Finisher {
  if (c.scoringSteps <= 2) return 'clap'; // a quiet strike: one resident claps politely
  if (c.events.some((e) => e.hit === 'hose')) return 'hose'; // the fire station already arrived and set off one more building
  if (c.cows.length) return 'cow'; // the cow chews on the holy place
  if (c.events.some((e) => e.mayor)) return 'mayor'; // the mayor gets up from the ashes
  return 'firetruck'; // the fire brigade arrives late and hoses the ashes
}

export function stampFor(c: Cascade): Stamp {
  return c.steps >= 10 ? 'planned' : 'noVictims';
}

/** Hysteria steps of the round result (§4.1 gag 7): 0, 200 %, 500 %, 1 000 %. */
export function hysteria(score: number, quota: number): 0 | 1 | 2 | 3 {
  const r = score / Math.max(1, quota);
  return r >= 10 ? 3 : r >= 5 ? 2 : r >= 2 ? 1 : 0;
}
