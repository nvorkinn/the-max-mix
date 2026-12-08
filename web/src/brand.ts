// The kiosk's name in the app. The Pi puts its name in the page it serves (<meta name="kiosk-name">,
// server/src/app-files.ts): the one its first boot picked and kept (server/src/kiosk-name.ts), which Soloist goes by in
// Spotify too. A page without it, such as the hosted site's or a test's, is The Max Mix (shared/src/brand.ts). The name
// is the same for as long as the page is open.
import { BRAND_NAME as DEFAULT_NAME, brandLabel, cleanBrandName } from '../../shared/src/brand';

/** The name in the page's kiosk-name meta tag, or undefined when it has none. */
export function pageKioskName(page: Document): string | undefined {
  const given = page.querySelector('meta[name="kiosk-name"]')?.getAttribute('content') ?? '';
  return cleanBrandName(given) || undefined;
}

/** The name the Pi gave the page, or undefined off the Pi. */
export const OWN_NAME = pageKioskName(document);

/** The kiosk's name, as a title or in a sentence. */
export const BRAND_NAME = OWN_NAME ?? DEFAULT_NAME;

/** The kiosk's name in capitals, where it stands alone as a label (the window title). */
export const BRAND_LABEL = brandLabel(BRAND_NAME);
