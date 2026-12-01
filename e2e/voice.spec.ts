import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { DASHBOARD_NOW } from './dashboard.ts';
import { dashboardConfig, fakeCountdownServer, fakeFeed } from './fake-countdown.ts';
import { fakeSpotify } from './fake-spotify.ts';

// The voice assistant on the screen: a glow along the bottom edge while it listens and thinks, then what it heard and
// its answer over the blurred screen while it says it, from the kiosk service's /voice socket. Neither takes a tap.

const VOICE_SOCKET = 'ws://127.0.0.1:7341/voice';

const SCREENS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 600 }
] as const;

/** Opens the kiosk on its Dashboard on `screen`; returns the send end of its /voice socket once the page connected. */
async function showKiosk(page: Page, screen: { width: number; height: number }) {
  let voice: WebSocketRoute | null = null;
  await page.routeWebSocket(VOICE_SOCKET, ws => {
    voice = ws;
    ws.send(JSON.stringify({ type: 'voice', state: 'idle', heard: null, reply: null }));
  });
  await fakeSpotify(page);
  await fakeCountdownServer(page, dashboardConfig());
  await fakeFeed(page, DASHBOARD_NOW, {});
  await page.clock.setFixedTime(DASHBOARD_NOW);
  await page.setViewportSize(screen);
  await page.goto('/?kiosk=1');
  await expect(page.getByRole('region', { name: /^(TfL|Ruter) / }).first()).toBeVisible();
  await expect.poll(() => voice).not.toBeNull();
  return (state: string, heard: string | null = null, reply: string | null = null) => {
    voice?.send(JSON.stringify({ type: 'voice', state, heard, reply }));
  };
}

test.describe('Voice assistant', { tag: '@voice' }, () => {
  for (const screen of SCREENS) {
    test(
      `a glow along the bottom edge, then the answer, at ${screen.width}x${screen.height}`,
      { tag: '@layout' },
      async ({ page }) => {
        const say = await showKiosk(page, screen);
        const glow = page.locator('.voice-glow');
        await expect(glow).toHaveCount(0);

        say('listening');
        await expect(glow).toBeVisible();
        const edge = await glow.boundingBox();
        expect(edge?.x).toBe(0);
        expect(edge?.width).toBe(screen.width);
        expect((edge?.y ?? 0) + (edge?.height ?? 0)).toBe(screen.height);
        await page.screenshot({ path: test.info().outputPath('listening.png') });

        say('thinking', 'Turn on the kitchen lights');
        await expect(page.locator('.voice-glow-thinking')).toBeVisible();

        say('speaking', 'Turn on the kitchen lights', 'Turned on the kitchen lights.');
        const answer = page.getByRole('status').filter({ hasText: 'Turned on the kitchen lights.' });
        await expect(answer).toBeVisible();
        await expect(answer).toContainText('Turn on the kitchen lights');
        await expect(glow).toHaveCount(0);
        await page.screenshot({ path: test.info().outputPath('speaking.png') });

        say('idle');
        await expect(answer).toHaveCount(0);
      }
    );
  }

  test('the screen under it keeps working', async ({ page }) => {
    const say = await showKiosk(page, SCREENS[0]);
    say('speaking', 'Play some music', 'Playing music.');
    await expect(page.getByRole('status').filter({ hasText: 'Playing music.' })).toBeVisible();
    await page.getByRole('tab', { name: 'Spotify' }).click();
    await expect(page.getByRole('tab', { name: 'Spotify' })).toHaveAttribute('aria-selected', 'true');
  });

  test('it turns red when it fails', async ({ page }) => {
    const say = await showKiosk(page, SCREENS[0]);
    say('error');
    const glow = page.locator('.voice-glow-error');
    await expect(glow).toBeVisible();
    say('listening');
    await expect(page.locator('.voice-glow-listening')).toBeVisible();
  });
});
