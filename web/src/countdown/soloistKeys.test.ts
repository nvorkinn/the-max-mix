import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/touchscreen.json';
import { soloistKeyPage, soloistKeyStatus } from './soloistKeys';

const SECRET = fixture.registration.secret;
const CLIENT = { baseUrl: 'https://countdown.build', secret: SECRET };
const SITE = 'https://app.countdown.build';

function answer(status: number, body?: unknown) {
  const fetch = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
      })
    )
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function unreachable() {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
  );
}

/**
 * The request a fetch was called with, whole but for its signal: the test environment's AbortSignal is jsdom's, which
 * Node's Request doesn't take.
 */
function requestOf(fetch: ReturnType<typeof answer>): Request {
  const [input, init] = fetch.mock.calls[0] ?? [''];
  return new Request(input, { ...init, signal: null });
}

const signal = () => new AbortController().signal;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('soloistKeyStatus', () => {
  it('says whether the kiosk has its key, asked with the device secret', async () => {
    const fetch = answer(200, fixture.soloist_key_status);
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBe('saved');
    const request = requestOf(fetch);
    expect(request.url).toBe('https://countdown.build/api/devices/soloist');
    expect(request.method).toBe('GET');
    expect(request.headers.get('Authorization')).toBe(`Bearer ${SECRET}`);
    answer(200, { saved: false });
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBe('missing');
  });

  it('cannot tell while nobody owns the kiosk, or when the server refuses or cannot be reached', async () => {
    answer(409, { error: "the device isn't paired yet" });
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBeNull();
    answer(401);
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBeNull();
    answer(200, { people: [] });
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBeNull();
    unreachable();
    await expect(soloistKeyStatus(CLIENT, signal())).resolves.toBeNull();
  });
});

describe('soloistKeyPage', () => {
  it("is the settings site's page for the kiosk's key", () => {
    expect(soloistKeyPage(SITE, fixture.device_id)).toBe(`${SITE}/device/${fixture.device_id}/soloist-key`);
  });
});
