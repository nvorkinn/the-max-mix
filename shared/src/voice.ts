// What the kiosk's voice assistant (Linux Voice Assistant, image/README.md) is doing, as the app shows it. The Pi's server
// follows the assistant's own WebSocket and sends the app one of these on its /voice socket after every change
// (server/src/voice-socket.ts); the app reads them with `parseVoiceActivity`. The Pi's server and the app both import
// this file, so it imports nothing.

export const VOICE_PATH = '/voice';

/** Waiting for the wake word; hearing a request; waiting for Home Assistant's answer; saying it; or failing. */
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface VoiceActivity {
  state: VoiceState;
  /** What the assistant heard, once Home Assistant recognised it. */
  heard: string | null;
  /** The answer it is about to say or is saying. */
  reply: string | null;
}

export const VOICE_IDLE: VoiceActivity = { state: 'idle', heard: null, reply: null };

const STATES = new Set<string>(['idle', 'listening', 'thinking', 'speaking', 'error']);

const textOrNull = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** A /voice message as the activity it reports, or null for anything that is not one. */
export function parseVoiceActivity(data: unknown): VoiceActivity | null {
  if (typeof data !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { type, state, heard, reply } = value as Record<string, unknown>;
  return type === 'voice' && typeof state === 'string' && STATES.has(state)
    ? { state: state as VoiceState, heard: textOrNull(heard), reply: textOrNull(reply) }
    : null;
}

/** The /voice message that reports `activity`. */
export const voiceMessage = (activity: VoiceActivity) => JSON.stringify({ type: 'voice', ...activity });
