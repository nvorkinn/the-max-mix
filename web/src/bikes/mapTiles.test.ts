import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubRuntimeConfig } from '../config/runtimeConfig';
import * as registration from '../countdown/registration';
import { bikeMapTiles, sameTiles } from './mapTiles';

beforeEach(() => {
  stubRuntimeConfig('countdownApi', 'https://api.countdown.build');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('bikeMapTiles', () => {
  it("reads the kiosk's map extract from countdown-server with the device secret", () => {
    vi.spyOn(registration, 'deviceCredentials').mockReturnValue({ deviceId: 'device-1', secret: 'device-secret' });

    const tiles = bikeMapTiles();

    expect(tiles?.url).toBe('https://api.countdown.build/api/devices/bikes/map');
    expect(tiles?.headers.get('Authorization')).toBe('Bearer device-secret');
  });

  it('has no map before the kiosk is registered', () => {
    vi.spyOn(registration, 'deviceCredentials').mockReturnValue(null);

    expect(bikeMapTiles()).toBeNull();
  });

  it('reads a local extract, or none, in a build that mocks the server', () => {
    vi.spyOn(registration, 'deviceCredentials').mockReturnValue({ deviceId: 'device-1', secret: 'device-secret' });
    vi.stubEnv('VITE_COUNTDOWN_CONFIG', 'mock');
    vi.stubEnv('VITE_BIKE_MAP_TILES', '/map/oslo.pmtiles');

    expect(bikeMapTiles()?.url).toBe('/map/oslo.pmtiles');
    expect(bikeMapTiles()?.headers.has('Authorization')).toBe(false);

    vi.stubEnv('VITE_BIKE_MAP_TILES', '');
    expect(bikeMapTiles()).toBeNull();
  });
});

describe('sameTiles', () => {
  const tiles = (url: string, secret: string) => ({ url, headers: new Headers({ Authorization: `Bearer ${secret}` }) });

  it('takes two lookups of the same extract with the same secret as one, so the map is kept', () => {
    expect(sameTiles(tiles('https://a/map', 's1'), tiles('https://a/map', 's1'))).toBe(true);
    expect(sameTiles(null, null)).toBe(true);
  });

  it('tells apart another extract, another secret, and none', () => {
    expect(sameTiles(tiles('https://a/map', 's1'), tiles('https://b/map', 's1'))).toBe(false);
    expect(sameTiles(tiles('https://a/map', 's1'), tiles('https://a/map', 's2'))).toBe(false);
    expect(sameTiles(tiles('https://a/map', 's1'), null)).toBe(false);
  });
});
