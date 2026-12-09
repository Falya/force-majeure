/**
 * Telemetry for the playtest (TZ §8): local only (localStorage + a JSON the tester downloads).
 * Pause time is tracked separately and excluded from the session length.
 */
import { LocalStorageSink, Telemetry, newSessionId } from '@fm/telemetry';

const sessionId = newSessionId();
export const tele = new Telemetry([new LocalStorageSink(sessionId)], { sessionId });

let lastDecision = Date.now();
let pausedAt: number | null = null;
let pausedTotal = 0;
let pausedSinceDecision = 0;

/** A player decision: logs the time since the previous one (minus pause). */
export function decision(name: string, payload: Record<string, unknown> = {}): void {
  const now = Date.now();
  const gap = now - lastDecision - pausedSinceDecision;
  lastDecision = now;
  pausedSinceDecision = 0;
  tele.track(name, { ...payload, sinceLastDecisionMs: gap });
}

export function track(name: string, payload: Record<string, unknown> = {}): void {
  tele.track(name, payload);
}

export function pauseStart(): void {
  if (pausedAt === null) pausedAt = Date.now();
  tele.track('pause', {});
}

export function pauseEnd(): void {
  if (pausedAt === null) return;
  const d = Date.now() - pausedAt;
  pausedTotal += d;
  pausedSinceDecision += d;
  pausedAt = null;
  tele.track('resume', { pausedMs: d });
}

export function pausedMs(): number {
  return pausedTotal + (pausedAt !== null ? Date.now() - pausedAt : 0);
}

export function downloadLog(meta: Record<string, unknown> = {}): void {
  const json = tele.exportJson({ ...meta, pausedMs: pausedMs() });
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fm-${tele.sessionId}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
