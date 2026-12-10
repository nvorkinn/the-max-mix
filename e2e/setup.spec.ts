import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getClientId } from '../web/src/spotify/settings.ts';
import { fakeCountdownServer, SPOTIFY_REDIRECT } from './fake-countdown.ts';
import { PIXEL } from './fake-spotify.ts';
import { openSpotifyTab } from './spotify-tab.ts';

test.describe('Setup and signing in', { tag: '@setup' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://images.unsplash.com/**', route =>
      route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
    );
  });

  test("Connect opens the setup's wizard with a code for a phone, and the kiosk signs in with its own verifier once the phone is back", async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const { spotifySignIns } = await fakeCountdownServer(page, null);
    const exchanges: URLSearchParams[] = [];
    await page.route('https://accounts.spotify.com/api/token', route => {
      exchanges.push(new URLSearchParams(route.request().postData() ?? ''));
      return route.fulfill({ json: { access_token: 'a', refresh_token: 'r', expires_in: 3600 } });
    });
    await page.route('https://api.spotify.com/v1/me', route =>
      route.fulfill({ json: { id: 'max', display_name: 'Max', images: [] } })
    );
    await openSpotifyTab(page);
    await page.getByRole('button', { name: 'Connect Spotify' }).click();

    // Nothing of Spotify's own sign-in on the kiosk: the setup's wizard, with a code for the phone, of the settings
    // site's sign-in page.
    const dialog = page.getByRole('dialog', { name: 'Add person' });
    await expect(dialog.getByRole('img', { name: 'Sign in to Spotify' })).toBeVisible();
    expect(page.url()).not.toContain('accounts.spotify.com');
    await expect.poll(() => spotifySignIns.started.length).toBe(1);
    const [asked] = spotifySignIns.started;
    expect(asked).toMatchObject({ client_id: getClientId(), code_challenge: expect.stringMatching(/^[\w-]{43}$/) });
    expect(asked).not.toHaveProperty('code_verifier');

    spotifySignIns.phoneComesBack({ code: 'the-code' });
    // The kiosk has signed them in, and the wizard goes on. A read that lands in a reload is thrown out, and the next
    // one answers.
    await expect
      .poll(async () => {
        try {
          return await page.evaluate(() => localStorage.getItem('maxmix.people'));
        } catch {
          return null;
        }
      })
      .toContain('"max"');
    const [exchange] = exchanges;
    expect(exchange?.get('code')).toBe('the-code');
    expect(exchange?.get('redirect_uri')).toBe(SPOTIFY_REDIRECT);
    // The verifier the kiosk kept is the one its challenge was made from.
    const verifier = exchange?.get('code_verifier') ?? '';
    // Worked out here, not in the page, which may be in the middle of that reload.
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    expect(challenge).toBe(asked?.['code_challenge']);
  });
});
