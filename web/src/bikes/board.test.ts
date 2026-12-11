// cspell:ignore Birkelunden Olaf Ryes
import type { StoredBikes } from 'countdown-api';
import { describe, expect, it } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { BIKES_STALE_MS, bikesBoard } from './board';
import { metresFrom } from './nearby';

const [midtown, oslo, london] = fixture.positions.map(position => position.value as StoredBikes);
if (!midtown || !oslo || !london) throw new Error('bikes.json has changed');
const fetched = (bikes: StoredBikes) => new Date(Date.parse(bikes.fetched_at) + 60_000);

describe('the bikes card from what the server stored', () => {
  it("heads Midtown's card with 25 bikes and lists its three nearest stations with something to rent", () => {
    const board = bikesBoard(midtown, fetched(midtown));
    expect(board?.id).toBe('bikes');
    expect(board?.nearby).toBe(25);
    expect(board?.stations.map(({ name, count, level }) => ({ name, count, level }))).toEqual([
      { name: 'W 45 St & 8 Ave', count: 8, level: 'plenty' },
      { name: 'Broadway & W 41 St', count: 1, level: 'few' },
      { name: 'W 43 St & 6 Ave', count: 16, level: 'plenty' }
    ]);
    expect(board?.vehicles).toHaveLength(3);
    expect(board?.dockless).toEqual({ counts: [{ kind: 'ebike', count: 3 }], minutes: 4 });
    expect(board?.stale).toBe(false);
  });

  it("gives Oslo's card its two stations renting and its scooters and e-bike", () => {
    const board = bikesBoard(oslo, fetched(oslo));
    expect(board?.nearby).toBe(9);
    expect(board?.stations.map(station => station.name)).toEqual(['Olaf Ryes plass', 'Birkelunden']);
    expect(board?.dockless?.counts).toEqual([
      { kind: 'scooter', count: 3 },
      { kind: 'ebike', count: 1 }
    ]);
  });

  it('has no card where there is nothing near', () => {
    expect(bikesBoard(london, fetched(london))).toBeNull();
  });

  it('places each station east and north of home, about as far as the provider measured it', () => {
    // The examples' distances are made up to within a percent; a pin on the mini map is some 30 metres wide.
    for (const bikes of [midtown, oslo]) {
      for (const station of bikes.stations) {
        const { east, north } = metresFrom(bikes.position, station.latitude, station.longitude);
        expect(Math.abs(Math.hypot(east, north) - station.distance)).toBeLessThanOrEqual(station.distance / 100 + 1);
      }
    }
  });

  it('is stale once older than the provider keeps it', () => {
    const at = (ms: number) => new Date(Date.parse(midtown.fetched_at) + ms);
    expect(bikesBoard(midtown, at(BIKES_STALE_MS))?.stale).toBe(false);
    expect(bikesBoard(midtown, at(BIKES_STALE_MS + 1))?.stale).toBe(true);
  });
});
