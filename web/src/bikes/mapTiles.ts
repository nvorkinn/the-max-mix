// Where the Bikes tab's map reads its tiles: the kiosk's own map extract, a PMTiles archive countdown-server cuts round
// its bike-share position and serves it with HTTP range requests, which MapLibre's pmtiles protocol reads by.

/** A map extract to read, and the headers each of its range requests is sent with. */
export interface MapTiles {
  url: string;
  headers: Headers;
}

/**
 * The kiosk's map extract, or null while there is none to read, when the tab draws its pins on the plain ground.
 *
 * countdown-server doesn't serve the extracts yet: its route is to be named in countdown-api's contract first (the
 * bike-share build plan's server step 5), and this reads it with the device secret once it is. Until then a build that
 * mocks the server can try the map out on a local extract, VITE_BIKE_MAP_TILES.
 */
export function bikeMapTiles(): MapTiles | null {
  const local = import.meta.env.VITE_BIKE_MAP_TILES;
  return local && import.meta.env.VITE_COUNTDOWN_CONFIG === 'mock' ? { url: local, headers: new Headers() } : null;
}
