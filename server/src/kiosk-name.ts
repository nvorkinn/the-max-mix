// The kiosk's name on this Pi, which its first boot picked once and kept on /data (kiosk-first-boot.ts
// ensureKioskName, shared/src/brand.ts kioskNameFor): Soloist goes by it in Spotify Connect, the app shows it, and so do
// Bluetooth, the setup hotspot and Sonos. It is read once, as kiosk-server starts: the name never changes while the Pi
// runs. Off an image-based Pi, which has no kept name, it is picked by the host name the same way.
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { brandLabel, cleanBrandName, kioskNameFor } from '../../shared/src/brand.ts';

/** Where the first boot keeps the kiosk's name (DATA_PATHS.kioskName on the data partition). */
const KIOSK_NAME_FILE = '/data/the-max-mix/kiosk-name';

/** The name kept in `file`, or undefined when there is none. */
function readKeptName(file: string = KIOSK_NAME_FILE): string | undefined {
  let kept: string;
  try {
    kept = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  return cleanBrandName(kept) || undefined;
}

/** The kiosk's name, as a title or in a sentence. */
export const KIOSK_NAME = readKeptName() ?? kioskNameFor(hostname());

/** The kiosk's name in capitals, where it stands alone as a label (Bluetooth, the setup hotspot). */
export const KIOSK_LABEL = brandLabel(KIOSK_NAME);
