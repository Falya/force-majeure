/** Core types of the FORCE MAJEURE simulation. Pure data, no DOM. */

export const W = 7;
export const H = 7;
export const N = W * H;

/** Buildings (TZ §3.1). One building — one rule. */
export const KINDS = ['grove', 'gas', 'fireworks', 'tower', 'church', 'tv', 'zoo', 'food', 'bank', 'windmill', 'house'] as const;
export type Kind = (typeof KINDS)[number];

/** What a destroyed cell turns into. A pond is a crater that caught water. */
export type Ruin = 'ash' | 'crater' | 'rubble' | 'pond';

/** Acts of god (TZ §3.2). */
export const ACTS = ['bolt', 'flood', 'meteor', 'tornado', 'spark', 'quake'] as const;
export type Act = (typeof ACTS)[number];

export interface Cell {
  /** standing building, or null */
  b: Kind | null;
  /** ruin on this cell (only when b is null) */
  ruin: Ruin | null;
  /** the building that stood here before it was destroyed this round (the council rebuilds it) */
  was: Kind | null;
  /** placed by the player (the UI marks it — authorship) */
  mine?: boolean;
}

export interface Board {
  cells: Cell[];
  /** residents standing on each cell (houses at home, crowds in churches / at free food, panicking in the street) */
  people: number[];
}

/** What reaches a cell during a cascade. */
export type HitKind = 'strike' | 'fire' | 'blast' | 'water' | 'herd' | 'wind' | 'shake';

export type Dir = readonly [number, number];

export type EventType =
  /** a building fired its rule */
  | 'react'
  /** residents ran from one cell to another (or stayed in the street: to = -1) */
  | 'flee'
  /** water filled a crater → pond */
  | 'fill'
  /** blast / strike on bare ground → crater */
  | 'scorch'
  /** something passed over a cell without effect (animation only) */
  | 'pass'
  /** a hit landed on something that does not react (ash, wet building, already fired) */
  | 'fizzle'
  /** quake moved the row */
  | 'shift';

export interface CascadeEvent {
  id: number;
  /** cascade step (time); events with the same t play together */
  t: number;
  /** id of the event that caused this one; -1 = the act itself */
  cause: number;
  type: EventType;
  /** cell index */
  at: number;
  /** cell the hit came from (-1 = from the sky) */
  from: number;
  hit: HitKind;
  /** building that reacted (react) or was hit */
  b: Kind | null;
  /** score effect of this event */
  chips: number;
  multAdd: number;
  multX: number;
  /** running totals after this event */
  totalChips: number;
  totalMult: number;
  /** ruin left behind (react / scorch / fill) */
  ruin: Ruin | null;
  /** flee: how many residents and where to (-1 = nowhere to run) */
  n?: number;
  to?: number;
  /** tv: the event it repeated */
  repeatOf?: number;
  /** windmill: new direction */
  dir?: Dir;
}

export interface Cascade {
  act: Act;
  target: number;
  events: CascadeEvent[];
  /** number of time steps (max t + 1), 0 if nothing happened */
  steps: number;
  /** steps with at least one scoring event */
  scoringSteps: number;
  chips: number;
  mult: number;
  score: number;
  /** board after the cascade */
  board: Board;
  /** board after each step t (only when requested) */
  frames?: Board[];
  /** hit the step limit (must never happen; checked by the determinism script) */
  capped: boolean;
}

export const idx = (x: number, y: number): number => y * W + x;
export const xOf = (i: number): number => i % W;
export const yOf = (i: number): number => Math.floor(i / W);
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H;
