// The Bikes tab's props (dashboard/props.ts) from what countdown-server stored near the kiosk (StoredBikes).

import type { BikeStation, BikeVehicle, StoredBikes } from 'countdown-api';
import type { BikeKind, BikeTabRow, BikesTabProps } from '../dashboard/props';
import { BIKES_STALE_MS } from './board';
import { rentableCount, stationLevel, walkingMinutes } from './nearby';

/** How many rows the nearest list has at most. */
const NEAREST_ROWS = 5;

/** What the summary's tiles count, each from these kinds. */
const TOTALS = { bikes: ['bike', 'cargo_bike'], scooters: ['scooter'], ebikes: ['ebike'] } as const satisfies Record<
  string,
  readonly BikeKind[]
>;

const vehicleKey = (vehicle: BikeVehicle) =>
  `${vehicle.system_id}@${String(vehicle.latitude)},${String(vehicle.longitude)}`;

/** The Bikes tab at `now`. */
export function bikesTab(bikes: StoredBikes, now: Date): BikesTabProps {
  const names = new Map(bikes.systems.map(system => [system.id, system.name]));
  const systemOf = (id: string) => names.get(id) ?? id;
  const renting = bikes.stations.filter(station => station.renting);
  const total = (kinds: readonly BikeKind[]) =>
    renting.reduce((sum, station) => sum + kinds.reduce((count, kind) => count + station.available[kind], 0), 0) +
    bikes.vehicles.filter(vehicle => kinds.includes(vehicle.kind)).length;

  // Each row with how far it is, to put them in order.
  const stationRow = (station: BikeStation): [number, BikeTabRow] => [
    station.distance,
    {
      key: `${station.system_id}/${station.id}`,
      type: 'station',
      system: systemOf(station.system_id),
      name: station.name,
      count: rentableCount(station),
      ebikes: station.available.ebike,
      level: stationLevel(station),
      docks: station.docks_available ?? null,
      minutes: walkingMinutes(station.distance)
    }
  ];
  const vehicleRow = (vehicle: BikeVehicle): [number, BikeTabRow] => [
    vehicle.distance,
    {
      key: vehicleKey(vehicle),
      type: 'vehicle',
      system: systemOf(vehicle.system_id),
      kind: vehicle.kind,
      range: vehicle.range ?? null,
      minutes: walkingMinutes(vehicle.distance)
    }
  ];
  // A street full of one scheme's scooters is one row: the nearest of each system's kind.
  const firstOfEach = bikes.vehicles.filter(
    (vehicle, index, all) =>
      all.findIndex(other => other.system_id === vehicle.system_id && other.kind === vehicle.kind) === index
  );
  const nearest = [
    ...renting.filter(station => rentableCount(station) > 0).map(station => stationRow(station)),
    ...firstOfEach.map(vehicle => vehicleRow(vehicle))
  ]
    .toSorted(([first], [second]) => first - second)
    .slice(0, NEAREST_ROWS)
    .map(([, row]) => row);

  return {
    home: bikes.position,
    totals: { bikes: total(TOTALS.bikes), scooters: total(TOTALS.scooters), ebikes: total(TOTALS.ebikes) },
    nearest,
    stations: bikes.stations.map(station => ({
      key: `${station.system_id}/${station.id}`,
      name: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      count: station.renting ? rentableCount(station) : 0,
      ebikes: station.renting ? station.available.ebike : 0,
      level: stationLevel(station)
    })),
    vehicles: bikes.vehicles.map(vehicle => ({
      key: vehicleKey(vehicle),
      kind: vehicle.kind,
      latitude: vehicle.latitude,
      longitude: vehicle.longitude
    })),
    credits: bikes.systems.map(system => system.attribution ?? system.name),
    closed: bikes.stations.find(station => stationLevel(station) === 'closed')?.name ?? null,
    stale: now.getTime() - Date.parse(bikes.fetched_at) > BIKES_STALE_MS
  };
}
