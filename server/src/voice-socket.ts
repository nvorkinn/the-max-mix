// The WebSocket at /voice: what the kiosk's voice assistant, Linux Voice Assistant (image/README.md), is doing, for the
// app to show. The assistant's peripheral WebSocket (127.0.0.1:6055, its version 1 API) checks nothing and takes
// commands, so the app never talks to it directly: it connects here, on the service's origin-checked socket, and this
// follows the assistant's events and sends every app connection the activity they add up to (shared/src/voice.ts),
// once on connecting and again after every change. Nothing the app sends is passed on. The assistant restarting, or not
// running at all, closes its socket; this reports idle and connects again on its own.
import { WebSocket } from 'ws';
import { VOICE_IDLE, voiceMessage } from '../../shared/src/voice.ts';
import type { VoiceActivity } from '../../shared/src/voice.ts';
import { textOf } from './soloist-socket.ts';

export { VOICE_PATH } from '../../shared/src/voice.ts';

// The --peripheral-host and --peripheral-port image/rootfs/usr/local/lib/the-max-mix/voice-assistant starts it with.
const ASSISTANT_URL = 'ws://127.0.0.1:6055';
/** How long to wait before connecting to the assistant again once it went away (or was not running). */
const ASSISTANT_RETRY_MS = 5000;

/** The `text` of an event's data: stt_text and tts_text carry one. */
function eventText(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const { text } = data as Record<string, unknown>;
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : null;
}

/**
 * The activity after one of the assistant's events ({"event", "data"}); the same object for an event that changes
 * nothing the app shows (timers, volume, the snapshot on connecting and anything that is not an event).
 */
export function nextActivity(activity: VoiceActivity, text: string): VoiceActivity {
  let message: unknown;
  try {
    message = JSON.parse(text) as unknown;
  } catch {
    return activity;
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return activity;
  const { event, data } = message as Record<string, unknown>;
  switch (event) {
    case 'wake_word_detected':
    case 'listening': {
      // A new request (or the next one in a conversation): what was said before goes.
      return activity.state === 'listening' ? activity : { state: 'listening', heard: null, reply: null };
    }
    case 'stt_text': {
      return { ...activity, heard: eventText(data) };
    }
    case 'thinking': {
      return { ...activity, state: 'thinking' };
    }
    case 'tts_text': {
      return { ...activity, reply: eventText(data) };
    }
    case 'tts_speaking': {
      return { ...activity, state: 'speaking' };
    }
    case 'pipeline_error': {
      return { ...activity, state: 'error' };
    }
    case 'tts_finished':
    case 'idle':
    case 'disconnected': {
      return activity.state === 'idle' && activity.heard === null && activity.reply === null ? activity : VOICE_IDLE;
    }
    default: {
      return activity;
    }
  }
}

function send(socket: WebSocket, text: string): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(text);
}

type Connect = (url: string) => WebSocket;

/**
 * Follows the assistant's WebSocket while any app connection is open or anything on the Pi follows it (voice-reply.ts
 * does, all the time), and tells them what it is doing.
 */
export class VoiceBridge {
  readonly #apps = new Set<WebSocket>();
  readonly #followers = new Set<(activity: VoiceActivity) => void>();
  readonly #url: string;
  readonly #connect: Connect;
  readonly #retryMs: number;
  #assistant: WebSocket | null = null;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #activity: VoiceActivity = VOICE_IDLE;

  constructor(options: { url?: string; connect?: Connect; retryMs?: number } = {}) {
    this.#url = options.url ?? ASSISTANT_URL;
    this.#connect = options.connect ?? (url => new WebSocket(url));
    this.#retryMs = options.retryMs ?? ASSISTANT_RETRY_MS;
  }

  #open(): void {
    this.#retry = undefined;
    const assistant = this.#connect(this.#url);
    this.#assistant = assistant;
    assistant.on('message', data => {
      this.#set(nextActivity(this.#activity, textOf(data)));
    });
    assistant.on('error', () => {
      // A close follows, which connects again.
    });
    assistant.on('close', () => {
      if (this.#assistant !== assistant) return;
      this.#assistant = null;
      this.#set(VOICE_IDLE);
      if (this.#isWanted) {
        this.#retry = setTimeout(() => {
          this.#open();
        }, this.#retryMs);
      }
    });
  }

  #set(activity: VoiceActivity): void {
    if (activity === this.#activity) return;
    this.#activity = activity;
    const text = voiceMessage(activity);
    for (const app of this.#apps) send(app, text);
    for (const follower of this.#followers) follower(activity);
  }

  get #isWanted(): boolean {
    return this.#apps.size > 0 || this.#followers.size > 0;
  }

  #stop(): void {
    clearTimeout(this.#retry);
    this.#retry = undefined;
    const assistant = this.#assistant;
    this.#assistant = null;
    this.#activity = VOICE_IDLE;
    assistant?.close();
  }

  /** Hands `follower` the activity after every change, from now on. */
  follow(follower: (activity: VoiceActivity) => void): void {
    this.#followers.add(follower);
    if (!this.#assistant && this.#retry === undefined) this.#open();
  }

  /** Takes on one app connection until it closes. */
  add(app: WebSocket): void {
    this.#apps.add(app);
    const leave = () => {
      this.#apps.delete(app);
      if (!this.#isWanted) this.#stop();
    };
    app.on('close', leave);
    app.on('error', leave);
    send(app, voiceMessage(this.#activity));
    if (!this.#assistant && this.#retry === undefined) this.#open();
  }
}
