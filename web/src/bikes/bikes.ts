// The bikes and scooters near the kiosk, from countdown-server's screens' API: getBikes (GET /api/devices/bikes) with
// the device secret. countdown-server answers what its bike-share provider stored for the position in the kiosk's
// config, or null with bike share off, no position set or nothing stored yet. A build that sets
// VITE_COUNTDOWN_CONFIG=mock gets countdown-api's Midtown example instead.

import type { DeviceBikes, StoredBikes } from 'countdown-api';
import { getBikes } from '../../../vendor/countdown-api/src/countdown_api/client';
import { serverClient } from '../countdown/config';
import { isFresh } from '../dashboard/data';
import { debugLog } from '../utils/debugLog';
import { errorMessage } from '../utils/errorMessage';

/** How often the bikes are read while the Dashboard or the Bikes tab shows: the provider stores them once a minute. */
export const BIKES_POLL_MS = 60_000;
/** How long the last answer stays after it was fetched while new reads fail; then the card and the tab go. */
export const BIKES_MAX_AGE_MS = 10 * 60_000;

/** countdown-api's Midtown example, as if fetched at `now`. */
export async function mockBikes(now: Date): Promise<StoredBikes> {
  const fixture = await import('../../../vendor/countdown-api/src/countdown_api/fixtures/device_bikes.json');
  const bikes = (fixture.default.devices[0]?.answer as DeviceBikes | undefined)?.bikes;
  if (!bikes) throw new Error('device_bikes.json has no bikes');
  return { ...bikes, fetched_at: now.toISOString() };
}

// The last answer the server gave, so one failed read doesn't take the card away; it goes once it is too old.
let lastAnswer: StoredBikes | null = null;

/**
 * The bikes and scooters near the kiosk's position. A failed read gives the last answer again; null when bike share is
 * off, has no position or nothing stored, or the last answer is too old to show.
 */
export async function readBikes(now = new Date(), signal?: AbortSignal): Promise<StoredBikes | null> {
  if (import.meta.env.VITE_COUNTDOWN_CONFIG === 'mock') return mockBikes(now);
  const server = serverClient();
  if (!server) return null;
  try {
    const { data, response } = await getBikes(server, signal ? { signal } : {});
    if (!data) throw new Error(`countdown-server answered ${String(response.status)}`);
    lastAnswer = data.bikes;
  } catch (caught) {
    if (!signal?.aborted) debugLog('warn', 'bikes', `Could not read the bikes nearby: ${errorMessage(caught)}`);
  }
  return lastAnswer && isFresh(lastAnswer.fetched_at, BIKES_MAX_AGE_MS, now) ? lastAnswer : null;
}

/** Forgets the last answer (for tests). */
export function forgetBikes(): void {
  lastAnswer = null;
}
