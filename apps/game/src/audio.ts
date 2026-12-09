/** Sound (TZ §2: 3–4 cascade and scoring sounds, no music). Pure WebAudio, no files — works in the single HTML. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.7;
let paused = false;

function ac(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call on the first user gesture (browsers block audio before it). */
export function unlockAudio(): void {
  const c = ac();
  if (c && c.state === 'suspended') void c.resume();
}

export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
}

export function setAudioPaused(p: boolean): void {
  paused = p;
  if (!ctx) return;
  if (p) void ctx.suspend();
  else void ctx.resume();
}

function blip(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, out: AudioNode | null = master): void {
  const c = ac();
  if (!c || !out || paused) return;
  const t = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function uiClick(): void {
  blip(880, 0.04, 'triangle', 0.12);
}
