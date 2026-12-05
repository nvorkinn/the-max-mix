// @vitest-environment node
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EventBuffer,
  homeAssistantState,
  journalCursorFile,
  parseJournal,
  parseMeminfo,
  readHealthReport,
  recordConsole,
  UNIT
} from './health-report.ts';
import type { HealthSources } from './health-report.ts';

const AT = Date.parse('2026-12-05T04:30:00Z');
const MEMINFO = 'MemTotal:        3993600 kB\nMemFree:          100000 kB\nMemAvailable:    1258291 kB\n';

describe('EventBuffer', () => {
  it('keeps lines until a report that carried them is taken, and the ones logged since for the next', () => {
    const buffer = new EventBuffer(200, () => AT);
    buffer.add('warn', 'Not healthy: no heartbeat', UNIT);
    buffer.add('error', 'app error (page): TypeError: x is undefined');
    buffer.add('warn', ' '.repeat(3));
    const first = buffer.read();
    expect(first.events).toEqual([
      { at: '2026-12-05T04:30:00.000Z', level: 'warn', _msg: 'Not healthy: no heartbeat', unit: UNIT },
      { at: '2026-12-05T04:30:00.000Z', level: 'error', _msg: 'app error (page): TypeError: x is undefined' }
    ]);
    buffer.add('warn', 'Bluetooth: could not turn the adapter on', UNIT);
    // A report that did not get through is not confirmed: its lines come again.
    expect(buffer.read().events).toHaveLength(3);
    buffer.ack(first.cursor);
    expect(buffer.read().events.map(event => event._msg)).toEqual(['Bluetooth: could not turn the adapter on']);
  });

  it('drops the oldest when full, and says how many until a report that said so is taken', () => {
    const buffer = new EventBuffer(4, () => AT);
    for (let line = 1; line <= 6; line += 1) buffer.add('warn', `line ${line}`, UNIT);
    const { events, cursor } = buffer.read();
    expect(events).toHaveLength(4);
    expect(events.map(event => event._msg)).toEqual([
      '3 earlier warnings and errors were dropped: more came than the kiosk keeps',
      'line 4',
      'line 5',
      'line 6'
    ]);
    buffer.add('error', 'line 7', UNIT);
    buffer.ack(cursor);
    expect(buffer.read().events.map(event => event._msg)).toEqual(['line 7']);
  });

  it('cuts a long line', () => {
    const buffer = new EventBuffer();
    buffer.add('error', 'x'.repeat(5000));
    expect(buffer.read().events[0]?._msg).toHaveLength(2000);
  });
});

describe('recordConsole', () => {
  it('keeps every warning and error with the unit, and still writes them', () => {
    const buffer = new EventBuffer();
    const written: string[] = [];
    const target = {
      warn: (...args: unknown[]) => {
        written.push(`warn ${args.join(' ')}`);
      },
      error: (...args: unknown[]) => {
        written.push(`error ${args.join(' ')}`);
      }
    };
    const original = recordConsole(buffer, UNIT, target);
    target.warn('Could not restart the session: %s', 'busy');
    target.error(new Error('boom').message);
    original.warn('app warn: not kept');
    expect(written).toEqual(['warn Could not restart the session: %s busy', 'error boom', 'warn app warn: not kept']);
    expect(buffer.read().events.map(({ level, _msg, unit }) => ({ level, _msg, unit }))).toEqual([
      { level: 'warn', _msg: 'Could not restart the session: busy', unit: UNIT },
      { level: 'error', _msg: 'boom', unit: UNIT }
    ]);
  });
});

describe('the Pi state', () => {
  it('reads MemAvailable and MemTotal in bytes', () => {
    expect(parseMeminfo(MEMINFO)).toEqual({ available: 1_258_291 * 1024, total: 3_993_600 * 1024 });
    expect(parseMeminfo('MemTotal: 1 kB\n')).toBeNull();
  });

  it('says whether Home Assistant is connected', () => {
    expect(homeAssistantState('off')).toBe('off');
    expect(homeAssistantState('ready')).toBe('connected');
    expect(homeAssistantState('signed-out')).toBe('disconnected');
    expect(homeAssistantState('unreachable')).toBe('disconnected');
  });
});

function sources(overrides: Partial<HealthSources> = {}): HealthSources {
  const events = new EventBuffer(200, () => AT);
  events.add('warn', 'Not healthy: no heartbeat', UNIT);
  return {
    history: () =>
      Promise.resolve({
        running: 'v2.1.0+aaa',
        installed: 'v2.2.0+bbb',
        latest: 'v2.2.0+bbb',
        failed: ['v2.0.9+ccc'],
        nightly: { at: AT, result: 'installed', version: 'v2.2.0+bbb' }
      }),
    serviceRestarts: () => Promise.resolve(2),
    watchdogRestarts: () => 1,
    lights: () => 'ready',
    uptime: () => 86_400.7,
    meminfo: () => Promise.resolve(MEMINFO),
    dataFree: () => Promise.resolve(21_474_836_480),
    events,
    systemWarnings: () => Promise.resolve({ events: [], cursor: null }),
    ...overrides
  };
}

describe('readHealthReport', () => {
  it('reports the versions, the nightly run, the restarts, the connections, the machine and the events', async () => {
    const { report, cursor } = await readHealthReport(sources());
    expect(report).toEqual({
      versions: { running: 'v2.1.0+aaa', installed: 'v2.2.0+bbb', latest: 'v2.2.0+bbb', failed: ['v2.0.9+ccc'] },
      nightly: { at: '2026-12-05T04:30:00.000Z', result: 'installed' },
      restarts: { kiosk_server: 2, watchdog: 1 },
      connections: { home_assistant: 'connected' },
      uptime_s: 86_400,
      memory_available_bytes: 1_258_291 * 1024,
      memory_total_bytes: 3_993_600 * 1024,
      data_free_bytes: 21_474_836_480,
      events: [{ at: '2026-12-05T04:30:00.000Z', level: 'warn', _msg: 'Not healthy: no heartbeat', unit: UNIT }]
    });
    expect(cursor).toBe(1);
  });

  it("adds the system services' warnings in time order, with the journal cursor to keep once the report is taken", async () => {
    const { report, cursor, journalCursor } = await readHealthReport(
      sources({
        systemWarnings: () =>
          Promise.resolve({
            events: [
              {
                at: '2026-12-05T04:29:00.000Z',
                level: 'warn',
                _msg: 'Could not update: offline',
                unit: 'kiosk-update-nightly.service'
              },
              {
                at: '2026-12-05T04:31:00.000Z',
                level: 'error',
                _msg: 'Not healthy: no heartbeat',
                unit: 'kiosk-health.service'
              }
            ],
            cursor: 's=abc;i=2'
          })
      })
    );
    expect(report.events.map(event => event.unit)).toEqual([
      'kiosk-update-nightly.service',
      UNIT,
      'kiosk-health.service'
    ]);
    expect(cursor).toBe(1);
    expect(journalCursor).toBe('s=abc;i=2');
  });

  it("reports without the system services' warnings when the journal cannot be read", async () => {
    const { report, journalCursor } = await readHealthReport(
      sources({ systemWarnings: () => Promise.reject(new Error('no journalctl')) })
    );
    expect(report.events).toHaveLength(1);
    expect(journalCursor).toBeNull();
  });

  it('counts what it cannot read as nothing, and a Pi that does not say its version as unknown', async () => {
    const { report } = await readHealthReport(
      sources({
        history: () => Promise.resolve({ running: null, installed: null, latest: null, failed: [], nightly: null }),
        serviceRestarts: () => Promise.reject(new Error('no user manager')),
        meminfo: () => Promise.reject(new Error('no /proc')),
        dataFree: () => Promise.reject(new Error('no /data'))
      })
    );
    expect(report).toMatchObject({
      versions: { running: 'unknown', installed: null, latest: null, failed: [] },
      nightly: null,
      restarts: { kiosk_server: 0 },
      memory_available_bytes: 0,
      memory_total_bytes: 0,
      data_free_bytes: 0
    });
  });
});

const line = (fields: Record<string, unknown>) => JSON.stringify(fields);

describe('the system journal', () => {
  it("reads journalctl's JSON entries as events at their level, with the last cursor", () => {
    const text = [
      line({
        __CURSOR: 's=abc;i=1',
        __REALTIME_TIMESTAMP: String(AT * 1000),
        PRIORITY: '4',
        MESSAGE: 'Going back to the previous version ',
        _SYSTEMD_UNIT: 'kiosk-update-nightly.service'
      }),
      line({ __CURSOR: 's=abc;i=2', __REALTIME_TIMESTAMP: String(AT * 1000 + 5000), PRIORITY: '3', MESSAGE: 'boom' }),
      line({ __CURSOR: 's=abc;i=3', __REALTIME_TIMESTAMP: String(AT * 1000), PRIORITY: '2', MESSAGE: [104, 105] }),
      'not json',
      ''
    ].join('\n');
    expect(parseJournal(text)).toEqual({
      events: [
        {
          at: '2026-12-05T04:30:00.000Z',
          level: 'warn',
          _msg: 'Going back to the previous version',
          unit: 'kiosk-update-nightly.service'
        },
        { at: '2026-12-05T04:30:00.005Z', level: 'error', _msg: 'boom' }
      ],
      cursor: 's=abc;i=3'
    });
    expect(parseJournal('')).toEqual({ events: [], cursor: null });
  });

  it('keeps the cursor across restarts, and has none before the first', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'health-'));
    const file = path.join(folder, 'state', 'cursor');
    const store = journalCursorFile(file);
    expect(await store.read()).toBeNull();
    await store.write('s=abc;i=2');
    expect(await store.read()).toBe('s=abc;i=2');
    expect(await readFile(file, 'utf8')).toBe('s=abc;i=2\n');
  });
});
