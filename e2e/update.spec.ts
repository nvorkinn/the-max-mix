import { expect, test, type Page } from '@playwright/test';
import { fakeSpotify, PIXEL } from './fake-spotify.ts';
import { openSettings } from './settings.ts';

const UPDATE_SOCKET = 'ws://127.0.0.1:7341/power/update';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true' };

const logLine = (line: string) => ({ type: 'log', line: `2026-11-04T20:00:00+0000 kiosk-update[1]: ${line}` });

/**
 * The kiosk as the app sees it: the Pi runs v1.12.0, and its service says where its software stands from `pi` (change
 * it while the test runs, as an install does). Returns `pi`, and the requests to restart the kiosk, as they come.
 */
async function openKiosk(page: Page) {
  const pi = { installed: null as string | null, offeredAt: null as number | null, restarts: 0 };
  await page.route('http://127.0.0.1:7341/update/status', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill({
      headers: CORS,
      json: {
        channel: 'stable',
        current: 'v1.12.0+5a39e9a0',
        installed: pi.installed,
        failed: null,
        busy: false,
        offeredAt: pi.offeredAt
      }
    });
  });
  await page.route('http://127.0.0.1:7341/power/restart', route => {
    if (route.request().method() !== 'OPTIONS') pi.restarts += 1;
    return route.fulfill({ status: 204, headers: CORS });
  });
  await page.addInitScript(() => {
    localStorage.setItem('maxmix.kiosk', 'true');
    localStorage.setItem('maxmix.piVersion', 'v1.12.0 5a39e9a');
  });
  await page.goto('/');
  return pi;
}

test.describe('Software update', { tag: '@update' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route('https://images.unsplash.com/**', route =>
      route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
    );
    await fakeSpotify(page);
  });

  test('Check for updates installs in the background, then offers the restart, which Not now leaves for tonight', async ({
    page
  }) => {
    const finish = Promise.withResolvers<undefined>();
    const pi = await openKiosk(page);
    await page.routeWebSocket(UPDATE_SOCKET, ws => {
      ws.send(JSON.stringify({ type: 'status', state: 'installing', message: 'v1.13.0+bbbbbbb0' }));
      ws.send(JSON.stringify(logLine('Update progress: 42% Copying slot')));
      void finish.promise.then(() => {
        // The Pi has the update in its other slot, and offers to restart into it.
        pi.installed = 'v1.13.0+bbbbbbb0';
        pi.offeredAt = Date.now();
        ws.send(JSON.stringify({ type: 'status', state: 'installed', message: 'v1.13.0+bbbbbbb0' }));
        void ws.close({ code: 1000 });
      });
    });

    const settings = await openSettings(page, 'About');
    await settings.getByRole('button', { name: 'Check for updates' }).click();
    const status = settings.getByRole('status');
    await expect(status).toContainText('Installing v1.13.0… 42%');
    await expect(settings.getByRole('progressbar', { name: '42% installed' })).toHaveAttribute('value', '42');
    await expect(settings.getByRole('button', { name: 'Check for updates' })).toBeDisabled();

    // The tablet stays usable while it installs: another tab, and back.
    await page.getByRole('tab', { name: 'Dashboard' }).click();
    await expect(page.getByRole('tabpanel', { name: 'Dashboard' })).toBeVisible();
    await openSettings(page, 'About');
    await expect(status).toContainText('Installing v1.13.0… 42%');

    finish.resolve(undefined);
    const countdown = page.getByRole('dialog', { name: 'Restarting to update' });
    await expect(countdown).toBeVisible();
    await expect(countdown.getByRole('timer')).toBeVisible();
    // Whatever is at the pop-up's middle must be the pop-up (or part of it), not Settings behind it.
    await expect
      .poll(() =>
        countdown.evaluate(element => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return element.contains(hit);
        })
      )
      .toBe(true);
    await expect(countdown.getByRole('button', { name: 'Not now' })).toBeInViewport({ ratio: 1 });

    await countdown.getByRole('button', { name: 'Not now' }).click();
    await expect(countdown).toBeHidden();
    await expect(status).toContainText('v1.13.0 is installed. It starts tonight.');
    expect(pi.restarts).toBe(0);
  });
});
