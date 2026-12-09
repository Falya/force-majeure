/** Post-run survey (TZ §8): ≤ 6 questions, ≤ 1 minute; answers go to the local log. */
import { useState } from 'react';
import { SURVEY } from '@fm/telemetry';
import { t, type Lang } from '@fm/content';
import { track } from './tele';

export function Survey({ lang, meta, onDone }: { lang: Lang; meta: Record<string, unknown>; onDone: () => void }) {
  const [ans, setAns] = useState<Record<string, string | number>>({});
  const set = (id: string, v: string | number) => setAns((a) => ({ ...a, [id]: v }));
  return (
    <div className="overlay survey">
      <h2>📋 {t('survey', lang)}</h2>
      <div className="qs">
        {SURVEY.map((q) => (
          <div key={q.id} className="q">
            <div className="qt">{q.q[lang]}</div>
            {q.kind === 'text' && <textarea rows={2} value={String(ans[q.id] ?? '')} onChange={(e) => set(q.id, e.target.value)} />}
            {q.kind === 'choice' && (
              <div className="opts">
                {q.options.map((o) => (
                  <button key={o.id} className={ans[q.id] === o.id ? 'on' : ''} onClick={() => set(q.id, o.id)}>
                    {o[lang]}
                  </button>
                ))}
              </div>
            )}
            {q.kind === 'scale' && (
              <div className="opts">
                {Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i).map((v) => (
                  <button key={v} className={ans[q.id] === v ? 'on' : ''} onClick={() => set(q.id, v)}>
                    {v}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        className="primary big"
        onClick={() => {
          track('survey', { ...meta, answers: ans });
          onDone();
        }}
      >
        {t('next', lang)} ▶
      </button>
      <button
        onClick={() => {
          track('survey', { ...meta, skipped: true, answers: ans });
          onDone();
        }}
      >
        {t('skip', lang)}
      </button>
    </div>
  );
}
