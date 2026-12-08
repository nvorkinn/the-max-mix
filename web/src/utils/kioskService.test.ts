import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWebSocket, latestFakeSocket, resetFakeSockets } from '../test/fakeWebSocket';
import { fetchUpdateStatus, openUpdateStream, parseUpdateEvent, parseUpdateStatus } from './kioskService';

describe('parseUpdateEvent', () => {
  it('reads the frames the kiosk sends', () => {
    expect(parseUpdateEvent('{"type":"log","line":"a"}')).toEqual({ type: 'log', line: 'a' });
    expect(parseUpdateEvent('{"type":"error","line":"b"}')).toEqual({ type: 'error', line: 'b' });
    expect(parseUpdateEvent('{"type":"status","state":"installing"}')).toEqual({ type: 'status', state: 'installing' });
    expect(parseUpdateEvent('{"type":"status","state":"installed","message":"v2+abc"}')).toEqual({
      type: 'status',
      state: 'installed',
      message: 'v2+abc'
    });
    expect(parseUpdateEvent('{"type":"status","state":"done","message":"Nothing needed a restart."}')).toEqual({
      type: 'status',
      state: 'done',
      message: 'Nothing needed a restart.'
    });
  });

  it('ignores anything else', () => {
    for (const frame of [
      'not json',
      '5',
      'null',
      '{}',
      '{"type":"log"}',
      '{"type":"log","line":3}',
      '{"type":"status","state":"sleeping"}',
      '{"type":"status","state":"restarting"}',
      '{"type":"other","line":"x"}',
      new ArrayBuffer(2)
    ]) {
      expect(parseUpdateEvent(frame)).toBeNull();
    }
  });
});

describe('openUpdateStream', () => {
  beforeEach(() => {
    resetFakeSockets();
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });
  afterEach(() => vi.unstubAllGlobals());

  const handlers = () => ({ onOpen: vi.fn(), onEvent: vi.fn(), onClose: vi.fn() });

  it('connects to the update path of the kiosk service and reports what happens', () => {
    const h = handlers();
    openUpdateStream(h);
    const socket = latestFakeSocket();
    expect(socket.url).toBe('ws://127.0.0.1:7341/power/update');
    socket.open();
    socket.receive({ type: 'log', line: 'one' });
    socket.receive('garbage');
    socket.receive({ type: 'status', state: 'done' });
    socket.end();
    expect(h.onOpen).toHaveBeenCalledOnce();
    expect(h.onEvent.mock.calls).toEqual([[{ type: 'log', line: 'one' }], [{ type: 'status', state: 'done' }]]);
    expect(h.onClose).toHaveBeenCalledOnce();
  });

  it('closes the connection and goes quiet when asked to stop', () => {
    const h = handlers();
    const stop = openUpdateStream(h);
    const socket = latestFakeSocket();
    stop();
    expect(socket.isClosed).toBe(true);
    socket.open();
    socket.receive({ type: 'log', line: 'late' });
    socket.end();
    expect(h.onOpen).not.toHaveBeenCalled();
    expect(h.onEvent).not.toHaveBeenCalled();
    expect(h.onClose).not.toHaveBeenCalled();
  });
});

describe('fetchUpdateStatus', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads where the Pi’s software stands', async () => {
    const body = {
      channel: 'beta',
      current: 'v1.0.0-beta+a',
      installed: 'v1.0.0-beta.2+b',
      failed: '',
      busy: false,
      offeredAt: 1_700_000_000_000
    };
    const fetch = vi.fn(() => Promise.resolve(Response.json(body)));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchUpdateStatus()).resolves.toEqual({
      channel: 'beta',
      current: 'v1.0.0-beta+a',
      installed: 'v1.0.0-beta.2+b',
      failed: null,
      busy: false,
      offeredAt: 1_700_000_000_000
    });
    expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:7341/update/status', { signal: null });
  });

  it('is null when the service refuses or does not answer, and for anything else', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 })))
    );
    await expect(fetchUpdateStatus()).resolves.toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    );
    await expect(fetchUpdateStatus()).resolves.toBeNull();
    expect(parseUpdateStatus({ current: 'v1+a' })).toBeNull();
    expect(parseUpdateStatus(null)).toBeNull();
    expect(parseUpdateStatus({ busy: true, offeredAt: 'soon' })).toMatchObject({ busy: true, offeredAt: null });
  });
});
