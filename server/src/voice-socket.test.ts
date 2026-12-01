// @vitest-environment node
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { VOICE_IDLE } from '../../shared/src/voice.ts';
import type { VoiceActivity } from '../../shared/src/voice.ts';
import { attachUpdateSocket } from './update-socket.ts';
import { nextActivity, VOICE_PATH, VoiceBridge } from './voice-socket.ts';

const ORIGIN = 'https://the-max-mix.vorkinn.org';
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0).toReversed()) close();
});

const event = (name: string, data?: unknown) => JSON.stringify({ event: name, ...(data !== undefined && { data }) });

/** The activity after each of `events` in turn, from `from`. */
function after(from: VoiceActivity, ...events: string[]): VoiceActivity {
  let activity = from;
  for (const text of events) activity = nextActivity(activity, text);
  return activity;
}

describe('nextActivity', () => {
  it('follows a request from the wake word to the answer said', () => {
    expect(after(VOICE_IDLE, event('wake_word_detected'))).toEqual({ state: 'listening', heard: null, reply: null });
    const heard = after(
      VOICE_IDLE,
      event('wake_word_detected'),
      event('listening'),
      event('stt_text', { text: ' Lights on ' })
    );
    expect(heard).toEqual({ state: 'listening', heard: 'Lights on', reply: null });
    const said = after(heard, event('thinking'), event('tts_text', { text: 'Done.' }), event('tts_speaking'));
    expect(said).toEqual({ state: 'speaking', heard: 'Lights on', reply: 'Done.' });
    expect(nextActivity(said, event('tts_finished'))).toEqual(VOICE_IDLE);
  });

  it('forgets the last exchange when the next request starts', () => {
    const said = { state: 'speaking', heard: 'Lights on', reply: 'Done.' } as const;
    expect(nextActivity(said, event('listening'))).toEqual({ state: 'listening', heard: null, reply: null });
  });

  it('reports an error, then idle', () => {
    const failed = after(
      VOICE_IDLE,
      event('wake_word_detected'),
      event('pipeline_error', { reason: 'stt-no-text-recognized' })
    );
    expect(failed.state).toBe('error');
    expect(nextActivity(failed, event('idle'))).toEqual(VOICE_IDLE);
    expect(nextActivity(failed, event('disconnected'))).toEqual(VOICE_IDLE);
  });

  it('keeps the same activity for anything that changes nothing shown', () => {
    const listening = after(VOICE_IDLE, event('listening'));
    for (const text of [
      event('listening'),
      event('snapshot', { muted: false }),
      event('volume_changed', { volume: 0.5 }),
      event('timer_ticking', { id: 'a' }),
      'not json',
      '[1]'
    ]) {
      expect(nextActivity(listening, text)).toBe(listening);
    }
    expect(nextActivity(VOICE_IDLE, event('idle'))).toBe(VOICE_IDLE);
  });
});

/** Stands in for the assistant's peripheral WebSocket; `emit` sends every client an event, `drop` closes them. */
async function fakeAssistant() {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  let connections = 0;
  server.on('connection', client => {
    connections += 1;
    client.send(event('snapshot', { muted: false, ha_connected: true }));
  });
  await new Promise(resolve => server.once('listening', resolve));
  const emit = (text: string) => {
    for (const client of server.clients) client.send(text);
  };
  const drop = () => {
    for (const client of server.clients) client.terminate();
  };
  closers.push(() => {
    drop();
    server.close();
  });
  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
    connections: () => connections,
    emit,
    drop
  };
}

async function service(assistantUrl: string): Promise<string> {
  const server = createServer();
  const bridge = new VoiceBridge({ url: assistantUrl, retryMs: 20 });
  attachUpdateSocket(server, ORIGIN, () => Promise.resolve(), {
    [VOICE_PATH]: connection => {
      bridge.add(connection);
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  closers.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}${VOICE_PATH}`;
}

/** An app connection that collects the states it is sent; `until(isDone)` waits for `isDone` to hold. */
function app(url: string) {
  const socket = new WebSocket(url, { origin: ORIGIN });
  const messages: Record<string, unknown>[] = [];
  const waiters: (() => void)[] = [];
  socket.on('message', data => {
    messages.push(JSON.parse((data as Buffer).toString('utf8')) as Record<string, unknown>);
    for (const wake of waiters.splice(0)) wake();
  });
  closers.push(() => {
    socket.terminate();
  });
  const until = (isDone: () => boolean) =>
    new Promise<void>(resolve => {
      const check = () => {
        if (isDone()) resolve();
        else waiters.push(check);
      };
      check();
    });
  return { messages, until };
}

/** Waits for `isDone` to hold, checking every 10 ms: for what the app is not sent a message about. */
async function waitFor(isDone: () => boolean): Promise<void> {
  await vi.waitFor(
    () => {
      if (!isDone()) throw new Error('not yet');
    },
    { interval: 10 }
  );
}

describe('VoiceBridge', () => {
  it('tells the app what the assistant is doing, and idle once it goes away', async () => {
    const assistant = await fakeAssistant();
    const { messages, until } = app(await service(assistant.url));
    await until(() => messages.length > 0);
    expect(messages[0]).toEqual({ type: 'voice', state: 'idle', heard: null, reply: null });

    await waitFor(() => assistant.connections() === 1);
    assistant.emit(event('wake_word_detected'));
    assistant.emit(event('stt_text', { text: 'Lights on' }));
    await until(() => messages.length >= 3);
    expect(messages.slice(1)).toEqual([
      { type: 'voice', state: 'listening', heard: null, reply: null },
      { type: 'voice', state: 'listening', heard: 'Lights on', reply: null }
    ]);

    assistant.drop();
    await until(() => messages.length >= 4);
    expect(messages[3]).toEqual({ type: 'voice', state: 'idle', heard: null, reply: null });
    // It connects again on its own.
    await waitFor(() => assistant.connections() === 2);
    assistant.emit(event('thinking'));
    await until(() => messages.length >= 5);
    expect(messages[4]).toMatchObject({ state: 'thinking' });
  });

  it('follows the assistant for the Pi itself, with no app connected', async () => {
    const assistant = await fakeAssistant();
    const bridge = new VoiceBridge({ url: assistant.url, retryMs: 20 });
    const seen: string[] = [];
    bridge.follow(activity => {
      seen.push(activity.state);
    });
    await waitFor(() => assistant.connections() === 1);
    assistant.emit(event('thinking'));
    await waitFor(() => seen.length > 0);
    expect(seen).toEqual(['thinking']);
    assistant.drop();
    await waitFor(() => assistant.connections() === 2);
    expect(seen).toEqual(['thinking', 'idle']);
  });

  it('greets a second app with the activity now', async () => {
    const assistant = await fakeAssistant();
    const url = await service(assistant.url);
    const first = app(url);
    await waitFor(() => assistant.connections() === 1);
    assistant.emit(event('thinking'));
    await first.until(() => first.messages.length >= 2);
    const second = app(url);
    await second.until(() => second.messages.length > 0);
    expect(second.messages[0]).toEqual({ type: 'voice', state: 'thinking', heard: null, reply: null });
  });
});
