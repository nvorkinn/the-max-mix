// An audio clip on one Sonos speaker: the speaker plays it over whatever it plays (which dips while the clip plays) and
// no other speaker hears it, grouped or not. The voice assistant's answers go to the kiosk's reply room this way
// (voice-reply.ts). Clips are in Sonos's local control API, on the speaker itself: an HTTPS endpoint and a WebSocket on
// port 1443, with a self-signed certificate, and the API key Sonos publishes for local use. The player and household ids
// come from the speaker's UPnP side (sonos-library.ts). Proven on an Era 100
// (firmware 98.0), which also plays a clip whose stream is still being written, and ends it when the stream ends.
import { WebSocket } from 'ws';

const PORT = 1443;
/** The key Sonos's local control API takes from any app on the home network. */
const API_KEY = '123e4567-e89b-12d3-a456-426655440000';
const PROTOCOL = 'v1.api.smartspeaker.audio';
const APP_ID = 'org.vorkinn.the-max-mix';
const TIMEOUT_MS = 5000;

/** The speaker a clip plays on: its address, and the ids its local control API knows it by. */
export interface ClipSpeaker {
  host: string;
  playerId: string;
  householdId: string;
}

/** The loadAudioClip command that plays `url` on `speaker` at `volume` (0 to 100). */
export function loadClipCommand({ playerId, householdId }: ClipSpeaker, url: string, volume: number): string {
  return JSON.stringify([
    { namespace: 'audioClip:1', command: 'loadAudioClip', playerId, householdId },
    { name: 'Voice assistant', appId: APP_ID, streamUrl: url, volume, clipType: 'CUSTOM', priority: 'HIGH' }
  ]);
}

/** Plays the audio at `url` on `speaker` as a clip; resolves once the speaker took it. */
export function playClip(speaker: ClipSpeaker, url: string, volume: number): Promise<void> {
  const { host } = speaker;
  return new Promise<void>((resolve, reject) => {
    const socket = new WebSocket(`wss://${host}:${PORT}/websocket/api`, PROTOCOL, {
      headers: { 'X-Sonos-Api-Key': API_KEY },
      // The speaker's certificate is its own, signed by no one the Pi knows, for no name.
      rejectUnauthorized: false
    });
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error(`the speaker at ${host} did not take the clip`));
    }, TIMEOUT_MS);
    const done = (error?: Error) => {
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    socket.on('open', () => {
      socket.send(loadClipCommand(speaker, url, volume));
    });
    socket.on('message', (data: Buffer) => {
      const [header] = JSON.parse(data.toString('utf8')) as [{ success?: boolean; response?: string }?];
      if (header?.response !== 'loadAudioClip') return;
      done(header.success === false ? new Error(`the speaker at ${host} refused the clip`) : undefined);
    });
    socket.on('error', error => {
      done(error);
    });
  });
}
