/** Console view of one cascade on a hand-made board: tsx src/show.ts [act] [x] [y] */
import { boardFromRows, boardToRows, idx, resolve, type Act } from '@fm/sim';

const board = boardFromRows(['.......', '.hGh...', '.GFS.h.', '..h.C..', '.T.o..Z', '...B.V.', '.M.....']);
const act = (process.argv[2] ?? 'bolt') as Act;
const x = Number(process.argv[3] ?? 2);
const y = Number(process.argv[4] ?? 2);
const c = resolve(board, act, idx(x, y));
const xy = (i: number) => (i < 0 ? 'sky' : `${i % 7},${Math.floor(i / 7)}`);
console.log(boardToRows(board).join('\n'));
for (const e of c.events)
  console.log(
    `t${e.t} #${e.id}<-${e.cause} ${e.type} ${e.hit} @${xy(e.at)} from ${xy(e.from)} ${e.b ?? ''} +${e.chips} m+${e.multAdd} x${e.multX} =${e.totalChips}x${e.totalMult}${e.n ? ` n${e.n}->${xy(e.to ?? -1)}` : ''}`,
  );
console.log(`steps ${c.steps} scoring ${c.scoringSteps} score ${c.chips} x ${c.mult} = ${c.score}`);
console.log(boardToRows(c.board).join('\n'));
