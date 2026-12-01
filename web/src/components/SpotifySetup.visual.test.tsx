import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Tab } from '../test/visual';
import SpotifySetup from './SpotifySetup';

/** The Spotify tab before anyone has signed in, laid out as TabletView lays it out. */
const signedOut = () =>
  render(
    <Tab>
      <div className="room-frame">
        <main className="listening-room is-setup">
          <section className="player-section">
            <SpotifySetup offline={false} signInError={null} onDetails={() => {}} />
          </section>
        </main>
      </div>
    </Tab>
  );

describe('SpotifySetup', () => {
  it('fits the 10.1 inch screen', async () => {
    const screen = await signedOut();
    await expect.element(screen.getByRole('button', { name: 'Connect Spotify' })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('setup');
  });

  it('fits a short window', async () => {
    await page.viewport(1024, 280);
    const screen = await signedOut();
    await expect.element(screen.getByRole('button', { name: 'Connect Spotify' })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('setup-short-window');
  });
});
