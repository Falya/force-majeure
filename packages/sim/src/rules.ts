/** Tunable numbers (iteration 2 §2: "все числа стартовые, их подгоняют боты"). Every change is logged in docs/decisions.md. */
import { COMMON, type Act, type CommonKind, type Kind } from './types';

export interface Rules {
  /** chips a building gives when it fires */
  chips: Record<Kind, number>;
  /** free food: extra chips per resident in the crowd */
  foodPerHead: number;
  /** church: +mult per resident in the crowd */
  churchPerHead: number;
  /** bank: mult × this */
  bankX: number;
  /** bank under the ordinance "Insurance investigator" */
  bossBankX: number;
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
  /** strikes (⚡☄🔥🌪) per round; omens (🌊🫨) — up to `omensPerRound`, free */
  strikesPerRound: number;
  omensPerRound: number;
  handSize: number;
  /** hand guarantee: at least this many strike acts */
  minStrikesInHand: number;
  discardsPerRound: number;
  /** the council's free build: 1 of `offers` common buildings, once per fair */
  offers: number;
  /** act deck: copies of each act */
  deck: Record<Act, number>;
  minDeck: number;
  /** weight of each common building in offers and in the shop */
  offerWeight: Record<CommonKind, number>;
  /** ---- money (iteration 2 §2.2) ---- */
  insurance: number;
  insuranceOffice: number;
  /** insurance paid per round at most this many cases (× the rate: the office doubles both) */
  insuranceCases: number;
  quotaBonus: number;
  /** +$1 per full extra quota, at most this */
  overkillMax: number;
  /** +$1 per `interestStep` in the pocket, at most `interestMax` */
  interestStep: number;
  interestMax: number;
  bossBonus: number;
  /** ---- the fair (iteration 2 §2.3) ---- */
  price: { common: number; special: number; legendary: number };
  /** rarity chances of a shop slot, % (common / special / legendary) */
  rarity: [number, number, number];
  shopSlots: number;
  decreeSlots: number;
  reroll: number;
  plotsStart: number;
  plotsMax: number;
  /** price of the 3rd, 4th, 5th plot */
  plotPrice: number[];
  /** decrees (§2.4) */
  upgradePrice: number;
  burnPrice: number;
  buyActPrice: number;
  /** ---- specials (§3) ---- */
  mayorX: number;
  monumentX: number;
  monumentHits: number;
  pawnPerFive: number;
  pawnMax: number;
  circusLinks: number;
  /** press conference (no complaints): quota × this */
  pressQuota: number;
  /** score cap (§2.5) */
  maxScore: number;
  /** safety cap on cascade steps (never reached in practice; checked by bots) */
  maxSteps: number;
}

const commonWeights = Object.fromEntries(COMMON.map((k) => [k, k === 'grove' || k === 'house' ? 3 : 2])) as Record<CommonKind, number>;

export const DEFAULT_RULES: Rules = {
  chips: {
    grove: 5, gas: 15, fireworks: 20, tower: 10, church: 5, tv: 0, zoo: 10, food: 5, bank: 10, windmill: 5, house: 5,
    office: 10, monument: 5, firehouse: 10, museum: 5, telecom: 10, barn: 10, belfry: 5, pawnshop: 10, newsroom: 10, circus: 20,
  },
  foodPerHead: 10,
  churchPerHead: 1,
  bankX: 2,
  bossBankX: 1.5,
  fillChips: 20,
  perHouse: 3,
  fireworksRange: 2,
  windmillRange: 3,
  // q1 = 250, growth ×3.1 falling by 0.2 per round (×1.7 at the end); see docs/decisions.md
  quotas: [250, 780, 2250, 6070, 15170, 34890, 73270, 139220, 236680],
  seasons: 3,
  roundsPerSeason: 3,
  strikesPerRound: 2,
  omensPerRound: 1,
  handSize: 4,
  minStrikesInHand: 2,
  discardsPerRound: 1,
  offers: 3,
  deck: { bolt: 3, flood: 2, meteor: 2, tornado: 2, spark: 2, quake: 1 },
  minDeck: 6,
  offerWeight: commonWeights,
  insurance: 1,
  insuranceOffice: 2,
  insuranceCases: 3,
  quotaBonus: 3,
  overkillMax: 4,
  interestStep: 5,
  interestMax: 3,
  bossBonus: 3,
  price: { common: 3, special: 8, legendary: 12 },
  rarity: [70, 27, 3],
  shopSlots: 3,
  decreeSlots: 2,
  reroll: 2,
  plotsStart: 2,
  plotsMax: 5,
  plotPrice: [5, 8, 12],
  upgradePrice: 4,
  burnPrice: 3,
  buyActPrice: 3,
  mayorX: 1.5,
  monumentX: 1.5,
  monumentHits: 3,
  pawnPerFive: 2,
  pawnMax: 12,
  circusLinks: 3,
  pressQuota: 0.6,
  maxScore: 1e15,
  maxSteps: 400,
};

export function quota(rules: Rules, round: number): number {
  return rules.quotas[Math.min(round, rules.quotas.length - 1)]!;
}
