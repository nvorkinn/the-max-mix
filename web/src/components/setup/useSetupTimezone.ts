// The kiosk's time zone, set during setup rather than on the dashboard's first start.
//
// Saving the kiosk's place on the phone (Location) gives its config a time zone (countdown-server's
// TouchscreenConfig.timezone). The image ships on Europe/London, so for a kiosk anywhere else the zone is new, and a
// new zone restarts the session: Cage, Chromium and kiosk-server (server/src/timezone.ts). Left to the dashboard
// (useTimezone in TabletView), that restart came a second after Done and was the flicker the owner saw.
//
// So once Location is done, the wizard gets the config again and sets the zone at once, while the owner is still busy
// on the phone. The restart then lands on the start of Presence, before its OK: nothing of Presence has happened yet,
// and the Bluetooth scan, which kiosk-server runs and the restart would cut off, has not started. Presence waits for
// it, so the restart can't land mid-pairing. Everything the wizard needs after it comes back from the server (the step,
// that Soloist is signed in) or was kept long before (the sign-in, the device's credentials), and the page asks the
// zone again as it opens, which is the same now, so nothing restarts twice. By Done, the zone matches, and the
// dashboard's own useTimezone changes nothing.
//
// Why not change the zone without the restart: Chromium takes the zone only as it starts, so the clock would stay on
// the old one until the next restart; and why not wait for Done: that is the restart this moves out of the owner's way.

import { useEffect, useState } from 'react';
import { loadDeviceConfig } from '../../countdown/config';
import { setKioskTimezone } from '../../hooks/useTimezone';

/**
 * How long Presence waits for a restart the kiosk said was coming before it goes on without one (the restart failed):
 * the kiosk restarts a second after it answers, and Chromium may take a few to quit.
 */
export const RESTART_WAIT_MS = 20_000;

/**
 * Once `isPastLocation`, gets the config again (so the app opens with the place, the weather and the stops chosen on
 * the phone) and sets the kiosk's zone from it. Says whether that is settled: true once the zone is set, or there is
 * none, or the kiosk could not set it; false while it is being set, and while a restart for it is on its way.
 */
export function useSetupTimezone(isPastLocation: boolean): boolean {
  const [isSettled, setIsSettled] = useState(false);
  useEffect(() => {
    if (!isPastLocation) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      if (!controller.signal.aborted) setIsSettled(true);
    };
    void (async () => {
      const config = await loadDeviceConfig();
      const timezone = config?.timezone;
      if (!timezone || controller.signal.aborted) {
        settle();
        return;
      }
      if ((await setKioskTimezone(timezone)) === 'restarting') {
        // The restart ends this page; until then, nothing on Presence may start.
        timer = setTimeout(settle, RESTART_WAIT_MS);
      } else {
        settle();
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [isPastLocation]);
  return isSettled;
}
