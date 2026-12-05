import { expect, test } from '@playwright/test';
import { fakeSpotify, PIXEL } from './fake-spotify.ts';
import { openSpotifyTab } from './spotify-tab.ts';

test.describe('Screen sleep', { tag: '@sleep' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route('https://images.unsplash.com/**', route =>
      route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
    );
    await page.route('http://127.0.0.1:7341/**', route => route.fulfill({ status: 204 }));
    await fakeSpotify(page);
    await page.addInitScript(() => {
      localStorage.setItem('maxmix.kiosk', 'true');
    });
    // The page's clock only moves when the test moves it, so the idle timer is skipped rather than waited for.
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  });

  test('Settings left alone give way to the Dashboard, which dims, and a tap brightens it and presses what it lands on', async ({
    page
  }) => {
    await openSpotifyTab(page);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect(page.getByRole('tabpanel', { name: 'Settings' })).toBeVisible();

    // Nobody touches the screen, with nothing playing: a minute to the Dashboard, five more to dim it.
    await page.clock.fastForward(60_000 + 5000);
    await expect(page.getByRole('tabpanel', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: 'Settings' })).toBeHidden();
    await page.clock.fastForward(5 * 60_000);
    // This panel has no backlight, so it dims under a half-black layer, light enough to see through: the tap that
    // brightens the screen goes through it too, here to the Settings tab.
    const dimmed = page.getByTestId('dim-layer');
    await expect(dimmed).toBeVisible();
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect(dimmed).toHaveCount(0);
    await expect(page.getByRole('tabpanel', { name: 'Settings' })).toBeVisible();

    // Left alone again it goes back to the Dashboard and dims, then sleeps after the default five minutes. Asleep, the
    // tap only wakes it, to the Dashboard.
    await page.clock.fastForward(60_000 + 5000);
    await expect(page.getByRole('tabpanel', { name: 'Dashboard' })).toBeVisible();
    await page.clock.fastForward(5 * 60_000);
    await expect(dimmed).toBeVisible();
    await page.clock.fastForward(5 * 60_000);
    const asleep = page.getByRole('dialog', { name: 'Sleep screen' });
    await expect(asleep).toBeVisible();
    await page.mouse.click(512, 300);
    await expect(asleep).toHaveCount(0);
    await expect(page.getByRole('tabpanel', { name: 'Dashboard' })).toBeVisible();
  });
});
