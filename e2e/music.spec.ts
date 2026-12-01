import { expect, test, type Page } from '@playwright/test';
import { fakeSpotify, PIXEL } from './fake-spotify.ts';
import { openSpotifyTab } from './spotify-tab.ts';

test.beforeEach(async ({ page }) => {
  await page.route('https://images.unsplash.com/**', route =>
    route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
  );
  await fakeSpotify(page);
});

const nowPlaying = (page: Page) => page.getByRole('region', { name: 'Now playing' });

async function openPicker(page: Page) {
  await openSpotifyTab(page);
  await expect(nowPlaying(page)).toContainText('One More Time');
  await page.getByRole('button', { name: 'Choose music' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose music' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('Choose music', { tag: '@music' }, () => {
  test('plays a playlist chosen on the screen, then a song found with the on-screen keyboard, carrying on with its album', async ({
    page
  }) => {
    await page.route('http://127.0.0.1:7341/**', route => route.fulfill({ status: 204 }));
    await page.addInitScript(() => {
      localStorage.setItem('maxmix.kiosk', 'true');
    });
    let dialog = await openPicker(page);
    const playlists = dialog.getByRole('list', { name: 'Playlists' });
    await expect(playlists.getByRole('button')).toHaveText(['Liked Songs', /Friday Mix/, /Deep Focus/]);
    await playlists.getByRole('button', { name: /Deep Focus/ }).click();
    await expect(dialog).toBeHidden();
    await expect(nowPlaying(page)).toContainText('First of spotify:playlist:focus');

    await page.getByRole('button', { name: 'Choose music' }).click();
    dialog = page.getByRole('dialog', { name: 'Choose music' });
    await dialog.getByRole('button', { name: 'Search' }).click();
    const keyboard = dialog.getByRole('group', { name: 'On-screen keyboard' });
    await expect(keyboard).toBeVisible();
    for (const key of ['s', 't', 'a', 'r']) {
      // eslint-disable-next-line no-await-in-loop -- one key after another, as a finger types
      await keyboard.getByRole('button', { name: key, exact: true }).click();
    }
    await expect(dialog.getByRole('searchbox', { name: 'Search Spotify' })).toHaveValue('star');
    const results = dialog.getByRole('list', { name: 'Search results' });
    await expect(results.getByRole('button')).toHaveText([/Starboy.*Song · The Weeknd, Daft Punk/]);
    // The dialog sits above the keyboard, so nothing found is hidden under it.
    const dialogBox = await dialog.boundingBox();
    const keyboardBox = await keyboard.boundingBox();
    expect((dialogBox?.y ?? 0) + (dialogBox?.height ?? 0)).toBeLessThanOrEqual(keyboardBox?.y ?? 0);
    await keyboard.getByRole('button', { name: 'Done' }).click();
    await expect(keyboard).toBeHidden();
    await results.getByRole('button', { name: /Starboy/ }).click();
    await expect(dialog).toBeHidden();
    await expect(nowPlaying(page)).toContainText('First of spotify:album:queue-1');
  });
});

test.describe('Search for music', { tag: '@music' }, () => {
  const screen = { width: 1280, height: 800 };
  test(`keeps one size whatever it shows at ${screen.width}x${screen.height}`, async ({ page }) => {
    await page.setViewportSize(screen);
    const dialog = await openPicker(page);
    await expect(dialog.getByRole('button', { name: /Deep Focus/ })).toBeVisible();
    const size = async () => {
      const box = await dialog.boundingBox();
      return { y: box?.y, height: box?.height };
    };
    const playlists = await size();
    await dialog.getByRole('button', { name: 'Search' }).click();
    const field = dialog.getByRole('searchbox', { name: 'Search Spotify' });
    expect(await size()).toEqual(playlists);
    await field.fill('e');
    await expect(dialog.getByRole('list', { name: 'Search results' })).toBeVisible();
    expect(await size()).toEqual(playlists);
    await field.fill('zzz');
    await expect(dialog).toContainText('Nothing found.');
    expect(await size()).toEqual(playlists);
  });
});
