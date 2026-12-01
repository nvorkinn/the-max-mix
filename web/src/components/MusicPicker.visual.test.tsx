import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { fakeAccount, PIXEL_GIF } from '../../../e2e/fake-spotify-account';
import { answerFetches, OpensOnTap, Tablet } from '../test/visual';
import MusicPicker from './MusicPicker';

// Signed in to the browser tests' Spotify account.
vi.mock('../spotify/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('../spotify/auth')>()),
  isSignedIn: () => true,
  getAccessToken: () => Promise.resolve('not-a-real-access-token')
}));

/** The fake account's playlists, with black covers, as Spotify's Web API lists them. */
const { playlists } = fakeAccount(() => `data:image/gif;base64,${PIXEL_GIF}`);

describe('MusicPicker', () => {
  it('lists Liked Songs and the playlists', async () => {
    answerFetches(request => {
      const { pathname } = new URL(request.url());
      if (pathname === '/v1/me') return { json: { id: 'max' } };
      if (pathname === '/v1/me/playlists') return { json: { items: playlists } };
      return null;
    });
    const screen = await render(
      // Over the tabs, as TabletView opens it.
      <Tablet>
        <OpensOnTap>
          <MusicPicker isOpen onClose={() => {}} onPlay={() => Promise.resolve()} disabled={false} />
        </OpensOnTap>
      </Tablet>
    );
    await screen.getByRole('button', { name: 'Open' }).click();
    const dialog = screen.getByRole('dialog', { name: 'Choose music' });
    await expect.element(dialog.getByRole('button', { name: /Deep Focus/ })).toBeVisible();
    await expect(dialog).toMatchScreenshot('music-picker');
  });
});
