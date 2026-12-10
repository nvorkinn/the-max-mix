// The kiosk's one Spotify Soloist API key, its owner's, which countdown-server keeps for it. The owner pastes it on
// their phone: in the setup wizard's key step, or later on the settings site's page for a set-up kiosk with none
// (soloistKeyPage), which sends their phone to the wizard's key step alone. The kiosk only ever learns whether a key is
// there (getSoloistKeyStatus): the key itself is answered to the Pi's service alone (server/src/soloist.ts), never to
// this page.

import { getSoloistKeyStatus, soloistKeyPageUrl } from '../../../vendor/countdown-api/src/countdown_api/client';
import type { Client } from '../../../vendor/countdown-api/src/countdown_api/client';

/**
 * Whether the kiosk has its Soloist key: `saved` or `missing`, or null when it can't be told (the server can't be
 * reached, refuses, as while nobody owns the kiosk, or is one from before this route).
 */
export type SoloistKeyStatus = 'saved' | 'missing' | null;

/** Asks countdown-server whether the kiosk has its Soloist key. */
export async function soloistKeyStatus(client: Client, signal: AbortSignal): Promise<SoloistKeyStatus> {
  try {
    const { data } = await getSoloistKeyStatus(client, { signal });
    if (typeof data?.saved !== 'boolean') return null;
    return data.saved ? 'saved' : 'missing';
  } catch {
    return null;
  }
}

/** The settings site's page on `site` that sends the owner's phone to the wizard's key step for the kiosk `deviceId`. */
export function soloistKeyPage(site: string, deviceId: string): string {
  return soloistKeyPageUrl(site, { device_id: deviceId }).href;
}
