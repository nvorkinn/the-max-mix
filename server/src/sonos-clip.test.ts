// @vitest-environment node
/* eslint-disable sonarjs/no-clear-text-protocols -- the speakers fetch the answers over plain http on the home network */
/* eslint-disable sonarjs/no-hardcoded-ip -- addresses on the home network */
import { describe, expect, it } from 'vitest';
import { loadClipCommand } from './sonos-clip.ts';

describe('loadClipCommand', () => {
  it('asks the one player for a clip of the stream, at the volume', () => {
    const speaker = { host: '192.168.0.161', playerId: 'RINCON_74CA60A95AE001400', householdId: 'Sonos_abc' };
    expect(JSON.parse(loadClipCommand(speaker, 'http://192.168.0.222:6330/voice-reply.wav?n=1', 20))).toEqual([
      {
        namespace: 'audioClip:1',
        command: 'loadAudioClip',
        playerId: 'RINCON_74CA60A95AE001400',
        householdId: 'Sonos_abc'
      },
      {
        name: 'Voice assistant',
        appId: 'org.vorkinn.the-max-mix',
        streamUrl: 'http://192.168.0.222:6330/voice-reply.wav?n=1',
        volume: 20,
        clipType: 'CUSTOM',
        priority: 'HIGH'
      }
    ]);
  });
});
