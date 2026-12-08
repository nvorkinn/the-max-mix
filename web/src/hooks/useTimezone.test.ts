import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KIOSK_SERVICE } from '../utils/kioskService';
import { setKioskTimezone } from './useTimezone';

const fetchMock = vi.fn<typeof fetch>();
const kioskAnswers = (status: number) => fetchMock.mockResolvedValue(new Response(null, { status }));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('setKioskTimezone', () => {
  it('asks the kiosk for the zone, and says a new one restarts the session', async () => {
    kioskAnswers(202);
    expect(await setKioskTimezone('America/New_York')).toBe('restarting');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${KIOSK_SERVICE}/clock/timezone`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ timezone: 'America/New_York' });
  });

  it('says the zone is set when the Pi was on it already', async () => {
    kioskAnswers(204);
    expect(await setKioskTimezone('Europe/London')).toBe('set');
  });

  it('says it failed when the kiosk refuses the zone or does not answer, as off the Pi', async () => {
    kioskAnswers(422);
    expect(await setKioskTimezone('Mars/Olympus_Mons')).toBe('failed');
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await setKioskTimezone('America/New_York')).toBe('failed');
  });
});
