/**
 * Playtest telemetry (TZ §8). Copied from HEARSAY and adapted. Events are batched and written to sinks.
 * Until the author connects hosting + MongoDB Atlas, the only active sinks are
 * local: localStorage and a JSON file the tester downloads. A remote sink is
 * enabled only when an endpoint URL is configured at build time.
 */
export interface TelemetryRecord {
  sessionId: string;
  seq: number;
  /** ms since epoch */
  t: number;
  name: string;
  payload: Record<string, unknown>;
}

export interface Sink {
  write(batch: TelemetryRecord[]): void | Promise<void>;
}

/** The event names the prototype must emit (TZ §6). Used by checks and the export header. */
export const REQUIRED_EVENTS = [
  'session_start',
  'session_end',
  'run_start',
  'run_end',
  'place',
  'strike',
  'cascade',
  'journal_open',
  'rewind',
  'chain_highlight',
  'run_restart',
  'survey',
] as const;

const STORAGE_PREFIX = 'fm.telemetry.';

export function newSessionId(): string {
  const r = Math.random().toString(36).slice(2, 8);
  return `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${r}`;
}

export class LocalStorageSink implements Sink {
  constructor(private readonly sessionId: string) {}
  write(batch: TelemetryRecord[]): void {
    try {
      const key = STORAGE_PREFIX + this.sessionId;
      const prev = JSON.parse(localStorage.getItem(key) ?? '[]') as TelemetryRecord[];
      localStorage.setItem(key, JSON.stringify([...prev, ...batch]));
    } catch {
      /* storage unavailable (private mode, quota) — memory copy still exists */
    }
  }
}

/** POSTs batches as JSON. Only constructed when an endpoint is configured. */
export class HttpSink implements Sink {
  constructor(private readonly url: string) {}
  async write(batch: TelemetryRecord[]): Promise<void> {
    try {
      await fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch), keepalive: true });
    } catch {
      /* offline: the local copy is the source of truth */
    }
  }
}

export class Telemetry {
  readonly sessionId: string;
  private seq = 0;
  private buffer: TelemetryRecord[] = [];
  private readonly all: TelemetryRecord[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly sinks: Sink[],
    opts: { sessionId?: string; batchMs?: number } = {},
  ) {
    this.sessionId = opts.sessionId ?? newSessionId();
    this.batchMs = opts.batchMs ?? 2000;
  }

  private readonly batchMs: number;

  track(name: string, payload: Record<string, unknown> = {}): void {
    const rec: TelemetryRecord = { sessionId: this.sessionId, seq: this.seq++, t: Date.now(), name, payload };
    this.buffer.push(rec);
    this.all.push(rec);
    if (name === 'session_end' || name === 'survey' || name.startsWith('run_')) this.flush();
    else if (!this.timer) this.timer = setTimeout(() => this.flush(), this.batchMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.buffer.length) return;
    const batch = this.buffer;
    this.buffer = [];
    for (const s of this.sinks) void s.write(batch);
  }

  /** Resume: take earlier records of this session (already in the sinks) into the export. */
  restore(records: TelemetryRecord[]): void {
    this.all.unshift(...records);
    this.seq = Math.max(this.seq, ...records.map((r) => r.seq + 1));
  }

  records(): readonly TelemetryRecord[] {
    return this.all;
  }

  /** Full session export for the tester to send back. */
  exportJson(meta: Record<string, unknown> = {}): string {
    this.flush();
    const seen = new Set(this.all.map((r) => r.name));
    return JSON.stringify(
      {
        game: 'FORCE MAJEURE gray prototype',
        sessionId: this.sessionId,
        exportedAt: new Date().toISOString(),
        meta,
        missingRequiredEvents: REQUIRED_EVENTS.filter((e) => !seen.has(e)),
        events: this.all,
      },
      null,
      2,
    );
  }
}

/** All sessions stored in this browser (author's local analysis). */
export function storedSessions(): Record<string, TelemetryRecord[]> {
  const out: Record<string, TelemetryRecord[]> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) out[k.slice(STORAGE_PREFIX.length)] = JSON.parse(localStorage.getItem(k) ?? '[]');
    }
  } catch {
    /* ignore */
  }
  return out;
}

export * from './survey';
