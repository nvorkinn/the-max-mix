// The bikes card's props (dashboard/props.ts) from what countdown-server stored near the kiosk (StoredBikes).

import type { StoredBikes } from 'countdown-api';
import type { BikesBoardProps } from '../dashboard/props';
import {
  bikesWithin,
  docklessSummary,
  hasAnything,
  metresFrom,
  nearestRentable,
  rentableCount,
  stationLevel
} from './nearby';

/** The card's header counts the bikes within this walk. */
export const CARD_WALK_MINUTES = 5;
/** How many stations the card lists. */
const CARD_STATIONS = 3;
/** The provider's value lives this long (its key's TTL): older than this, the card shows it dimmed. */
export const BIKES_STALE_MS = 180_000;

/** The bikes card at `now`, or null when there is no station or vehicle near to show. */
export function bikesBoard(bikes: StoredBikes, now: Date): BikesBoardProps | null {
  if (!hasAnything(bikes)) return null;
  const home = bikes.position;
  return {
    id: 'bikes',
    nearby: bikesWithin(bikes, CARD_WALK_MINUTES),
    stations: nearestRentable(bikes, CARD_STATIONS).map(station => ({
      key: `${station.system_id}/${station.id}`,
      name: station.name,
      count: rentableCount(station),
      level: stationLevel(station) === 'plenty' ? 'plenty' : 'few',
      ...metresFrom(home, station.latitude, station.longitude)
    })),
    vehicles: bikes.vehicles.map(vehicle => metresFrom(home, vehicle.latitude, vehicle.longitude)),
    dockless: docklessSummary(bikes),
    now,
    stale: now.getTime() - Date.parse(bikes.fetched_at) > BIKES_STALE_MS
  };
}
