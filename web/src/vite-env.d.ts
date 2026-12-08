/** Build-time switches. What differs between channels (countdown-server, the version) is in config.json instead. */
interface ImportMetaEnv {
  /** `mock` gives the kiosk countdown-api's example config in place of the server's (web/src/countdown/config.ts). */
  readonly VITE_COUNTDOWN_CONFIG?: string;
}
