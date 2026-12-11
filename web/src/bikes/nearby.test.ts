// cspell:ignore Birkelunden Bysykkel nord Olaf Ryes Schous Sofienbergparken
import type { BikeStation, StoredBikes } from 'countdown-api';
import { describe, expect, it } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import {
  bikesWithin,
  docklessSummary,
  hasAnything,
  nearestRentable,
  rentableCount,
  stationLevel,
  walkingMinutes
} from './nearby';

const stored = (key: string): StoredBikes => {
  const position = fixture.positions.find(entry => entry.key === key);
  if (!position) throw new Error(`no ${key} in bikes.json`);
  return position.value as StoredBikes;
};
const midtown = stored('v1:bikes:40.7580,-73.9855');
const oslo = stored('v1:bikes:59.9227,10.7586');
const london = stored('v1:bikes:51.4893,-0.0997');

const station = (available: Partial<BikeStation['available']>, renting = true, returning = true): BikeStation => ({
  system_id: 'lyft_nyc',
  id: 'a',
  name: 'A',
  latitude: 0,
  longitude: 0,
  distance: 100,
  capacity: null,
  available: { bike: 0, ebike: 0, scooter: 0, cargo_bike: 0, moped: 0, other: 0, ...available },
  docks_available: null,
  renting,
  returning,
  reported_at: null
});

describe('walkingMinutes', () => {
  it('is the distance at 80 metres a minute, rounded up, and a minute at least', () => {
    expect(walkingMinutes(80)).toBe(1);
    expect(walkingMinutes(81)).toBe(2);
    expect(walkingMinutes(400)).toBe(5);
    expect(walkingMinutes(401)).toBe(6);
    expect(walkingMinutes(0)).toBe(1);
  });
});

describe('stationLevel', () => {
  it('is plenty from 4 to rent, a few from 1 to 3, and empty with none', () => {
    expect(stationLevel(station({ bike: 4 }))).toBe('plenty');
    expect(stationLevel(station({ bike: 2, ebike: 1 }))).toBe('few');
    expect(stationLevel(station({ ebike: 1 }))).toBe('few');
    expect(stationLevel(station({}))).toBe('empty');
  });

  it('is closed when it neither rents nor takes back, and empty when it only takes back', () => {
    expect(stationLevel(station({ bike: 4 }, false, false))).toBe('closed');
    expect(stationLevel(station({ bike: 4 }, false, true))).toBe('empty');
    // Full, with nowhere to return to, but still renting: its count decides.
    expect(stationLevel(station({ bike: 3 }, true, false))).toBe('few');
  });

  it('counts every kind a station has to rent', () => {
    expect(rentableCount(station({ bike: 1, ebike: 1, scooter: 1, cargo_bike: 1 }))).toBe(4);
  });
});

describe('the bikes card', () => {
  it("counts Midtown's docked bikes within a 5-minute walk: 8, 1 and 16, not the station 6 minutes away", () => {
    expect(bikesWithin(midtown, 5)).toBe(25);
  });

  it('counts only stations that are renting', () => {
    // Olaf Ryes plass (7) and Birkelunden (2); Sofienbergparken nord is shut for the night.
    expect(bikesWithin(oslo, 5)).toBe(9);
  });

  it('lists the three nearest stations with something to rent', () => {
    expect(nearestRentable(midtown, 3).map(item => item.name)).toEqual([
      'W 45 St & 8 Ave',
      'Broadway & W 41 St',
      'W 43 St & 6 Ave'
    ]);
    // Schous plass is empty and Sofienbergparken nord closed.
    expect(nearestRentable(oslo, 3).map(item => item.name)).toEqual(['Olaf Ryes plass', 'Birkelunden']);
  });

  it('sums the dockless vehicles by kind, with the walk to the farthest', () => {
    expect(docklessSummary(midtown)).toEqual({ counts: [{ kind: 'ebike', count: 3 }], minutes: 4 });
    expect(docklessSummary(oslo)).toEqual({
      counts: [
        { kind: 'scooter', count: 3 },
        { kind: 'ebike', count: 1 }
      ],
      minutes: 4
    });
    expect(docklessSummary(london)).toBeNull();
  });

  it('shows where there is any station or vehicle, and not where there is nothing', () => {
    expect(hasAnything(midtown)).toBe(true);
    expect(hasAnything(oslo)).toBe(true);
    expect(hasAnything(london)).toBe(false);
  });
});
