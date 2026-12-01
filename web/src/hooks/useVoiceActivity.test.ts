import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWebSocket, fakeSocketCount, latestFakeSocket, resetFakeSockets } from '../test/fakeWebSocket';
import { useVoiceActivity, VOICE_RECONNECT_MS, VOICE_SOCKET } from './useVoiceActivity';

const voice = (state: string, heard: string | null = null, reply: string | null = null) => ({
  type: 'voice',
  state,
  heard,
  reply
});

describe('useVoiceActivity', () => {
  beforeEach(() => {
    resetFakeSockets();
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("follows the kiosk service's /voice socket", () => {
    const { result } = renderHook(() => useVoiceActivity(true));
    expect(latestFakeSocket().url).toBe(VOICE_SOCKET);
    expect(result.current.state).toBe('idle');
    act(() => {
      latestFakeSocket().receive(voice('speaking', 'Lights on', 'Done.'));
    });
    expect(result.current).toEqual({ state: 'speaking', heard: 'Lights on', reply: 'Done.' });
    act(() => {
      latestFakeSocket().receive('{"type":"bridge"}');
    });
    expect(result.current.state).toBe('speaking');
  });

  it('goes idle when the socket closes, and connects again', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useVoiceActivity(true));
    act(() => {
      latestFakeSocket().receive(voice('listening'));
    });
    act(() => {
      latestFakeSocket().end();
    });
    expect(result.current.state).toBe('idle');
    expect(fakeSocketCount()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(VOICE_RECONNECT_MS);
    });
    expect(fakeSocketCount()).toBe(2);
  });

  it('closes the socket when it is no longer used, without connecting again', () => {
    vi.useFakeTimers();
    const { unmount } = renderHook(() => useVoiceActivity(true));
    const socket = latestFakeSocket();
    unmount();
    expect(socket.isClosed).toBe(true);
    vi.advanceTimersByTime(VOICE_RECONNECT_MS * 2);
    expect(fakeSocketCount()).toBe(1);
  });

  it('connects to nothing off a kiosk', () => {
    const { result } = renderHook(() => useVoiceActivity(false));
    expect(fakeSocketCount()).toBe(0);
    expect(result.current.state).toBe('idle');
  });
});
