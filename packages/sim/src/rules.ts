/** Tunable numbers (TZ §3: "стартовые — подгоняют боты"). Every change is logged in docs/decisions.md. */
import type { Act, Kind } from './types';

export interface Rules {
  /** chips a building gives when it fires */
  chips: Record<Kind, number>;
  /** free food: extra chips per resident in the crowd */
  foodPerHead: number;
  /** church: +mult per resident in the crowd */
  churchPerHead: number;
  /** bank: mult × this */
  bankX: number;
  /** a crater catching water */
  fillChips: number;
  /** residents in a house at the start of every round */
  perHouse: number;
  /** fireworks ray length */
  fireworksRange: number;
  /** windmill: length of a turned line of fire / blast / water */
  windmillRange: number;
  /** quota ("молитвы") for each round of the run, 3 seasons × 3 rounds */
  quotas: number[];
  /** run shape */
  seasons: number;
  roundsPerSeason: number;
  buildsPerRound: number;
  actsPerRound: number;
  handSize: number;
  offers: number;
  /** act deck: copies of each act */
  deck: Record<Act, number>;
  /** weight of each building in the 1-of-3 offer */
  offerWeight: Record<Kind, number>;
  /** safety cap on cascade steps (never reached in practice; checked by bots) */
  maxSteps: number;
}

export const DEFAULT_RULES: Rules = {
  chips: { grove: 5, gas: 15, fireworks: 20, tower: 10, church: 5, tv: 0, zoo: 10, food: 5, bank: 10, windmill: 5, house: 5 },
  foodPerHead: 10,
  churchPerHead: 1,
  bankX: 2,
  fillChips: 20,
  perHouse: 3,
  fireworksRange: 2,
  windmillRange: 3,
  quotas: [60, 120, 180, 250, 400, 600, 800, 1200, 1800],
  seasons: 3,
  roundsPerSeason: 3,
  buildsPerRound: 3,
  actsPerRound: 2,
  handSize: 3,
  offers: 3,
  deck: { bolt: 3, flood: 2, meteor: 2, tornado: 2, spark: 2, quake: 1 },
  offerWeight: { grove: 3, gas: 2, fireworks: 2, tower: 2, church: 2, tv: 2, zoo: 2, food: 2, bank: 2, windmill: 2, house: 3 },
  maxSteps: 400,
};

export function quota(rules: Rules, round: number): number {
  return rules.quotas[Math.min(round, rules.quotas.length - 1)]!;
}
