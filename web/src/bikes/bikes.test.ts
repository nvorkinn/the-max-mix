import type { DeviceBikes } from 'countdown-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/device_bikes.json';
import { BIKES_MAX_AGE_MS, forgetBikes, mockBikes, readBikes } from './bikes';

const config = vi.hoisted(() => ({
  serverClient: vi.fn<() => { baseUrl: string; secret: string } | null>()
}));
vi.mock('../countdown/config', () => ({ serverClient: config.serverClient }));

// countdown-api's example answers: Midtown's bikes, and null for a touchscreen with no position yet.
const [midtown, unset] = (fixture as unknown as { devices: { answer: DeviceBikes }[] }).devices.map(
  device => device.answer
);
if (!unset || !midtown?.bikes) throw new Error('device_bikes.json has changed');
const FETCHED = Date.parse(midtown.bikes.fetched_at);
const NOW = new Date(FETCHED + 60_000);

const answering = (...answers: (DeviceBikes | Error | number)[]) => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const answer of answers) {
    if (answer instanceof Error) fetch.mockRejectedValueOnce(answer);
    else if (typeof answer === 'number') fetch.mockResolvedValueOnce(Response.json({}, { status: answer }));
    else fetch.mockResolvedValueOnce(Response.json(answer));
  }
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

describe("countdown-server's bikes near the kiosk", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    config.serverClient.mockReset();
    forgetBikes();
  });

  it('asks GET /api/devices/bikes with the device secret', async () => {
    config.serverClient.mockReturnValue({ baseUrl: 'https://api.countdown.build', secret: 'device-secret' });
    const fetch = answering(midtown);
    expect(await readBikes(NOW)).toEqual(midtown.bikes);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url instanceof Request ? url.url : url)).toBe('https://api.countdown.build/api/devices/bikes');
    expect(new Headers(url instanceof Request ? url.headers : init?.headers).get('Authorization')).toBe(
      'Bearer device-secret'
    );
  });

  it('gives the last answer again when a read fails, until it is too old', async () => {
    config.serverClient.mockReturnValue({ baseUrl: 'https://api.countdown.build', secret: 'device-secret' });
    answering(503, midtown, new TypeError('Failed to fetch'), 503);
    expect(await readBikes(NOW)).toBeNull();
    await readBikes(NOW);
    expect(await readBikes(NOW)).toEqual(midtown.bikes);
    expect(await readBikes(new Date(FETCHED + BIKES_MAX_AGE_MS + 1))).toBeNull();
  });

  it('gives null once the server says there is nothing, with bike share switched off or no position', async () => {
    config.serverClient.mockReturnValue({ baseUrl: 'https://api.countdown.build', secret: 'device-secret' });
    answering(midtown, unset);
    await readBikes(NOW);
    expect(await readBikes(NOW)).toBeNull();
  });

  it('reads nothing when the kiosk is not registered', async () => {
    config.serverClient.mockReturnValue(null);
    const fetch = answering();
    expect(await readBikes(NOW)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("gives a build that mocks the server Midtown's bikes, as if just fetched", async () => {
    vi.stubEnv('VITE_COUNTDOWN_CONFIG', 'mock');
    const fetch = answering();
    const now = new Date('2027-03-01T08:00:00Z');
    const bikes = await readBikes(now);
    expect(bikes?.fetched_at).toBe(now.toISOString());
    expect(bikes?.stations).toEqual(midtown.bikes?.stations);
    expect(fetch).not.toHaveBeenCalled();
    const mocked = await mockBikes(now);
    expect(mocked.position).toEqual(midtown.bikes?.position);
  });
});
