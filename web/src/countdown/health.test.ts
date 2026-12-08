import type { KioskHealthReport } from 'countdown-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/kiosk_health.json';
import touchscreen from '../../../vendor/countdown-api/src/countdown_api/fixtures/touchscreen.json';
import { KIOSK_SERVICE } from '../utils/kioskService';
import { stubRuntimeConfig } from '../config/runtimeConfig';
import { FIRST_REPORT_MS, REPORT_MS, sendHealthReport, startHealthReports } from './health';
import * as registration from './registration';

const API = 'https://countdown.build';
const SECRET = touchscreen.registration.secret;
/** The contract's example report, a failed update: what the Pi's service answers, and the app sends as it is. */
const REPORT = fixture.report as KioskHealthReport;
/** A report with no failure: just a ping. */
const PING: KioskHealthReport = { version: REPORT.version, update_failure: null };

type Answer = Error | { status: number; body?: unknown };

/** Answers the page's requests: the Pi's report, countdown-server's reportHealth and the Pi's ack, as set. */
function answer(answers: { pi?: Answer; server?: Answer } = {}) {
  const fetch = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>(input => {
    const url = input instanceof Request ? input.url : String(input);
    let given: Answer = { status: 204 };
    if (url === `${KIOSK_SERVICE}/health/report`) given = answers.pi ?? { status: 200, body: REPORT };
    else if (url === `${API}/api/devices/health`) given = answers.server ?? { status: 204 };
    if (given instanceof Error) return Promise.reject(given);
    const body = given.body === undefined ? null : JSON.stringify(given.body);
    return Promise.resolve(new Response(body, { status: given.status }));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const requests = (fetch: ReturnType<typeof answer>) =>
  fetch.mock.calls.map(([input, init]) => new Request(input, init));

function register() {
  vi.spyOn(registration, 'deviceCredentials').mockReturnValue({ deviceId: touchscreen.device_id, secret: SECRET });
}

beforeEach(() => {
  stubRuntimeConfig('countdownApi', API);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sendHealthReport', () => {
  it("sends the Pi's report with the device secret, as the contract's example, then tells the Pi the failure went", async () => {
    register();
    const fetch = answer();

    await expect(sendHealthReport()).resolves.toBe(true);

    const [read, report, ack] = requests(fetch);
    expect(read?.url).toBe(`${KIOSK_SERVICE}/health/report`);
    expect(report?.url).toBe(`${API}/api/devices/health`);
    expect(report?.method).toBe('POST');
    expect(report?.headers.get('Authorization')).toBe(`Bearer ${SECRET}`);
    await expect(report?.json()).resolves.toEqual(fixture.report);
    expect(ack?.url).toBe(`${KIOSK_SERVICE}/health/report/ack`);
    await expect(ack?.json()).resolves.toEqual({ at: REPORT.update_failure?.at });
  });

  it('sends a ping with no failure, and has nothing to tell the Pi', async () => {
    register();
    const fetch = answer({ pi: { status: 200, body: PING } });

    await expect(sendHealthReport()).resolves.toBe(true);

    const [, report, ...rest] = requests(fetch);
    await expect(report?.json()).resolves.toEqual(PING);
    expect(rest).toEqual([]);
  });

  it('keeps the failure on the Pi when countdown-server does not take the report', async () => {
    register();
    const refused = answer({ server: { status: 503 } });
    await expect(sendHealthReport()).resolves.toBe(false);
    const unreachable = answer({ server: new TypeError('Failed to fetch') });
    await expect(sendHealthReport()).resolves.toBe(false);
    for (const fetch of [refused, unreachable]) {
      expect(requests(fetch).map(request => request.url)).toEqual([
        `${KIOSK_SERVICE}/health/report`,
        `${API}/api/devices/health`
      ]);
    }
  });

  it('sends nothing off the Pi, unregistered, or from a service with no report', async () => {
    let fetch = answer();
    await expect(sendHealthReport()).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();

    register();
    const unreachable = answer({ pi: new TypeError('Failed to fetch') });
    await expect(sendHealthReport()).resolves.toBe(false);
    const tooOld = answer({ pi: { status: 404 } });
    await expect(sendHealthReport()).resolves.toBe(false);
    const odd = answer({ pi: { status: 200, body: { report: {}, cursor: 1 } } });
    await expect(sendHealthReport()).resolves.toBe(false);
    for (const asked of [unreachable, tooOld, odd]) {
      expect(requests(asked).map(request => request.url)).toEqual([`${KIOSK_SERVICE}/health/report`]);
    }

    vi.stubEnv('VITE_COUNTDOWN_CONFIG', 'mock');
    fetch = answer();
    await expect(sendHealthReport()).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('startHealthReports', () => {
  const reportsSent = (fetch: ReturnType<typeof answer>) =>
    requests(fetch).filter(request => request.url === `${API}/api/devices/health`).length;

  it('reports a minute after the start, then every 15 minutes, until stopped', async () => {
    vi.useFakeTimers();
    register();
    const fetch = answer();
    const stop = startHealthReports();

    await vi.advanceTimersByTimeAsync(FIRST_REPORT_MS - 1);
    expect(reportsSent(fetch)).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(reportsSent(fetch)).toBe(1);
    await vi.advanceTimersByTimeAsync(REPORT_MS);
    expect(reportsSent(fetch)).toBe(2);

    stop();
    await vi.advanceTimersByTimeAsync(3 * REPORT_MS);
    expect(reportsSent(fetch)).toBe(2);
  });

  it('carries on after a report that failed', async () => {
    vi.useFakeTimers();
    register();
    const fetch = answer({ server: { status: 502 } });
    const stop = startHealthReports();
    await vi.advanceTimersByTimeAsync(FIRST_REPORT_MS + REPORT_MS);
    expect(reportsSent(fetch)).toBe(2);
    // The Pi was not told: the failure waits there for the next.
    expect(requests(fetch).some(request => request.url.endsWith('/health/report/ack'))).toBe(false);
    stop();
  });
});
