// The Pi's time zone, from the config: countdown-server fills TouchscreenConfig.timezone from the kiosk's place
// (a US ZIP code's own zone, America/New_York or America/Los_Angeles), and the kiosk's server (server/src/timezone.ts)
// sets the Pi's zone to it when it differs, so the clock, which goes by the Pi's zone, follows the kiosk wherever it
// is. A config with none (null) leaves the zone as it is.

import { useEffect } from 'react';
import { kioskPost } from '../utils/kioskService';

/** Asks the kiosk to take `timezone` (an IANA name) as its zone whenever it changes; nothing while it is null. */
export function useTimezone(timezone: string | null): void {
  useEffect(() => {
    if (timezone) kioskPost('/clock/timezone', { timezone });
  }, [timezone]);
}
