// The voice assistant's answers, on one speaker: the Sonos room next to the kiosk (LVA_REPLY_ROOM in its settings.env),
// never the music's other speakers. Linux Voice Assistant plays every answer into kiosk_voice, a sink nothing plays
// (50-kiosk-voice.conf). From the moment it starts thinking about an answer, this records that sink (pw-record), and once
// it speaks, has the reply room play the recording as an audio clip (sonos-clip.ts), streamed as a WAV while it is still
// being recorded, the silence before the first sound left out; the recording ends when the answer has been said. Without
// a reply room an answer is only shown on the screen.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { VoiceActivity } from '../../shared/src/voice.ts';
import { CHANNELS, RATE } from './flac.ts';
import type { ClipSpeaker } from './sonos-clip.ts';
import type { Recorder } from './tablet-stream.ts';

/** Linux Voice Assistant's settings (usr/local/lib/the-max-mix/voice-assistant writes them on its first start). */
const VOICE_SETTINGS = '/data/voice-assistant/settings.env';
/** The sink Linux Voice Assistant plays into (node.name in 50-kiosk-voice.conf). */
const VOICE_SINK = 'kiosk_voice';
const PW_RECORD = '/usr/bin/pw-record';
export const REPLY_PATH = '/voice-reply.wav';
/** The answers' volume on the reply room when settings.env does not say. */
const DEFAULT_VOLUME = 20;
/** How long to keep recording once the answer has been said: mpv's last sound can still be on its way. */
const TAIL_MS = 400;
/** The longest answer recorded, in case the assistant never says it is done. */
const LONGEST_MS = 60_000;
/** A sample this loud or louder is sound; anything quieter before it is left out. */
const SOUND_LEVEL = 64;
const BYTES_PER_FRAME = CHANNELS * 2;

export interface ReplySettings {
  room: string;
  volume: number;
}

/** The reply room and its volume from settings.env's text; null without a room. */
export function parseReplySettings(text: string): ReplySettings | null {
  const values = new Map<string, string>();
  for (const line of text.split('\n')) {
    const match = /^(LVA_REPLY_ROOM|LVA_REPLY_VOLUME)=(.*)$/.exec(line.trim());
    if (match?.[1] && match[2] !== undefined) values.set(match[1], match[2].trim());
  }
  const room = values.get('LVA_REPLY_ROOM') ?? '';
  if (room === '') return null;
  const volume = values.get('LVA_REPLY_VOLUME') ?? '';
  return { room, volume: /^\d+$/.test(volume) ? Math.min(100, Number(volume)) : DEFAULT_VOLUME };
}

/** The header of a WAV stream of 16-bit stereo at RATE whose length is not known: as long as a WAV can say. */
export function wavHeader(): Buffer {
  const header = Buffer.alloc(44);
  const dataBytes = 0xff_ff_ff_ff - 36;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(0xff_ff_ff_ff, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * BYTES_PER_FRAME, 28);
  header.writeUInt16LE(BYTES_PER_FRAME, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

/** Where the first sound in 16-bit `pcm` starts, at a whole frame; null when it is all silence. */
export function firstSound(pcm: Buffer): number | null {
  for (let offset = 0; offset + 1 < pcm.length; offset += 2) {
    if (Math.abs(pcm.readInt16LE(offset)) >= SOUND_LEVEL) return offset - (offset % BYTES_PER_FRAME);
  }
  return null;
}

type StartRecorder = () => Recorder;

/** pw-record on what kiosk_voice plays, as raw 16-bit stereo at 44.1 kHz on its stdout. */
const startRecorder: StartRecorder = () => {
  const env: NodeJS.ProcessEnv = { LC_ALL: 'C' };
  const runtime = process.env['XDG_RUNTIME_DIR'];
  if (runtime) env['XDG_RUNTIME_DIR'] = runtime;
  return spawn(
    PW_RECORD,
    [
      '--target',
      VOICE_SINK,
      '-P',
      '{ stream.capture.sink=true }',
      '--rate',
      String(RATE),
      '--channels',
      String(CHANNELS),
      '--format',
      's16',
      '--latency',
      '20ms',
      '-'
    ],
    { env, stdio: ['ignore', 'pipe', 'ignore'] }
  );
};

/** One answer's recording: its sound from the first sound on, and the speakers fetching it, until it is over. */
export class ReplyRecording {
  private readonly recorder: Recorder;
  private readonly chunks: Buffer[] = [];
  private readonly listeners = new Set<ServerResponse>();
  private hasSound = false;
  private isOver = false;
  private readonly longest: ReturnType<typeof setTimeout>;

  constructor(start: StartRecorder = startRecorder) {
    this.recorder = start();
    this.recorder.stdout.on('data', chunk => {
      this.take(chunk);
    });
    const ended = () => {
      this.over();
    };
    this.recorder.on('close', ended);
    this.recorder.on('error', ended);
    this.longest = setTimeout(ended, LONGEST_MS);
  }

  private take(chunk: Buffer): void {
    let sound = chunk;
    if (!this.hasSound) {
      const start = firstSound(chunk);
      if (start === null) return;
      this.hasSound = true;
      sound = chunk.subarray(start);
    }
    this.chunks.push(sound);
    for (const response of this.listeners) response.write(sound);
  }

  private over(): void {
    if (this.isOver) return;
    this.isOver = true;
    clearTimeout(this.longest);
    this.recorder.kill();
    for (const response of this.listeners) response.end();
    this.listeners.clear();
  }

  /** Ends the recording once the last sound has had time to arrive. */
  finish(tailMs = TAIL_MS): void {
    setTimeout(() => {
      this.over();
    }, tailMs);
  }

  /** Sends the recording to a speaker: what it holds so far, then the rest as it comes, until it is over. */
  serve(response: ServerResponse): void {
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-cache', Connection: 'close' });
    response.write(wavHeader());
    for (const chunk of this.chunks) response.write(chunk);
    if (this.isOver) {
      response.end();
      return;
    }
    this.listeners.add(response);
    response.on('close', () => this.listeners.delete(response));
  }
}

export interface VoiceReplyDeps {
  /** settings.env's text; rejects when there is none. */
  readSettings: () => Promise<string>;
  /** The room's own speaker. */
  roomSpeaker: (room: string) => Promise<ClipSpeaker>;
  /** Has `speaker` play the audio at `url` as a clip at `volume`. */
  playClip: (speaker: ClipSpeaker, url: string, volume: number) => Promise<void>;
  /** Where speakers fetch REPLY_PATH from (the tablet's stream server), or null while the Pi has no address. */
  baseUrl: () => string | null;
  record?: StartRecorder;
}

/** Follows the voice assistant's activity and plays each answer on the reply room. */
export class VoiceReply {
  private readonly deps: VoiceReplyDeps;
  private recording: ReplyRecording | null = null;
  // The answer said last: a speaker can come for it after it is over.
  private previous: ReplyRecording | null = null;
  private isSent = false;
  private count = 0;

  /** Takes the assistant's activity after every change. */
  readonly onActivity = (activity: VoiceActivity): void => {
    switch (activity.state) {
      case 'thinking': {
        this.start();
        break;
      }
      case 'speaking': {
        this.start();
        void this.send();
        break;
      }
      default: {
        this.end();
      }
    }
  };

  constructor(deps: VoiceReplyDeps) {
    this.deps = deps;
  }

  private start(): void {
    if (this.recording) return;
    this.recording = new ReplyRecording(this.deps.record);
    this.isSent = false;
  }

  private end(): void {
    if (!this.recording) return;
    this.recording.finish();
    this.previous = this.recording;
    this.recording = null;
  }

  /** settings.env's text, or none when there is no such file. */
  private async settingsText(): Promise<string> {
    try {
      return await this.deps.readSettings();
    } catch {
      return '';
    }
  }

  private async send(): Promise<void> {
    if (this.isSent) return;
    this.isSent = true;
    const recording = this.recording;
    try {
      const settings = parseReplySettings(await this.settingsText());
      const base = this.deps.baseUrl();
      if (!settings || !base) {
        recording?.finish(0);
        return;
      }
      this.count += 1;
      await this.deps.playClip(
        await this.deps.roomSpeaker(settings.room),
        `${base}${REPLY_PATH}?n=${this.count}`,
        settings.volume
      );
    } catch (error) {
      console.warn(`voice reply: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Answers GET of REPLY_PATH with the answer being recorded, or the one before; false for any other request. */
  handle(request: IncomingMessage, response: ServerResponse): boolean {
    const path = (request.url ?? '').split('?', 1)[0];
    if (path !== REPLY_PATH || request.method !== 'GET') return false;
    const recording = this.recording ?? this.previous;
    if (recording) recording.serve(response);
    else response.writeHead(404).end();
    return true;
  }
}

export const readVoiceSettings = () => readFile(VOICE_SETTINGS, 'utf8');
