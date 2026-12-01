import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { COLOURED_ART_PNG, fakeAccount } from '../../../e2e/fake-spotify-account';
import type { Track } from '../types';
import { SpotifyRoom } from '../test/visual';
import { extractArtColours } from '../utils/colorExtractor';
import { coverPalette } from '../utils/themeColour';
import AlbumArtPlayer from './AlbumArtPlayer';
import TrackQueue from './TrackQueue';

/** The browser tests' Spotify account, with a coloured cover on every song. */
const COVER = `data:image/png;base64,${COLOURED_ART_PNG}`;
const { playback, queue } = fakeAccount(() => COVER);
const noop = () => {};

/** The Spotify tab playing the account's song, with `queued` beside it, in the colours Dynamic (on by default) takes from the cover. */
async function playing(queued: Track[]) {
  const colours = await extractArtColours(COVER);
  return render(
    <SpotifyRoom
      palette={colours ? coverPalette(colours.dominant, 'forest') : undefined}
      player={
        <AlbumArtPlayer
          playback={playback}
          isPlaying
          onPlayPause={noop}
          onNext={noop}
          onPrevious={noop}
          onSeek={noop}
          onVolumeChange={noop}
          onToggleShuffle={noop}
          onCycleRepeat={noop}
          controlsEnabled
          onOpenSpeakers={noop}
        />
      }
      panel={<TrackQueue queue={queued} onRetry={noop} onConnect={noop} onPlay={noop} onSearch={noop} />}
    />
  );
}

describe('AlbumArtPlayer', () => {
  it('plays a song beside its queue', async () => {
    const screen = await playing(queue);
    await expect.element(screen.getByRole('slider', { name: 'Playback position' })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: /^Play Starboy/ })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('player');
  });

  it('has a way into search in the queue’s place when nothing is queued', async () => {
    const screen = await playing([]);
    await expect.element(screen.getByRole('button', { name: 'Search for music' })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('player-empty-queue');
  });
});
