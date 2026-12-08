// The kiosk's name on this Pi, which its first boot picked once and kept on /data (kiosk-first-boot.ts
// ensureKioskName, shared/src/brand.ts kioskNameFor): Soloist goes by it in Spotify Connect, the app shows it, and so do
// Bluetooth, the setup hotspot and Sonos. It is read once, as kiosk-server starts: the name never changes while the Pi
// runs. The first boot keeps it before anything that reads it starts, so a missing name is an error. Tests give theirs
// in KIOSK_NAME_FILE (vitest.config.ts).
import { readFileSync } from 'node:fs';
import { brandLabel, cleanBrandName } from '../../shared/src/brand.ts';

/** Where the first boot keeps the kiosk's name (DATA_PATHS.kioskName on the data partition). */
const KIOSK_NAME_FILE = process.env['KIOSK_NAME_FILE'] || '/data/the-max-mix/kiosk-name';

/** The name kept in `file`; throws when there is none. */
function readKioskName(file: string): string {
  const name = cleanBrandName(readFileSync(file, 'utf8'));
  if (!name) throw new Error(`${file} holds no kiosk name`);
  return name;
}

/** The kiosk's name, as a title or in a sentence. */
export const KIOSK_NAME = readKioskName(KIOSK_NAME_FILE);

/** The kiosk's name in capitals, where it stands alone as a label (Bluetooth, the setup hotspot). */
export const KIOSK_LABEL = brandLabel(KIOSK_NAME);
