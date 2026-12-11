// What the bikes card and the Bikes tab make of the bikes and scooters countdown-server has near the kiosk's position
// (StoredBikes, from getBikes): how far a walk is, how well stocked a station is, and the sums they show.

import type { BikePosition, BikeStation, StoredBikes } from 'countdown-api';
import type { BikeKind, MetresFromHome } from '../dashboard/props';

/** An unhurried walk, in metres a minute, which turns a distance as the crow flies into minutes on foot. */
export const WALK_METRES_PER_MINUTE = 80;
/** The most a station can have to rent and still have only a few; one more is plenty. */
export const FEW_AT_MOST = 3;

/** The minutes it takes to walk `distance` metres, rounded up: a minute at least. */
export function walkingMinutes(distance: number): number {
  return Math.max(1, Math.ceil(distance / WALK_METRES_PER_MINUTE));
}

/** How a station's pin is coloured: plenty to rent, a few, none (or only taking bikes back), or closed altogether. */
export type StationLevel = 'plenty' | 'few' | 'empty' | 'closed';

/** Everything a station has to rent now, whatever its kind. */
export function rentableCount(station: BikeStation): number {
  return Object.values(station.available).reduce((sum, count) => sum + count, 0);
}

export function stationLevel(station: BikeStation): StationLevel {
  if (!station.renting && !station.returning) return 'closed';
  const count = station.renting ? rentableCount(station) : 0;
  if (count === 0) return 'empty';
  return count <= FEW_AT_MOST ? 'few' : 'plenty';
}

/** The kinds the card counts as bikes. */
const BIKE_KINDS: readonly BikeKind[] = ['bike', 'ebike', 'cargo_bike'];

/** The bikes docked at renting stations no more than `minutes` away on foot. */
export function bikesWithin(bikes: StoredBikes, minutes: number): number {
  return bikes.stations
    .filter(station => station.renting && walkingMinutes(station.distance) <= minutes)
    .reduce((sum, station) => sum + BIKE_KINDS.reduce((kinds, kind) => kinds + station.available[kind], 0), 0);
}

/** The `count` nearest stations renting anything now, nearest first. */
export function nearestRentable(bikes: StoredBikes, count: number): BikeStation[] {
  return bikes.stations.filter(station => station.renting && rentableCount(station) > 0).slice(0, count);
}

/** The vehicles parked away from any station, as one line: how many of each kind, most first, and the farthest's walk. */
export interface DocklessSummary {
  counts: { kind: BikeKind; count: number }[];
  minutes: number;
}

const KIND_ORDER: readonly BikeKind[] = ['bike', 'ebike', 'scooter', 'cargo_bike', 'moped', 'other'];

export function docklessSummary(bikes: StoredBikes): DocklessSummary | null {
  if (bikes.vehicles.length === 0) return null;
  const counts = KIND_ORDER.map(kind => ({
    kind,
    count: bikes.vehicles.filter(vehicle => vehicle.kind === kind).length
  }))
    .filter(({ count }) => count > 0)
    // Stable, so kinds as many as each other keep KIND_ORDER's order.
    .toSorted((first, second) => second.count - first.count);
  const farthest = Math.max(...bikes.vehicles.map(vehicle => vehicle.distance));
  return { counts, minutes: walkingMinutes(farthest) };
}

/** Metres in a degree of latitude, and of longitude at the equator. */
const METRES_PER_DEGREE_NORTH = 110_574;
const METRES_PER_DEGREE_EAST = 111_320;

/**
 * Where `latitude`, `longitude` is from `home`, in metres east and north: flat, which within the kilometre the provider
 * looks round is out by far less than a pin's width.
 */
export function metresFrom(home: BikePosition, latitude: number, longitude: number): MetresFromHome {
  const scale = Math.cos((home.latitude * Math.PI) / 180);
  return {
    east: (longitude - home.longitude) * METRES_PER_DEGREE_EAST * scale,
    north: (latitude - home.latitude) * METRES_PER_DEGREE_NORTH
  };
}

/** Whether there is any station or vehicle to show: the card is there only then. */
export function hasAnything(bikes: StoredBikes): boolean {
  return bikes.stations.length > 0 || bikes.vehicles.length > 0;
}
