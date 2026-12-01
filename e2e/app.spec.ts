import { expect, test } from '@playwright/test';
import { CONFIG, FEED } from './fake-countdown.ts';
import { fakeSpotify, PIXEL } from './fake-spotify.ts';

test.describe('The app as a whole', { tag: '@app' }, () => {
  // The kiosk can boot without DNS, so everything the app needs, its font included, must come from its own origin.
  // Every other host is blocked here, and the test records any attempt to reach one for a font.
  test('loads when signed in, from its own origin alone, with no console errors, and ends rapid tab taps on the last one', async ({
    page
  }) => {
    const origin = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1').origin;
    const errors: string[] = [];
    page.on('console', message => {
      // The browser logs the fake countdown-server's 401s (config and live feed) for an unowned kiosk, which the app
      // takes in its stride.
      if (message.type() === 'error' && ![CONFIG, FEED].includes(message.location().url)) errors.push(message.text());
    });
    page.on('pageerror', error => {
      errors.push(error.message);
    });
    const fontRequests: string[] = [];
    page.on('request', request => {
      if (request.resourceType() === 'font') fontRequests.push(request.url());
    });
    await page.route(
      url => url.origin !== origin,
      route =>
        // Artwork and photos are remote; answer them locally so the page renders as usual, and abort everything else.
        route.request().resourceType() === 'image'
          ? route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
          : route.abort()
    );
    // Registered after the block above, so these answer Spotify's and countdown-server's hosts first.
    await fakeSpotify(page);

    await page.goto('/');
    // Every start opens on the Dashboard, its tabs in the order Spotify, Dashboard, Settings.
    await expect(page.getByRole('tab', { name: 'Dashboard' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab')).toHaveText(['Spotify', 'Dashboard', 'Settings']);
    await page.getByRole('tab', { name: 'Spotify' }).click();
    await expect(page.getByRole('button', { name: 'Speakers: Playing on Test speaker' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'One More Time' })).toBeVisible();

    // document.fonts.check() also passes when no @font-face matches, so look at the bundled faces' own status.
    const loaded = await page.locator('html').evaluate(async html => {
      const { fonts } = html.ownerDocument;
      await fonts.ready;
      return [...fonts]
        .filter(face => face.family.replaceAll('"', '') === 'Plus Jakarta Sans' && face.status === 'loaded')
        .map(face => face.weight);
    });
    expect(loaded.length).toBeGreaterThan(0);
    expect(await page.locator('body').evaluate(body => getComputedStyle(body).fontFamily)).toMatch(
      /^"Plus Jakarta Sans"/
    );
    expect(fontRequests.length).toBeGreaterThan(0);
    for (const url of fontRequests) expect(new URL(url).origin).toBe(origin);

    // One tap every 40 ms. Only the tab bar showing takes each tap.
    await page.evaluate(async () => {
      const names = ['Dashboard', 'Settings', 'Spotify', 'Dashboard', 'Spotify', 'Settings', 'Dashboard'];
      for (const name of names) {
        const bar = [...globalThis.document.querySelectorAll<HTMLElement>('[role="tab"]')];
        bar.find(tab => tab.textContent === name && tab.offsetParent !== null)?.click();
        // eslint-disable-next-line no-await-in-loop -- one tap after the other
        await new Promise(resolve => setTimeout(resolve, 40));
      }
    });
    await expect(page.getByRole('tabpanel', { name: 'Dashboard' })).toBeVisible();
    // Still takes taps afterwards.
    await page.getByRole('tab', { name: 'Spotify' }).click();
    await expect(page.getByRole('tabpanel', { name: 'Spotify' })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
