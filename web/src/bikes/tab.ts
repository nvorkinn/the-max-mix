// The Bikes tab's props (dashboard/props.ts) from what countdown-server stored near the kiosk (StoredBikes).

import type { BikeVehicle, StoredBikes } from 'countdown-api';
import type { BikesTabProps } from '../dashboard/props';
import { BIKES_STALE_MS } from './board';
import { rentableCount, stationLevel } from './nearby';

const vehicleKey = (vehicle: BikeVehicle) =>
  `${vehicle.system_id}@${String(vehicle.latitude)},${String(vehicle.longitude)}`;

/** The Bikes tab at `now`. */
export function bikesTab(bikes: StoredBikes, now: Date): BikesTabProps {
  return {
    home: bikes.position,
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
