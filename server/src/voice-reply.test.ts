// @vitest-environment node
/* eslint-disable unicorn/prefer-event-target -- A child process and an HTTP response are EventEmitters, so the stand-ins are. */
/* eslint-disable sonarjs/no-clear-text-protocols, sonarjs/no-hardcoded-ip -- made-up addresses on a home network, where the speakers fetch over plain http */
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceActivity } from '../../shared/src/voice.ts';
import type { Recorder } from './tablet-stream.ts';
import { firstSound, parseReplySettings, REPLY_PATH, ReplyRecording, VoiceReply, wavHeader } from './voice-reply.ts';

/** A pw-record that the test feeds; `killed` once the recording ended it. */
function fakeRecorder() {
  const stdout = new EventEmitter();
  const process = new EventEmitter();
  const recorder = {
    stdout: { on: (event: 'data', listener: (chunk: Buffer) => void) => stdout.on(event, listener) },
    on: (event: 'close' | 'error', listener: () => void) => process.on(event, listener),
    kill: vi.fn(),
    feed: (chunk: Buffer) => stdout.emit('data', chunk)
  };
  return recorder satisfies Recorder;
}

/** 16-bit stereo frames with these left/right samples. */
const pcm = (...samples: number[]) => {
  const buffer = Buffer.alloc(samples.length * 2);
  for (const [index, sample] of samples.entries()) buffer.writeInt16LE(sample, index * 2);
  return buffer;
};

/** A response that keeps what is written to it. */
function fakeResponse() {
  const response = new EventEmitter() as EventEmitter & {
    status?: number;
    body: Buffer[];
    ended: boolean;
    writeHead: (status: number) => unknown;
    write: (chunk: Buffer) => boolean;
    end: () => unknown;
  };
  response.body = [];
  response.ended = false;
  response.writeHead = status => {
    response.status = status;
    return response;
  };
  response.write = chunk => {
    response.body.push(chunk);
    return true;
  };
  response.end = () => {
    response.ended = true;
    return response;
  };
  return response;
}
const asResponse = (response: ReturnType<typeof fakeResponse>) => response as unknown as ServerResponse;
const audioOf = (response: ReturnType<typeof fakeResponse>) => Buffer.concat(response.body.slice(1));

describe('parseReplySettings', () => {
  it('reads the reply room and its volume', () => {
    const text = 'LVA_NAME=Kitchen tablet\nLVA_REPLY_ROOM=Kitchen\nLVA_REPLY_VOLUME=35\n';
    expect(parseReplySettings(text)).toEqual({ room: 'Kitchen', volume: 35 });
  });

  it('has no reply room without one, and a quiet volume when it says none', () => {
    expect(parseReplySettings('LVA_REPLY_ROOM=\nLVA_REPLY_VOLUME=20\n')).toBeNull();
    expect(parseReplySettings('LVA_NAME=x\n')).toBeNull();
    expect(parseReplySettings('LVA_REPLY_ROOM=Living Room\n')).toEqual({ room: 'Living Room', volume: 20 });
    expect(parseReplySettings('LVA_REPLY_ROOM=Kitchen\nLVA_REPLY_VOLUME=400\n')).toEqual({
      room: 'Kitchen',
      volume: 100
    });
  });
});

describe('wavHeader', () => {
  it('describes 16-bit stereo at 44.1 kHz of unknown length', () => {
    const header = wavHeader();
    expect(header).toHaveLength(44);
    expect(header.toString('ascii', 0, 4)).toBe('RIFF');
    expect(header.toString('ascii', 8, 12)).toBe('WAVE');
    expect(header.toString('ascii', 12, 16)).toBe('fmt ');
    expect(header.readUInt16LE(22)).toBe(2);
    expect(header.readUInt32LE(24)).toBe(44_100);
    expect(header.toString('ascii', 36, 40)).toBe('data');
  });
});

describe('firstSound', () => {
  it('finds the first frame with sound in it', () => {
    expect(firstSound(pcm(0, 3, -10, 0, 0, 500, 7, 7))).toBe(8);
    expect(firstSound(pcm(0, 0, 0, -20))).toBeNull();
  });
});

describe('ReplyRecording', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('leaves out the silence before the answer, and streams the rest to a speaker until it is over', () => {
    const recorder = fakeRecorder();
    const recording = new ReplyRecording(() => recorder);
    recorder.feed(pcm(0, 0, 0, 0));
    recorder.feed(pcm(0, 0, 900, 900));
    const speaker = fakeResponse();
    recording.serve(asResponse(speaker));
    expect(speaker.body[0]).toEqual(wavHeader());
    recorder.feed(pcm(800, 800));
    expect(audioOf(speaker)).toEqual(pcm(900, 900, 800, 800));
    expect(speaker.ended).toBe(false);

    recording.finish();
    vi.runAllTimers();
    expect(speaker.ended).toBe(true);
    expect(recorder.kill).toHaveBeenCalled();

    // A speaker that comes after gets all of it.
    const late = fakeResponse();
    recording.serve(asResponse(late));
    expect(audioOf(late)).toEqual(pcm(900, 900, 800, 800));
    expect(late.ended).toBe(true);
  });
});

const KITCHEN = { host: '192.168.0.161', playerId: 'RINCON_74CA60A95AE001400', householdId: 'Sonos_abc' };

const activity = (state: VoiceActivity['state']): VoiceActivity => ({ state, heard: null, reply: null });

function voiceReply(settings: string) {
  const recorders: ReturnType<typeof fakeRecorder>[] = [];
  const playClip = vi.fn(() => Promise.resolve());
  const reply = new VoiceReply({
    readSettings: () => Promise.resolve(settings),
    roomSpeaker: room => Promise.resolve({ ...KITCHEN, host: room === 'Kitchen' ? KITCHEN.host : '192.168.0.9' }),
    playClip,
    baseUrl: () => 'http://192.168.0.222:6330',
    record: () => {
      const recorder = fakeRecorder();
      recorders.push(recorder);
      return recorder;
    }
  });
  return { reply, recorders, playClip };
}

describe('VoiceReply', () => {
  it('records from the thinking on and has the reply room play the answer as a clip', async () => {
    const { reply, recorders, playClip } = voiceReply('LVA_REPLY_ROOM=Kitchen\nLVA_REPLY_VOLUME=25\n');
    reply.onActivity(activity('listening'));
    expect(recorders).toHaveLength(0);
    reply.onActivity(activity('thinking'));
    expect(recorders).toHaveLength(1);
    reply.onActivity(activity('speaking'));
    await vi.waitFor(() => {
      expect(playClip).toHaveBeenCalledWith(KITCHEN, `http://192.168.0.222:6330${REPLY_PATH}?n=1`, 25);
    });
    expect(recorders).toHaveLength(1);

    recorders[0]?.feed(pcm(1000, 1000));
    reply.onActivity(activity('idle'));
    // The speaker comes for it after the answer was said.
    const speaker = fakeResponse();
    expect(reply.handle({ url: `${REPLY_PATH}?n=1`, method: 'GET' } as never, asResponse(speaker))).toBe(true);
    expect(audioOf(speaker)).toEqual(pcm(1000, 1000));
  });

  it('plays nothing without a reply room', async () => {
    const { reply, recorders, playClip } = voiceReply('LVA_REPLY_ROOM=\n');
    reply.onActivity(activity('thinking'));
    reply.onActivity(activity('speaking'));
    await vi.waitFor(() => {
      expect(recorders[0]?.kill).toHaveBeenCalled();
    });
    expect(playClip).not.toHaveBeenCalled();
  });

  it('answers only its own path', () => {
    const { reply } = voiceReply('');
    const other = fakeResponse();
    expect(reply.handle({ url: '/tablet.flac', method: 'GET' } as never, asResponse(other))).toBe(false);
    const none = fakeResponse();
    expect(reply.handle({ url: REPLY_PATH, method: 'GET' } as never, asResponse(none))).toBe(true);
    expect(none.status).toBe(404);
  });
});
