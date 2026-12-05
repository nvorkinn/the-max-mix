// The Pi's part of the kiosk's health report (countdown-api's KioskHealthReport, POST /api/devices/health), which the
// app reads from GET /health/report, adds Spotify's state to and sends with the device secret (web/src/countdown/
// health.ts). Nothing leaves the Pi from here: the app holds the secret.
//
// The events are this service's own warnings and errors (console.warn and console.error, as journal.ts writes them)
// and the app's from POST /log, kept in a small buffer until the app says the report that carried them was taken
// (POST /health/report/ack), so a report that did not get through loses nothing. When more come than it keeps, the
// oldest go, and the next report says how many.
import { execFile } from 'node:child_process';
import { readFile, statfs } from 'node:fs/promises';
import { uptime } from 'node:os';
import { format } from 'node:util';
import type { UpdateHistory } from './image-update.ts';
import type { LightsPhase } from './lights.ts';

/** How many events are kept: the contract's maxItems. */
const MAX_EVENTS = 200;
/** A longer line is cut. */
const MAX_MESSAGE = 2000;
/** This service's unit, on its own lines; the app's lines carry none. */
export const UNIT = 'kiosk-server.service';
const SYSTEMCTL = '/usr/bin/systemctl';
const MEMINFO = '/proc/meminfo';
/** The image's data partition, which the updates, the apps and the people's data share. */
const DATA = '/data';

/** A warning or error, as KioskEvent has it. */
interface HealthEvent {
  /** When it was logged, as an ISO date. */
  at: string;
  level: 'warn' | 'error';
  _msg: string;
  unit?: string;
}

/** A connection's state, as KioskConnectionState has it. */
type ConnectionState = 'connected' | 'disconnected' | 'off';

/** The report but for Spotify's state, which the app adds; `cursor` is what POST /health/report/ack takes. */
export interface PiHealthReport {
  versions: { running: string; installed: string | null; latest: string | null; failed: string[] };
  nightly: { at: string; result: string } | null;
  restarts: { kiosk_server: number; watchdog: number };
  connections: { home_assistant: ConnectionState };
  uptime_s: number;
  memory_available_bytes: number;
  memory_total_bytes: number;
  data_free_bytes: number;
  events: HealthEvent[];
}

export class EventBuffer {
  readonly #capacity: number;
  readonly #now: () => number;
  #events: { id: number; event: HealthEvent }[] = [];
  #nextId = 1;
  #dropped = 0;
  #lastDroppedId = 0;

  constructor(capacity = MAX_EVENTS, now: () => number = Date.now) {
    this.#capacity = capacity;
    this.#now = now;
  }

  /** Keeps a line (the first MAX_MESSAGE characters; an empty one is not kept), dropping the oldest when full. */
  add(level: HealthEvent['level'], message: string, unit?: string): void {
    const text = message.trim().slice(0, MAX_MESSAGE);
    if (!text) return;
    const event: HealthEvent = { at: new Date(this.#now()).toISOString(), level, _msg: text };
    if (unit) event.unit = unit;
    this.#events.push({ id: this.#nextId++, event });
    // One place is left for the line that says how many were dropped.
    while (this.#events.length > this.#capacity - 1) {
      const dropped = this.#events.shift();
      this.#dropped += 1;
      this.#lastDroppedId = dropped?.id ?? this.#lastDroppedId;
    }
  }

  /** The events kept, oldest first, after a line saying how many were dropped if any were; and the cursor to ack. */
  read(): { events: HealthEvent[]; cursor: number } {
    const events = this.#events.map(({ event }) => event);
    const first = events[0];
    if (this.#dropped > 0) {
      events.unshift({
        at: first?.at ?? new Date(this.#now()).toISOString(),
        level: 'warn',
        _msg: `${this.#dropped} earlier warnings and errors were dropped: more came than the kiosk keeps`,
        unit: UNIT
      });
    }
    return { events, cursor: this.#events.at(-1)?.id ?? this.#lastDroppedId };
  }

  /** The report read up to `cursor` was taken: its events go. Ones logged since stay for the next. */
  ack(cursor: number): void {
    this.#events = this.#events.filter(({ id }) => id > cursor);
    // Dropping goes oldest first, so the read that gave this cursor counted every one dropped up to it, or carried it.
    if (this.#lastDroppedId <= cursor) this.#dropped = 0;
  }
}

/**
 * Keeps every console.warn and console.error of this process in `buffer` as well, with `unit`. Call it after
 * useJournalPriorities, so the journal still gets them at their priority. Returns the functions as they were, for a
 * line that goes into the buffer another way (the app's own, with no unit).
 */
export function recordConsole(
  buffer: EventBuffer,
  unit: string,
  target: Pick<Console, 'warn' | 'error'> = console
): Pick<Console, 'warn' | 'error'> {
  const original = { warn: target.warn.bind(target), error: target.error.bind(target) };
  target.warn = (...args: unknown[]) => {
    original.warn(...args);
    buffer.add('warn', format(...args), unit);
  };
  target.error = (...args: unknown[]) => {
    original.error(...args);
    buffer.add('error', format(...args), unit);
  };
  return original;
}

/** MemAvailable and MemTotal from /proc/meminfo, in bytes; null when either is missing. */
export function parseMeminfo(text: string): { available: number; total: number } | null {
  const kib = (key: string) => {
    const line = text.split('\n').find(candidate => candidate.startsWith(`${key}:`));
    const match = line === undefined ? null : /^\w+:\s+(\d+) kB$/.exec(line.trim());
    return match?.[1] === undefined ? null : Number(match[1]) * 1024;
  };
  const available = kib('MemAvailable');
  const total = kib('MemTotal');
  return available === null || total === null ? null : { available, total };
}

/** Home Assistant's state for the report: off with no lights, connected when ready, else disconnected. */
export function homeAssistantState(phase: LightsPhase): ConnectionState {
  if (phase === 'off') return 'off';
  return phase === 'ready' ? 'connected' : 'disconnected';
}

/** What the report is made from; tests pass fakes. */
export interface HealthSources {
  history: () => Promise<UpdateHistory>;
  /** How often systemd restarted this service (NRestarts). */
  serviceRestarts: () => Promise<number>;
  /** How often the watchdog stopped Chromium. */
  watchdogRestarts: () => number;
  lights: () => LightsPhase;
  /** Seconds since the Pi started. */
  uptime: () => number;
  /** /proc/meminfo's text. */
  meminfo: () => Promise<string>;
  /** Bytes free on /data. */
  dataFree: () => Promise<number>;
  events: EventBuffer;
}

/** What `promise` resolves with, or `fallback` when it rejects. */
async function orElse<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

const wholeOrZero = (value: number) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** The Pi's part of the report, and the cursor of the events in it. Anything that cannot be read counts as 0. */
export async function readHealthReport(sources: HealthSources): Promise<{ report: PiHealthReport; cursor: number }> {
  const [history, restarts, meminfo, dataFree] = await Promise.all([
    sources.history(),
    orElse(sources.serviceRestarts(), 0),
    orElse(sources.meminfo(), ''),
    orElse(sources.dataFree(), 0)
  ]);
  const memory = parseMeminfo(meminfo);
  const { events, cursor } = sources.events.read();
  return {
    report: {
      versions: {
        running: history.running ?? 'unknown',
        installed: history.installed,
        latest: history.latest,
        failed: history.failed
      },
      nightly: history.nightly && {
        at: new Date(history.nightly.at).toISOString(),
        result: history.nightly.result
      },
      restarts: { kiosk_server: wholeOrZero(restarts), watchdog: wholeOrZero(sources.watchdogRestarts()) },
      connections: { home_assistant: homeAssistantState(sources.lights()) },
      uptime_s: wholeOrZero(sources.uptime()),
      memory_available_bytes: wholeOrZero(memory?.available ?? 0),
      memory_total_bytes: wholeOrZero(memory?.total ?? 0),
      data_free_bytes: wholeOrZero(dataFree),
      events
    },
    cursor
  };
}

/** This service's NRestarts, from its own user manager. */
function serviceRestarts(): Promise<number> {
  return new Promise((resolve, reject) => {
    execFile(
      SYSTEMCTL,
      ['--user', 'show', UNIT, '--property=NRestarts', '--value'],
      { timeout: 5000 },
      (error, stdout) => {
        if (error) reject(new Error(error.message, { cause: error }));
        else resolve(Number(stdout.trim()));
      }
    );
  });
}

/** The Pi's own sources, for kiosk-server. */
export function piSources(): Pick<HealthSources, 'serviceRestarts' | 'uptime' | 'meminfo' | 'dataFree'> {
  return {
    serviceRestarts,
    uptime,
    meminfo: () => readFile(MEMINFO, 'utf8'),
    dataFree: async () => {
      const stats = await statfs(DATA);
      return stats.bavail * stats.bsize;
    }
  };
}
