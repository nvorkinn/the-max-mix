import { expect, test, type Locator, type Page } from '@playwright/test';
import { showDashboard } from './dashboard.ts';

// A friend's kiosk has a name of its own, which the Pi puts in the page it serves (server/src/app-files.ts): the logo
// and the window title go by it, and the longest of them still fits beside the tabs on one line.

const SCREEN = { width: 1280, height: 800 } as const;

/** The Dashboard's own bar (every tab draws one). */
const bar = (page: Page) => page.getByRole('tabpanel', { name: 'Dashboard' });

/** How many lines the element's text takes. */
const lines = (element: Locator) =>
  element.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
  });

/** The longest of the friends' kiosks' names (shared/src/brand.ts FRIEND_NAMES). */
const LONGEST = 'Empire State of Mix';
const META = `<meta name="kiosk-name" content="${LONGEST}" />`;

/** Serves the app's page with LONGEST in it, as the Pi does for a friend's kiosk. */
async function asFriendsKiosk(page: Page) {
  await page.route(
    url => url.pathname === '/',
    async route => {
      const response = await route.fetch();
      const html = (await response.text()).replace('</head>', () => `${META}</head>`);
      await route.fulfill({ response, body: html });
    }
  );
}

test("a friend's kiosk shows its own name, on one line beside the tabs", { tag: '@app' }, async ({ page }) => {
  await asFriendsKiosk(page);
  await showDashboard(page, SCREEN);

  const name = bar(page).locator('.dashboard-brand-name');
  await expect(name).toHaveText('Empire State of Mix.');
  await expect(page).toHaveTitle('EMPIRE STATE OF MIX');
  const brand = await bar(page).locator('.dashboard-brand').boundingBox();
  const tabs = await bar(page).locator('.dashboard-tabs-place').boundingBox();
  expect(await lines(name)).toBe(1);
  expect((brand?.x ?? 0) + (brand?.width ?? 0)).toBeLessThanOrEqual(tabs?.x ?? 0);
});

test('a kiosk without a name of its own is The Max Mix', { tag: '@app' }, async ({ page }) => {
  await showDashboard(page, SCREEN);
  await expect(bar(page).locator('.dashboard-brand-name')).toHaveText('The Max Mix.');
  await expect(page).toHaveTitle('THE MAX MIX');
});

test.describe("a friend's kiosk's first-time setup", { tag: '@app' }, () => {
  // A kiosk that has never registered opens the setup wizard (the other tests start set up: see playwright.config.ts).
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const size of [SCREEN, { width: 1024, height: 600 }]) {
    test(`welcomes them by its name, on one line, at ${size.width}x${size.height}`, async ({ page }) => {
      await asFriendsKiosk(page);
      await page.setViewportSize(size);
      await page.goto('/?kiosk=1');
      const name = page.locator('.setup-welcome-name');
      await expect(name).toHaveText('Empire State of Mix.');
      const box = await name.boundingBox();
      expect(await lines(name)).toBe(1);
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= size.width).toBe(true);
    });
  }
});
