// The kiosk's name as people see it: the wordmark, the window title, Spotify Connect, Bluetooth, the setup hotspot and
// Sonos. Everything that shows it reads it from here, so a kiosk can later be given a name of its own in one place.
// The project's own identifiers (the-max-mix: package, host, service and repository names) are not the brand and stay.
// The Pi's server and the app both import this file, so it imports nothing.

/** The kiosk's name, as a title or in a sentence. */
export const BRAND_NAME = 'The Max Mix';

/** The kiosk's name in capitals, where it stands alone as a label (Bluetooth, the setup hotspot, the window title). */
export const BRAND_LABEL = BRAND_NAME.toUpperCase();
