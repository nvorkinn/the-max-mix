// The fake Spotify account of the browser tests, as it starts: what fake-spotify.ts serves the app through page.route,
// and what the visual tests (web/src/**/*.visual.test.tsx) hand the components it plays into. It runs in Node and in the
// browser alike, so it imports nothing of either.
import type { PlaybackState, SpotifyDevice, Track } from '../web/src/types.ts';

/** An opaque black 1x1 GIF, in base64, that stands in for every album cover and playlist image in the tests. */
export const PIXEL_GIF = 'R0lGODlhAQABAIAAAAAAAAAAACwAAAAAAQABAAACAkQBADs=';

/** A 2x2 PNG cover, in base64, orange on top and blue below, for tests that look at the tint read from the album art. */
export const COLOURED_ART_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGN4lmcDRAwaUSeACAAp+AW1zIuPjwAAAABJRU5ErkJggg==';

/**
 * Where an image is found, by its track's or playlist's id: on Unsplash for the e2e tests, which route every one of them
 * to PIXEL_GIF; a visual test, which cannot route, gives a data: URL instead.
 */
type ArtUrl = (id: string) => string;
const UNSPLASH: ArtUrl = id => `https://images.unsplash.com/${id}`;

export const track = (id: string, name: string, artist: string, durationMs: number, artUrl = UNSPLASH): Track => ({
  id,
  uri: `spotify:track:${id}`,
  name,
  artists: [{ name: artist }],
  duration_ms: durationMs,
  album: { images: [{ url: artUrl(id) }] }
});

/**
 * The account's state as it starts: one track playing on a Spotify Connect speaker, four queued, two playlists and two
 * songs played recently. Each call makes a new one, which fake-spotify.ts then changes as the page sends commands.
 */
export function fakeAccount(artUrl = UNSPLASH) {
  const song = (id: string, name: string, artist: string, durationMs: number) =>
    track(id, name, artist, durationMs, artUrl);
  const playback = {
    is_playing: true as boolean,
    shuffle_state: false as boolean,
    repeat_state: 'off' as 'off' | 'context' | 'track',
    progress_ms: 45_000,
    // Typed as a device, not as this one literal: which device is active changes when the page plays elsewhere.
    device: {
      id: 'test-speaker',
      name: 'Test speaker',
      is_active: true,
      is_restricted: false,
      supports_volume: true,
      volume_percent: 80
    } as SpotifyDevice,
    item: song('track-1', 'One More Time', 'Daft Punk', 320_000)
  } satisfies PlaybackState;
  const queue = [
    song('queue-1', 'Starboy', 'The Weeknd, Daft Punk', 230_000),
    song('queue-2', 'Levitating', 'Dua Lipa', 203_000),
    song('queue-3', 'Music Sounds Better with You', 'Stardust', 260_000),
    song('queue-4', 'Midnight City', 'M83', 244_000)
  ];
  const playlists = [
    {
      uri: 'spotify:playlist:friday',
      name: 'Friday Mix',
      owner: { display_name: 'Max' },
      images: [{ url: artUrl('friday') }]
    },
    {
      uri: 'spotify:playlist:focus',
      name: 'Deep Focus',
      owner: { display_name: 'Spotify' },
      images: [{ url: artUrl('focus') }]
    }
  ];
  const recentlyPlayed = [
    { track: { ...song('recent-1', 'Get Lucky', 'Daft Punk', 248_000), uri: 'spotify:track:recent1' }, context: null },
    { track: { ...song('recent-2', 'Blinding Lights', 'The Weeknd', 200_000), uri: 'spotify:track:recent2' } }
  ];
  return { playback, queue, playlists, recentlyPlayed };
}

/**
 * What Spotify's search finds in the account for `query`: the queued songs and the playlists whose names hold it, each
 * song on an album of its own, and among the playlists a null, as Spotify sends.
 */
export function searchAnswer(
  { queue, playlists }: Pick<ReturnType<typeof fakeAccount>, 'queue' | 'playlists'>,
  query: string
) {
  const wanted = query.toLowerCase();
  const songs = queue.filter(({ name = '' }) => name.toLowerCase().includes(wanted));
  return {
    tracks: { items: songs.map(song => ({ ...song, album: { ...song.album, uri: `spotify:album:${song.id}` } })) },
    albums: { items: [] },
    playlists: { items: [null, ...playlists.filter(({ name }) => name.toLowerCase().includes(wanted))] }
  };
}
