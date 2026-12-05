import type { KioskHealthReport } from 'countdown-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/kiosk_health.json';
import touchscreen from '../../../vendor/countdown-api/src/countdown_api/fixtures/touchscreen.json';
import * as auth from '../spotify/auth';
import { KIOSK_SERVICE } from '../utils/kioskService';
import { FIRST_REPORT_MS, REPORT_MS, sendHealthReport, spotifyState, startHealthReports } from './health';
import * as registration from './registration';

const API = 'https://countdown.build';
const SECRET = touchscreen.registration.secret;
/** The contract's example report, as the app sends it. */
const REPORT = fixture.report as KioskHealthReport;
/** What the Pi's service answers for it: all but Spotify's state, and the events' cursor. */
const PI_ANSWER = {
  report: { ...REPORT, connections: { home_assistant: REPORT.connections.home_assistant } },
  cursor: 12
};

type Answer = Error | { status: number; body?: unknown };

/** Answers the page's requests: the Pi's report, countdown-server's reportHealth and the Pi's ack, as set. */
function answer(answers: { pi?: Answer; server?: Answer } = {}) {
  const fetch = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>(input => {
    const url = input instanceof Request ? input.url : String(input);
    let given: Answer = { status: 204 };
    if (url === `${KIOSK_SERVICE}/health/report`) given = answers.pi ?? { status: 200, body: PI_ANSWER };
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

function spotify(state: 'connected' | 'disconnected' | 'off') {
  vi.spyOn(auth, 'isSignedIn').mockReturnValue(state !== 'off');
  vi.spyOn(auth, 'getAccessToken').mockResolvedValue(state === 'connected' ? 'token' : null);
}

beforeEach(() => {
  vi.stubEnv('VITE_COUNTDOWN_API', API);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sendHealthReport', () => {
  it("sends the Pi's report with Spotify's state and the device secret, as the contract's example, then tells the Pi", async () => {
    register();
    spotify('disconnected');
    const fetch = answer();

    await expect(sendHealthReport()).resolves.toBe(true);

    const [read, report, ack] = requests(fetch);
    expect(read?.url).toBe(`${KIOSK_SERVICE}/health/report`);
    expect(report?.url).toBe(`${API}/api/devices/health`);
    expect(report?.method).toBe('POST');
    expect(report?.headers.get('Authorization')).toBe(`Bearer ${SECRET}`);
    await expect(report?.json()).resolves.toEqual(fixture.report);
    expect(ack?.url).toBe(`${KIOSK_SERVICE}/health/report/ack`);
    await expect(ack?.json()).resolves.toEqual({ cursor: 12 });
  });

  it('keeps the events on the Pi when countdown-server does not take the report', async () => {
    register();
    spotify('off');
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
    spotify('off');
    let fetch = answer();
    await expect(sendHealthReport()).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();

    register();
    const unreachable = answer({ pi: new TypeError('Failed to fetch') });
    await expect(sendHealthReport()).resolves.toBe(false);
    const tooOld = answer({ pi: { status: 404 } });
    await expect(sendHealthReport()).resolves.toBe(false);
    const odd = answer({ pi: { status: 200, body: { cursor: 1 } } });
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

describe('spotifyState', () => {
  it('is off with nobody signed in, connected with a token, else disconnected', async () => {
    spotify('off');
    await expect(spotifyState()).resolves.toBe('off');
    spotify('connected');
    await expect(spotifyState()).resolves.toBe('connected');
    spotify('disconnected');
    await expect(spotifyState()).resolves.toBe('disconnected');
    vi.spyOn(auth, 'getAccessToken').mockRejectedValue(new Error('Spotify is down'));
    await expect(spotifyState()).resolves.toBe('disconnected');
  });
});

describe('startHealthReports', () => {
  const reportsSent = (fetch: ReturnType<typeof answer>) =>
    requests(fetch).filter(request => request.url === `${API}/api/devices/health`).length;

  it('reports a minute after the start, then every 15 minutes, until stopped', async () => {
    vi.useFakeTimers();
    register();
    spotify('connected');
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
    spotify('connected');
    const fetch = answer({ server: { status: 502 } });
    const stop = startHealthReports();
    await vi.advanceTimersByTimeAsync(FIRST_REPORT_MS + REPORT_MS);
    expect(reportsSent(fetch)).toBe(2);
    // The Pi was not told: the events wait there.
    expect(requests(fetch).some(request => request.url.endsWith('/health/report/ack'))).toBe(false);
    stop();
  });
});
