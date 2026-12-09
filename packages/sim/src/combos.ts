/**
 * Named combos (iteration 2 §4.3): 12 patterns read from the cascade's `cause` chain.
 * Pure: the same cascade always has the same combos. Each combo counts at most once per cascade.
 */
import type { ResolveCtx } from './resolve';
import type { Board, Cascade, Combo, ComboId } from './types';

export function findCombos(c: Cascade, _board0: Board, ctx: ResolveCtx, mineGone = 0): Combo[] {
  const ev = c.events;
  const out: Combo[] = [];
  const add = (id: ComboId, at: number) => {
    if (at >= 0 && !out.some((x) => x.id === id)) out.push({ id, at });
  };
  const reacts = ev.filter((e) => e.type === 'react');
  // 1. barbecue at the zoo: the herd ran through a grove that had burned
  const burned = new Set(reacts.filter((e) => e.b === 'grove').map((e) => e.at));
  const bbq = ev.find((e) => e.hit === 'herd' && burned.has(e.at) && ev.some((g) => g.b === 'grove' && g.type === 'react' && g.at === e.at && g.id < e.id));
  if (bbq) add('bbq', bbq.id);
  // 2. salute at the service: fireworks hit a temple with a crowd of 10+
  const salute = reacts.find((e) => e.b === 'church' && e.multAdd >= 10 && e.cause >= 0 && ev[e.cause]!.b === 'fireworks');
  if (salute) add('salute', salute.id);
  // 3. bank panic: the bank fired after the TV van repeated something
  const tv = reacts.find((e) => e.b === 'tv' && e.repeatOf !== undefined);
  const panic = tv && reacts.find((e) => e.b === 'bank' && e.id > tv.id);
  if (panic) add('panic', panic.id);
  // 4. missionary cow: the cow landed on a temple
  // (in a tornado cascade the only strikes from the sky are the cow's landings)
  const miss = c.act === 'tornado' ? reacts.find((e) => e.b === 'church' && e.hit === 'strike' && c.cows.includes(e.at)) : undefined;
  if (miss) add('missionary', miss.id);
  // 5. claim of the year: 6+ of the player's buildings in one strike
  if (mineGone >= 6) add('claim', [...reacts].reverse().find((e) => e.ruin)?.id ?? ev.length - 1);
  // 6. scheduled event: 20+ steps
  if (c.steps >= 20) add('planned', ev[ev.length - 1]!.id);
  // 7. the mayor on air: the mayor flew off and the TV van showed it again
  const mayor = reacts.find((e) => e.mayor);
  const onAir = mayor && reacts.find((e) => e.b === 'tv' && e.id > mayor.id);
  if (onAir) add('mayorTv', onAir.id);
  // 8. just in time: the fire brigade started 5+ more steps
  const hose = reacts.find((e) => e.hit === 'hose');
  if (hose && c.steps - 1 - hose.t >= 5) add('inTime', hose.id);
  // 9. holy water: a flood brought the crowd into the temple, and this strike hit it
  const blessed = ctx.blessed ?? [];
  const hw = reacts.find((e) => e.b === 'church' && blessed.includes(e.at) && e.multAdd > 0);
  if (hw) add('holyWater', hw.id);
  // 10. relay race: the circus crowd set off two refuges in a row
  const relay = reacts.filter((e) => e.hit === 'crowd');
  if (relay.length >= 2) add('relay', relay[1]!.id);
  // 11. the bank found faith: the bank doubled a multiplier of 20+
  const faith = reacts.find((e) => e.b === 'bank' && e.multX > 1 && e.totalMult / e.multX >= 20);
  if (faith) add('faith', faith.id);
  // 12. the whole town is in on it: 9+ kinds of buildings fired
  const kinds = new Set<string>();
  for (const e of reacts) {
    if (e.b) kinds.add(e.b);
    if (kinds.size >= 9) {
      add('domino', e.id);
      break;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
