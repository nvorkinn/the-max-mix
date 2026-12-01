import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { fakeAccount, PIXEL_GIF, searchAnswer } from '../../../e2e/fake-spotify-account';
import { answerFetches, boxOf, OpensOnTap, Tablet } from '../test/visual';
import MusicPicker from './MusicPicker';

// Signed in to the browser tests' Spotify account.
vi.mock('../spotify/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('../spotify/auth')>()),
  isSignedIn: () => true,
  getAccessToken: () => Promise.resolve('not-a-real-access-token')
}));

/**
 * The fake account, with black covers: its playlists, the songs played recently and what a search finds, as Spotify's
 * Web API sends them.
 */
const account = fakeAccount(() => `data:image/gif;base64,${PIXEL_GIF}`);

/** The picker opened over the tabs, as TabletView opens it, answered from the fake account. */
async function openPicker() {
  answerFetches(request => {
    const url = new URL(request.url());
    if (url.pathname === '/v1/me') return { json: { id: 'max' } };
    if (url.pathname === '/v1/me/playlists') return { json: { items: account.playlists } };
    if (url.pathname === '/v1/me/player/recently-played') return { json: { items: account.recentlyPlayed } };
    if (url.pathname === '/v1/search') return { json: searchAnswer(account, url.searchParams.get('q') ?? '') };
    return null;
  });
  const screen = await render(
    <Tablet>
      <OpensOnTap>
        <MusicPicker isOpen onClose={() => {}} onPlay={() => Promise.resolve()} disabled={false} />
      </OpensOnTap>
    </Tablet>
  );
  await screen.getByRole('button', { name: 'Open' }).click();
  return screen.getByRole('dialog', { name: 'Choose music' });
}

describe('MusicPicker', () => {
  it('lists Liked Songs and the playlists', async () => {
    const dialog = await openPicker();
    await expect.element(dialog.getByRole('button', { name: /Deep Focus/ })).toBeVisible();
    await expect(dialog).toMatchScreenshot('music-picker');
  });

  it('keeps one size whatever it shows: its lists, what a search finds, or that it found nothing', async () => {
    const dialog = await openPicker();
    await expect.element(dialog.getByRole('button', { name: /Deep Focus/ })).toBeVisible();
    const size = () => {
      const { top, height } = boxOf(dialog);
      return { top, height };
    };
    const playlists = size();

    await dialog.getByRole('button', { name: 'Recently played' }).click();
    await expect.element(dialog.getByRole('button', { name: /Blinding Lights/ })).toBeVisible();
    expect(size()).toEqual(playlists);

    await dialog.getByRole('button', { name: 'Search' }).click();
    const field = dialog.getByRole('searchbox', { name: 'Search Spotify' });
    await expect.element(field).toBeVisible();
    expect(size()).toEqual(playlists);
    await field.fill('e');
    await expect.element(dialog.getByRole('list', { name: 'Search results' })).toBeVisible();
    expect(size()).toEqual(playlists);
    await field.fill('zzz');
    await expect.element(dialog.getByText('Nothing found.')).toBeVisible();
    expect(size()).toEqual(playlists);
  });
});
