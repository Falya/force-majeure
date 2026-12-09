/** Core types of the FORCE MAJEURE simulation. Pure data, no DOM. */

export const W = 7;
export const H = 7;
export const N = W * H;

/** Common buildings (TZ §3.1). One building — one rule. */
export const COMMON = ['grove', 'gas', 'fireworks', 'tower', 'church', 'tv', 'zoo', 'food', 'bank', 'windmill', 'house'] as const;
/** Special buildings (iteration 2 §3): gold frame, one rule, need a free plot (licence). */
export const SPECIALS = ['office', 'monument', 'firehouse', 'museum', 'telecom', 'barn', 'belfry', 'pawnshop', 'newsroom'] as const;
/** The one legendary building (iteration 2 §3). */
export const LEGENDARY = ['circus'] as const;
export const KINDS = [...COMMON, ...SPECIALS, ...LEGENDARY] as const;
export type CommonKind = (typeof COMMON)[number];
export type SpecialKind = (typeof SPECIALS)[number] | (typeof LEGENDARY)[number];
export type Kind = CommonKind | SpecialKind;
export type Rarity = 'common' | 'special' | 'legendary';
export const isSpecial = (k: Kind | null | undefined): k is SpecialKind => !!k && !(COMMON as readonly string[]).includes(k);
export const rarityOf = (k: Kind): Rarity => (k === 'circus' ? 'legendary' : isSpecial(k) ? 'special' : 'common');

/** Acts that strike (count against the 2 strikes of a round) and omens (one per round, free). Iteration 2 §2.1. */
export const STRIKE_ACTS = ['bolt', 'meteor', 'tornado', 'spark'] as const;
export const OMEN_ACTS = ['flood', 'quake'] as const;
export const isOmen = (a: Act): boolean => a === 'flood' || a === 'quake';

/** Complaint families (iteration 2 §2.6): the family of a cascade's main link. */
export const FAMILIES5 = ['fire', 'crowd', 'money', 'herd', 'sky'] as const;
export type Family = (typeof FAMILIES5)[number];
/** Ordinance (boss) — named after the complaint it answers; 'press' when nobody complained. */
export type Boss = Family | 'press';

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
  /** holy places: where the cow fell this round (cow cult, iteration 2 §4.1 gag 4); cleared at the end of the round */
  holy?: number[];
  /** residents standing on each cell (houses at home, crowds in churches / at free food, panicking in the street) */
  people: number[];
}

/** What reaches a cell during a cascade. */
export type HitKind = 'strike' | 'fire' | 'blast' | 'water' | 'herd' | 'wind' | 'shake' | 'hose' | 'crowd';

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
  | 'shift'
  /** residents bowing to the holy cow were hit: +mult per head */
  | 'bow'
  /** the first fire of the cascade went out (boss: fire inspection) */
  | 'douse';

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
  /** insurance paid for this event ($): the player's own building was destroyed */
  pay?: number;
  /** the mayor stood here and flew off: this event got an extra ×1.5 */
  mayor?: boolean;
  /** score gain of this event (total chips × mult after minus before) */
  gain?: number;
}

export interface Combo {
  id: ComboId;
  /** event that completed the pattern */
  at: number;
}

export const COMBOS = ['bbq', 'salute', 'panic', 'missionary', 'claim', 'planned', 'mayorTv', 'inTime', 'holyWater', 'relay', 'faith', 'domino'] as const;
export type ComboId = (typeof COMBOS)[number];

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
  /** id of the main link: the event with the largest score gain (-1 if nothing scored) */
  main: number;
  /** insurance money this cascade earned */
  money: number;
  /** cells of the player's buildings paid for in this cascade */
  paid: number[];
  /** cow landings (tornado; twice with the barn) */
  cows: number[];
  /** named combos that happened */
  combos: Combo[];
}

export const idx = (x: number, y: number): number => y * W + x;
export const xOf = (i: number): number => i % W;
export const yOf = (i: number): number => Math.floor(i / W);
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H;
