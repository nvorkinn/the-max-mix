// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseJournal, readHealthReport, reportedFile } from './health-report.ts';
import type { HealthSources } from './health-report.ts';

const AT = Date.parse('2026-12-05T04:40:00Z');

/** One `journalctl --output=json` line. */
function entry(minutes: number, priority: number, message: unknown, unit = 'kiosk-update-nightly.service'): string {
  return JSON.stringify({
    __REALTIME_TIMESTAMP: String((Date.parse('2026-12-05T04:30:00Z') + minutes * 60_000) * 1000),
    PRIORITY: String(priority),
    MESSAGE: message,
    _SYSTEMD_UNIT: unit
  });
}

describe('parseJournal', () => {
  it('reads each entry at its time and level, and skips what is not a text line', () => {
    const text = [
      entry(0, 6, 'Checking the beta channel'),
      entry(1, 7, 'pointer: v1.0.1+bbb'),
      entry(2, 4, 'Going back to the previous version; v1.0.1+bbb is not installed again.', 'kiosk-health.service'),
      entry(3, 3, '  The download broke off.  '),
      entry(4, 2, 'Out of space'),
      entry(5, 6, [104, 105]),
      entry(6, 6, ' '.repeat(3)),
      'not json',
      ''
    ].join('\n');
    expect(parseJournal(text)).toEqual([
      {
        at: '2026-12-05T04:30:00.000Z',
        level: 'info',
        _msg: 'Checking the beta channel',
        unit: 'kiosk-update-nightly.service'
      },
      {
        at: '2026-12-05T04:31:00.000Z',
        level: 'debug',
        _msg: 'pointer: v1.0.1+bbb',
        unit: 'kiosk-update-nightly.service'
      },
      {
        at: '2026-12-05T04:32:00.000Z',
        level: 'warn',
        _msg: 'Going back to the previous version; v1.0.1+bbb is not installed again.',
        unit: 'kiosk-health.service'
      },
      {
        at: '2026-12-05T04:33:00.000Z',
        level: 'error',
        _msg: 'The download broke off.',
        unit: 'kiosk-update-nightly.service'
      },
      { at: '2026-12-05T04:34:00.000Z', level: 'fatal', _msg: 'Out of space', unit: 'kiosk-update-nightly.service' }
    ]);
  });
});

/** The report's sources, as set, and the journal's time spans asked for. */
function sources(overrides: Partial<HealthSources> = {}) {
  const asked: [number, number][] = [];
  const all: HealthSources = {
    history: () =>
      Promise.resolve({ running: 'v1.0.0+aaa', nightly: { at: AT, result: 'rolled_back', version: 'v1.0.1+bbb' } }),
    journal: (since, until) => {
      asked.push([since, until]);
      return Promise.resolve(entry(9, 4, 'v1.0.1+bbb did not start properly', 'kiosk-health.service'));
    },
    reported: () => Promise.resolve(null),
    ...overrides
  };
  return { all, asked };
}

describe('readHealthReport', () => {
  it('carries a failed update not reported yet, with its run’s journal lines', async () => {
    const { all, asked } = sources();
    await expect(readHealthReport(all)).resolves.toEqual({
      version: 'v1.0.0+aaa',
      update_failure: {
        at: '2026-12-05T04:40:00.000Z',
        version: 'v1.0.1+bbb',
        result: 'rolled_back',
        logs: [
          {
            at: '2026-12-05T04:39:00.000Z',
            level: 'warn',
            _msg: 'v1.0.1+bbb did not start properly',
            unit: 'kiosk-health.service'
          }
        ]
      }
    });
    // From half an hour before the failure, to a little after it.
    expect(asked).toEqual([[AT - 30 * 60_000, AT + 2 * 60_000]]);
  });

  it('is just the version once the failure was reported, after a run that went well, or before any', async () => {
    const reported = sources({ reported: () => Promise.resolve('2026-12-05T04:40:00.000Z') });
    await expect(readHealthReport(reported.all)).resolves.toEqual({ version: 'v1.0.0+aaa', update_failure: null });
    expect(reported.asked).toEqual([]);
    const fine = sources({
      history: () => Promise.resolve({ running: 'v1.0.1+bbb', nightly: { at: AT, result: 'installed' } })
    });
    await expect(readHealthReport(fine.all)).resolves.toEqual({ version: 'v1.0.1+bbb', update_failure: null });
    const none = sources({ history: () => Promise.resolve({ running: null, nightly: null }) });
    await expect(readHealthReport(none.all)).resolves.toEqual({ version: 'unknown', update_failure: null });
  });

  it('reports a failure with no version and no lines when the journal cannot be read', async () => {
    const { all } = sources({
      history: () => Promise.resolve({ running: 'v1.0.0+aaa', nightly: { at: AT, result: 'failed' } }),
      journal: () => Promise.reject(new Error('journalctl: not found'))
    });
    await expect(readHealthReport(all)).resolves.toEqual({
      version: 'v1.0.0+aaa',
      update_failure: { at: '2026-12-05T04:40:00.000Z', version: null, result: 'failed', logs: [] }
    });
  });
});

describe('reportedFile', () => {
  let folder: string | undefined;
  afterEach(async () => {
    if (folder) await rm(folder, { recursive: true, force: true });
  });

  it('keeps the time reported across restarts, and has none before the first', async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'health-'));
    const file = path.join(folder, 'the-max-mix', 'health-reported');
    await expect(reportedFile(file).read()).resolves.toBeNull();
    await reportedFile(file).write('2026-12-05T04:40:00.000Z');
    await expect(reportedFile(file).read()).resolves.toBe('2026-12-05T04:40:00.000Z');
  });
});
