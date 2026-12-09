/** Post-run survey (TZ §8), RU + EN. ≤ 6 questions, ≤ 1 minute. */
export type SurveyQuestion =
  | { id: string; kind: 'text'; q: { en: string; ru: string } }
  | { id: string; kind: 'choice'; q: { en: string; ru: string }; options: { id: string; en: string; ru: string }[] }
  | { id: string; kind: 'scale'; q: { en: string; ru: string }; min: number; max: number };

export const SURVEY: readonly SurveyQuestion[] = [
  { id: 'q1_best', kind: 'text', q: { en: 'Retell your best cascade in your own words.', ru: 'Перескажи свой лучший каскад своими словами.' } },
  {
    id: 'q2_intent',
    kind: 'choice',
    q: { en: 'Your last strike: did you plan that result, or did it just happen?', ru: 'Результат последнего удара ты задумал или так вышло?' },
    options: [
      { id: 'planned', en: 'Planned it', ru: 'Задумал' },
      { id: 'partly', en: 'Partly', ru: 'Отчасти' },
      { id: 'happened', en: 'It just happened', ru: 'Так вышло' },
    ],
  },
  { id: 'q3_funny', kind: 'text', q: { en: 'Was it funny? What?', ru: 'Было смешно? Что?' } },
  { id: 'q4_again', kind: 'scale', q: { en: 'Would you play again?', ru: 'Сыграл бы ещё?' }, min: 1, max: 10 },
  { id: 'q5_unclear', kind: 'text', q: { en: 'What was unclear?', ru: 'Что было непонятно?' } },
];
