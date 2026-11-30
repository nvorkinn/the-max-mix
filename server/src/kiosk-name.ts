// The kiosk's name on this Pi: a friend's kiosk's own, which its first boot kept on /data (kiosk-first-boot.ts
// ensureKioskName), else The Max Mix (shared/src/brand.ts). It is read once, as kiosk-server starts: the name never
// changes while the Pi runs.
import { readFileSync } from 'node:fs';
import { BRAND_NAME, brandLabel, cleanBrandName } from '../../shared/src/brand.ts';

/** Where the first boot keeps a friend's kiosk's name (DATA_PATHS.kioskName on the data partition). */
export const KIOSK_NAME_FILE = '/data/the-max-mix/kiosk-name';

/** The name kept in `file`, or undefined when the kiosk has none of its own. */
export function readOwnName(file: string = KIOSK_NAME_FILE): string | undefined {
  let kept: string;
  try {
    kept = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  return cleanBrandName(kept) || undefined;
}

/** A friend's kiosk's own name, or undefined on a kiosk that is The Max Mix. */
export const OWN_NAME = readOwnName();

/** The kiosk's name, as a title or in a sentence. */
export const KIOSK_NAME = OWN_NAME ?? BRAND_NAME;

/** The kiosk's name in capitals, where it stands alone as a label (Bluetooth, the setup hotspot). */
export const KIOSK_LABEL = brandLabel(KIOSK_NAME);
