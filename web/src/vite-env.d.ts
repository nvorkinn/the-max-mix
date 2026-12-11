/** Build-time switches. What differs between channels (countdown-server, the version) is in config.json instead. */
interface ImportMetaEnv {
  /** `mock` gives the kiosk countdown-api's example config in place of the server's (web/src/countdown/config.ts). */
  readonly VITE_COUNTDOWN_CONFIG?: string;
  /**
   * With `mock`, a map extract (a PMTiles archive's URL) for the Bikes tab's map to read in place of countdown-server's
   * (web/src/bikes/mapTiles.ts), for trying the map out locally.
   */
  readonly VITE_BIKE_MAP_TILES?: string;
}
