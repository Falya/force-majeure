/** Shell: main menu, pause (Esc / corner button): resume, restart, volume, music, language, main menu; the ❓ help sheet. */
import { useCallback, useEffect, useState } from 'react';
import { t } from '@fm/content';
import { flag, linkSeed, loadSettings, previewMode, randomSeed, saveSettings, setFlag, type Settings } from './settings';
import { Game } from './Game';
import { setAudioPaused, setMusic, setVolume, uiClick, unlockAudio } from './audio';
import { Help } from './Help';
import { downloadLog, pauseEnd, pauseStart, track } from './tele';

/** StrictMode (dev) runs effects twice; log the session once. */
let sessionLogged = false;

export function App() {
  const [st, setSt] = useState<Settings>(loadSettings);
  const [seed, setSeed] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  const [help, setHelp] = useState(false);
  const lang = st.lang;
  const preview = previewMode();

  useEffect(() => {
    saveSettings(st);
    setVolume(st.volume / 100);
    setMusic(st.music);
  }, [st]);
  useEffect(() => {
    if (!sessionLogged) {
      sessionLogged = true;
      track('session_start', { lang, preview: previewMode(), link: linkSeed(), ua: navigator.userAgent, w: innerWidth, h: innerHeight });
    }
    const end = () => track('session_end', {});
    addEventListener('pagehide', end);
    return () => removeEventListener('pagehide', end);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setPause = useCallback((p: boolean) => {
    setPaused(p);
    setAudioPaused(p);
    if (p) pauseStart();
    else pauseEnd();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && help) setHelp(false);
      else if (e.key === 'Escape' && seed) setPause(!paused);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [paused, seed, setPause, help]);

  function start(s: string, tut = false) {
    unlockAudio();
    setTutorial(tut);
    uiClick();
    if (seed) track('run_restart', { from: seed, to: s });
    setSeed(s);
    setRun((x) => x + 1);
    setPause(false);
  }

  const settings = (
    <div className="settings">
      <label>
        🔊 {t('volume', lang)}
        <input type="range" min={0} max={100} value={st.volume} onChange={(e) => setSt({ ...st, volume: Number(e.target.value) })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={st.music} onChange={(e) => (unlockAudio(), setSt({ ...st, music: e.target.checked }))} /> 🎵 {t('music', lang)}
      </label>
      <button onClick={() => setSt({ ...st, lang: lang === 'ru' ? 'en' : 'ru' })}>🌐 {t('language', lang)}</button>
    </div>
  );

  return (
    <div className="stage" onPointerDown={unlockAudio}>
      {!seed && (
        <div className="menu">
          <h1>{t('title', lang)}</h1>
          <div className="sub">🏘 → ⚡ → 🎆 → ⛪ → 🏗</div>
          <button
            className="primary big"
            onClick={() => {
              const first = !flag('played') && !linkSeed();
              setFlag('played');
              start(linkSeed() ?? randomSeed(), first);
            }}
          >
            {!flag('played') ? t('firstRun', lang) : t('newRun', lang)}
          </button>
          {settings}
        </div>
      )}
      {seed && (
        <Game
          key={run}
          seed={seed}
          tutorial={tutorial}
          lang={lang}
          paused={paused || help}
          preview={preview}
          onMenu={() => setSeed(null)}
          onAnother={() => start(randomSeed())}
        />
      )}
      {seed && (
        <button className="helpbtn" onClick={() => (uiClick(), setHelp(true), track('help_open', {}))} aria-label="help">
          ❓
        </button>
      )}
      {help && <Help lang={lang} onClose={() => setHelp(false)} />}
      {seed && (
        <button className="pausebtn" onClick={() => setPause(!paused)} aria-label="pause">
          ⏸
        </button>
      )}
      {seed && paused && (
        <div className="overlay pause">
          <h2>{t('paused', lang)}</h2>
          <button className="primary big" onClick={() => setPause(false)}>
            ▶ {t('resume', lang)}
          </button>
          <button onClick={() => start(seed, tutorial)}>↺ {t('restart', lang)}</button>
          <button onClick={() => downloadLog({ seed })}>⬇ {t('downloadLog', lang)}</button>
          {settings}
          <button
            onClick={() => {
              setPause(false);
              setSeed(null);
            }}
          >
            ⌂ {t('toMenu', lang)}
          </button>
        </div>
      )}
    </div>
  );
}
