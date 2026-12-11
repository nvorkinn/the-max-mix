// cspell:ignore Birkelunden Bysykkel nord Olaf Ryes Schous Sofienbergparken
import type { StoredBikes } from 'countdown-api';
import { describe, expect, it } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { BIKES_STALE_MS } from './board';
import { bikesTab } from './tab';

const [midtown, oslo, london] = fixture.positions.map(position => position.value as StoredBikes);
if (!midtown || !oslo || !london) throw new Error('bikes.json has changed');
const fetched = (bikes: StoredBikes) => new Date(Date.parse(bikes.fetched_at) + 60_000);

describe('the Bikes tab from what the server stored', () => {
  it("sums Oslo's bikes, scooters and e-bike, leaving out the closed station's", () => {
    expect(bikesTab(oslo, fetched(oslo)).totals).toEqual({ bikes: 9, scooters: 3, ebikes: 1 });
  });

  it("sums Midtown's docked and parked e-bikes together", () => {
    expect(bikesTab(midtown, fetched(midtown)).totals).toEqual({ bikes: 30, scooters: 0, ebikes: 13 });
  });

  it('lists the nearest five: stations with something to rent, and the nearest of each system and kind', () => {
    const rows = bikesTab(oslo, fetched(oslo)).nearest;
    expect(rows.map(row => (row.type === 'station' ? row.name : `${row.system} ${row.kind}`))).toEqual([
      'Olaf Ryes plass',
      'Voi scooter',
      'Ryde scooter',
      'Voi ebike',
      'Birkelunden'
    ]);
    expect(new Set(rows.map(row => row.key)).size).toBe(5);
    expect(rows[0]).toMatchObject({
      type: 'station',
      system: 'Oslo Bysykkel',
      name: 'Olaf Ryes plass',
      count: 7,
      ebikes: 0,
      level: 'plenty',
      docks: 11,
      minutes: 1
    });
    expect(rows[1]).toMatchObject({ type: 'vehicle', system: 'Voi', kind: 'scooter', range: 14_200, minutes: 1 });
  });

  it('counts the e-bikes apart at each renting station, in its pin and its row', () => {
    const tab = bikesTab(midtown, fetched(midtown));
    expect(tab.stations.map(({ name, count, ebikes }) => [name, count, ebikes])).toEqual([
      ['W 45 St & 8 Ave', 8, 2],
      ['Broadway & W 41 St', 1, 1],
      ['W 43 St & 6 Ave', 16, 4],
      ['W 41 St & 8 Ave', 12, 3],
      ['W 49 St & 8 Ave', 0, 0],
      ['8 Ave & W 52 St', 3, 0]
    ]);
    expect(tab.nearest.find(row => row.type === 'station')).toMatchObject({
      name: 'W 45 St & 8 Ave',
      count: 8,
      ebikes: 2
    });
    // None at a station that isn't renting.
    expect(bikesTab(oslo, fetched(oslo)).stations.find(station => station.level === 'closed')?.ebikes).toBe(0);
  });

  it('pins every station, coloured by how many it has, and every vehicle by its kind', () => {
    const tab = bikesTab(oslo, fetched(oslo));
    expect(tab.stations.map(({ name, count, level }) => [name, count, level])).toEqual([
      ['Olaf Ryes plass', 7, 'plenty'],
      ['Schous plass', 0, 'empty'],
      ['Birkelunden', 2, 'few'],
      ['Sofienbergparken nord', 0, 'closed']
    ]);
    expect(tab.vehicles.map(vehicle => vehicle.kind)).toEqual(['scooter', 'scooter', 'scooter', 'ebike']);
    expect(new Set(tab.vehicles.map(vehicle => vehicle.key)).size).toBe(4);
    expect(tab.home).toEqual(oslo.position);
  });

  it('credits each system as its terms ask, or by its name, and names the nearest closed station', () => {
    expect(bikesTab(midtown, fetched(midtown)).credits).toEqual(['Citi Bike', 'Data: Lime']);
    expect(bikesTab(oslo, fetched(oslo)).credits).toEqual(['Oslo Bysykkel', 'Voi', 'Ryde']);
    expect(bikesTab(oslo, fetched(oslo)).closed).toBe('Sofienbergparken nord');
    expect(bikesTab(midtown, fetched(midtown)).closed).toBeNull();
  });

  it('shows a position with nothing near as an empty map, and is stale once older than the provider keeps it', () => {
    const empty = bikesTab(london, fetched(london));
    expect(empty).toMatchObject({ nearest: [], stations: [], vehicles: [], credits: [], closed: null });
    expect(empty.totals).toEqual({ bikes: 0, scooters: 0, ebikes: 0 });
    const later = new Date(Date.parse(oslo.fetched_at) + BIKES_STALE_MS + 1);
    expect(bikesTab(oslo, later).stale).toBe(true);
  });
});
