import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAP_WORKER_URL } from '../../bikes/mapWorker';
import BikesMap from './BikesMap';

const calls = vi.hoisted((): string[] => []);

vi.mock('maplibre-gl', () => ({
  addProtocol: () => {
    calls.push('addProtocol');
  },
  setWorkerUrl: (url: string) => {
    calls.push(`setWorkerUrl ${url}`);
  },
  Map: function MapLibreMap() {
    calls.push('Map');
    return { on: vi.fn(), jumpTo: vi.fn(), remove: vi.fn() };
  }
}));

vi.mock('pmtiles', () => ({
  Protocol: function Protocol() {
    return { add: vi.fn(), tile: vi.fn() };
  },
  PMTiles: vi.fn(),
  FetchSource: vi.fn()
}));

const TILES = { url: 'https://api.countdown.build/api/devices/bikes/map', headers: new Headers() };
const HOME = { latitude: 40.7597, longitude: -73.9918 };

describe("the Bikes tab's map", () => {
  it('tells MapLibre where its worker is before it draws, once for the page', () => {
    const first = render(<BikesMap tiles={TILES} home={HOME} zoom={15} padding={{ left: 0, top: 0 }} />);
    first.unmount();
    render(<BikesMap tiles={TILES} home={HOME} zoom={16} padding={{ left: 0, top: 0 }} />);
    expect(calls).toEqual([`setWorkerUrl ${MAP_WORKER_URL}`, 'addProtocol', 'Map', 'Map']);
  });

  it("points MapLibre at its own worker file, which the build copies into the app's assets", () => {
    expect(MAP_WORKER_URL).toMatch(/\/maplibre-gl-worker\.mjs$/);
  });
});
