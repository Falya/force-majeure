/** The ❓ sheet: the round loop, the score, every building, act and ruin with its one-line rule. The game is paused while it is open. */
import { ACT_NAME, ACT_RULE, HELP, KIND_NAME, KIND_RULE, RUIN_RULE, type Lang } from '@fm/content';
import { ACTS, KINDS, type Ruin } from '@fm/sim';
import { ActIcon, KindIcon, RuinShape } from './icons';
import { RuleDiagram } from './panels';

const RUINS: Ruin[] = ['ash', 'crater', 'pond', 'rubble'];

export function Help({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  return (
    <div className="overlay help" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>❓ {HELP.title[lang]}</h2>
        <p>{HELP.loop[lang]}</p>
        <p>
          <span className="chips">■</span> × <span className="multv">■</span> — {HELP.score[lang]}
        </p>
        <p>{HELP.money[lang]}</p>
        <p>{HELP.arrows[lang]}</p>
        <h3>{HELP.buildings[lang]}</h3>
        <div className="hgrid">
          {KINDS.map((k) => (
            <div key={k} className="hitem">
              <KindIcon kind={k} size={34} />
              <RuleDiagram kind={k} />
              <div>
                <b>{KIND_NAME[k][lang]}</b>
                <div className="hr">{KIND_RULE[k][lang]}</div>
              </div>
            </div>
          ))}
        </div>
        <h3>{HELP.acts[lang]}</h3>
        <div className="hgrid">
          {ACTS.map((a) => (
            <div key={a} className="hitem">
              <ActIcon act={a} size={34} />
              <div>
                <b>{ACT_NAME[a][lang]}</b>
                <div className="hr">{ACT_RULE[a][lang]}</div>
              </div>
            </div>
          ))}
        </div>
        <h3>{HELP.ruins[lang]}</h3>
        <div className="hgrid">
          {RUINS.map((r) => (
            <div key={r} className="hitem">
              <svg width={34} height={34} viewBox="0 0 84 84">
                <RuinShape ruin={r} x={0} y={0} s={84} />
              </svg>
              <div className="hr">{RUIN_RULE[r][lang]}</div>
            </div>
          ))}
        </div>
        <p className="credits">Music: instrument samples — Fluid R3 GM SoundFont by Frank Wen, CC BY 3.0, via gleitz/midi-js-soundfonts; arranged for the prototype.</p>
        <button className="primary big" onClick={onClose}>
          {HELP.close[lang]}
        </button>
      </div>
    </div>
  );
}
