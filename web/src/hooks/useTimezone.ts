// The Pi's time zone, from the config: countdown-server fills TouchscreenConfig.timezone from the kiosk's place
// (a US ZIP code's own zone, America/New_York or America/Los_Angeles), and the kiosk's server (server/src/timezone.ts)
// sets the Pi's zone to it when it differs, so the clock, which goes by the Pi's zone, follows the kiosk wherever it
// is. A config with none (null) leaves the zone as it is.
//
// A new zone restarts the session (Cage, Chromium and kiosk-server) a second later, as Chromium reads the zone only as
// it starts. The setup wizard sets it at Done and waits behind a spinner for that restart (setKioskTimezone), so by the
// dashboard's first start the zone already matches and this restarts nothing.

import { useEffect } from 'react';
import { KIOSK_SERVICE, kioskPost } from '../utils/kioskService';

/** Asks the kiosk to take `timezone` (an IANA name) as its zone whenever it changes; nothing while it is null. */
export function useTimezone(timezone: string | null): void {
  useEffect(() => {
    if (timezone) kioskPost('/clock/timezone', { timezone });
  }, [timezone]);
}

/**
 * What setting the zone came to: `restarting` when it was new, so the session restarts a moment later; `set` when the
 * Pi was on it already; `failed` when the kiosk refused it or did not answer (as off the Pi).
 */
export type TimezoneAnswer = 'restarting' | 'set' | 'failed';

/** How long to wait for the kiosk's answer. */
const TIMEOUT_MS = 5000;

/** Asks the kiosk to take `timezone` as its zone, and says whether the session restarts for it. */
export async function setKioskTimezone(timezone: string): Promise<TimezoneAnswer> {
  try {
    const response = await fetch(`${KIOSK_SERVICE}/clock/timezone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timezone }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (response.status === 202) return 'restarting';
    return response.ok ? 'set' : 'failed';
  } catch {
    return 'failed';
  }
}
