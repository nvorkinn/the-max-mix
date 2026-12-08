import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { FakeWebSocket, fakeSocketCount, latestFakeSocket, resetFakeSockets } from '../test/fakeWebSocket';
import { STALLED_AFTER_MS, STATUS_EVERY_MS, useKioskUpdate } from './useKioskUpdate';

const kiosk = vi.hoisted(() => ({
  piVersion: vi.fn(),
  isRelease: (ref: string) => /^v\d/.test(ref),
  restartKiosk: vi.fn(),
  getDismissedOffer: vi.fn<() => number | null>(),
  setDismissedOffer: vi.fn()
}));
vi.mock('../utils/kiosk', () => kiosk);
const debug = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('../utils/debugLog', () => debug);

const flush = () => act(async () => {});

const OFFERED_AT = 1_700_000_000_000;
const STABLE = {
  channel: 'stable',
  current: 'v1.12.0+5a39e9a0',
  installed: null,
  failed: null,
  busy: false,
  offeredAt: null
};
/** The kiosk service's answer to GET /update/status from now on; null for a service that does not answer. */
const status = (body: Record<string, unknown> | null) => {
  const fetch = vi.fn(() =>
    body ? Promise.resolve(Response.json({ ...STABLE, ...body })) : Promise.reject(new TypeError('Failed to fetch'))
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
const WAITING = { installed: 'v1.13.0+bbbbbbb2', offeredAt: OFFERED_AT };

describe('useKioskUpdate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSockets();
    vi.stubGlobal('WebSocket', FakeWebSocket);
    status({});
    kiosk.piVersion.mockReturnValue({ ref: 'v1.12.0', commit: '5a39e9a' });
    kiosk.getDismissedOffer.mockReturnValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks its own service where the software stands, and nothing about the channel', async () => {
    const fetch = status({});
    const { result } = renderHook(() => useKioskUpdate(true));
    await flush();
    expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:7341/update/status', expect.anything());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fakeSocketCount()).toBe(0);
    expect(result.current).toMatchObject({
      version: { ref: 'v1.12.0', commit: '5a39e9a' },
      release: true,
      installed: null,
      failed: null,
      busy: false,
      isUpdating: false,
      countdown: false
    });
  });

  it('asks again every thirty seconds, and keeps the last answer when it cannot be had', async () => {
    vi.useFakeTimers();
    const fetch = status({ busy: true });
    const { result } = renderHook(() => useKioskUpdate(true));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.busy).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_EVERY_MS - 1));
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(fetch).toHaveBeenCalledTimes(2);

    status(null);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_EVERY_MS));
    expect(result.current.busy).toBe(true);
    status({ ...WAITING });
    await act(() => vi.advanceTimersByTimeAsync(STATUS_EVERY_MS));
    expect(result.current).toMatchObject({ busy: false, installed: 'v1.13.0+bbbbbbb2' });
  });

  it('asks nothing off the kiosk', async () => {
    vi.useFakeTimers();
    const fetch = status({});
    const { result } = renderHook(() => useKioskUpdate(false));
    await act(() => vi.advanceTimersByTimeAsync(STATUS_EVERY_MS * 3));
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ version: null, countdown: false });
  });

  it('names a Pi that runs no release by its commit, and takes the version from the service', async () => {
    kiosk.piVersion.mockReturnValue(null);
    status({ channel: 'stable', current: 'check+aaaaaaa111' });
    const { result } = renderHook(() => useKioskUpdate(true));
    await flush();
    expect(result.current).toMatchObject({ version: { ref: 'check', commit: 'aaaaaaa' }, release: false });
  });

  it('says what failed here before', async () => {
    status({ failed: 'v1.13.0+bbb' });
    const { result } = renderHook(() => useKioskUpdate(true));
    await flush();
    expect(result.current).toMatchObject({ failed: 'v1.13.0+bbb', countdown: false });
  });

  describe('the restart countdown', () => {
    it('shows when an installed update is offered', async () => {
      status(WAITING);
      const { result } = renderHook(() => useKioskUpdate(true));
      await flush();
      expect(result.current).toMatchObject({ installed: 'v1.13.0+bbbbbbb2', countdown: true });
      result.current.restartNow();
      expect(kiosk.restartKiosk).toHaveBeenCalledOnce();
    });

    it('does not show for an update that waits with no offer', async () => {
      status({ installed: 'v1.13.0+bbbbbbb2' });
      const { result } = renderHook(() => useKioskUpdate(true));
      await flush();
      expect(result.current.countdown).toBe(false);
    });

    it('Not now remembers the offer, and a later offer shows it again', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(OFFERED_AT + 5000);
      status(WAITING);
      const { result } = renderHook(() => useKioskUpdate(true));
      await flush();
      act(() => result.current.notNow());
      expect(kiosk.setDismissedOffer).toHaveBeenCalledWith(OFFERED_AT + 5000);
      expect(result.current).toMatchObject({ countdown: false, installed: 'v1.13.0+bbbbbbb2' });

      // Another visit: the offer was put off, so no countdown; the next night's offer brings it back.
      kiosk.getDismissedOffer.mockReturnValue(OFFERED_AT + 5000);
      const again = renderHook(() => useKioskUpdate(true));
      await flush();
      expect(again.result.current.countdown).toBe(false);
      status({ ...WAITING, offeredAt: OFFERED_AT + 86_400_000 });
      const tomorrow = renderHook(() => useKioskUpdate(true));
      await flush();
      expect(tomorrow.result.current.countdown).toBe(true);
    });
  });

  describe('while an update someone started streams', () => {
    const begin = async () => {
      const hook = renderHook(() => useKioskUpdate(true));
      await flush();
      act(() => hook.result.current.start());
      act(() => latestFakeSocket().open());
      return hook;
    };

    it('opens the update stream, checking first', async () => {
      const { result } = await begin();
      expect(latestFakeSocket().url).toBe('ws://127.0.0.1:7341/power/update');
      expect(result.current).toMatchObject({ isUpdating: true, progress: { state: 'checking' }, countdown: false });
    });

    it('writes each line to the debug console, and ends up to date when the kiosk is done', async () => {
      const { result } = await begin();
      act(() =>
        latestFakeSocket().receive({ type: 'log', line: '2026-11-04T20:00:00+0000 kiosk-update[1]: Checking' })
      );
      act(() => latestFakeSocket().receive({ type: 'error', line: 'No journal files were opened.' }));
      expect(debug.debugLog.mock.calls).toEqual([
        ['info', 'update', '2026-11-04T20:00:00+0000 kiosk-update[1]: Checking'],
        ['error', 'update', 'No journal files were opened.']
      ]);
      expect(result.current.isUpdating).toBe(true);
      act(() => latestFakeSocket().receive({ type: 'status', state: 'done', message: 'Up to date.' }));
      act(() => latestFakeSocket().end());
      expect(result.current).toMatchObject({ isUpdating: false, progress: { state: 'done' } });
    });

    it('installs with a bar in percent, then offers the restart at once and reads the status again', async () => {
      const { result } = await begin();
      act(() => latestFakeSocket().receive({ type: 'status', state: 'installing', message: 'v1.13.0+bbbbbbb2' }));
      expect(result.current.progress).toEqual({ state: 'installing', version: 'v1.13.0+bbbbbbb2' });
      act(() => latestFakeSocket().receive({ type: 'log', line: '… kiosk-update[1]: Update progress: 40% Copying' }));
      expect(result.current.percent).toBe(40);
      // Progress lines drive the bar only.
      expect(debug.debugLog).not.toHaveBeenCalled();
      const fetch = status(WAITING);
      act(() => latestFakeSocket().receive({ type: 'status', state: 'installed', message: 'v1.13.0+bbbbbbb2' }));
      act(() => latestFakeSocket().receive({ type: 'status', state: 'done' }));
      act(() => latestFakeSocket().end());
      expect(result.current).toMatchObject({
        isUpdating: false,
        installed: 'v1.13.0+bbbbbbb2',
        progress: { state: 'installed', version: 'v1.13.0+bbbbbbb2' },
        countdown: true
      });
      await flush();
      expect(fetch).toHaveBeenCalled();
      expect(result.current.countdown).toBe(true);
    });

    it('Not now straight after an install keeps the countdown away when the offer comes in', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(OFFERED_AT + 1000);
      const { result } = await begin();
      status(WAITING);
      act(() => latestFakeSocket().receive({ type: 'status', state: 'installed', message: 'v1.13.0+bbbbbbb2' }));
      expect(result.current.countdown).toBe(true);
      act(() => result.current.notNow());
      await flush();
      expect(result.current).toMatchObject({ countdown: false, installed: 'v1.13.0+bbbbbbb2' });
    });

    it('says when the update failed', async () => {
      const { result } = await begin();
      act(() =>
        latestFakeSocket().receive({ type: 'status', state: 'failed', message: 'rauc install ended with status 1.' })
      );
      act(() => latestFakeSocket().end());
      expect(result.current).toMatchObject({
        isUpdating: false,
        progress: { state: 'failed', message: 'rauc install ended with status 1.' },
        countdown: false
      });
    });

    it('says when the connection was lost before the end, and when the service never answered', async () => {
      const lost = await begin();
      act(() => latestFakeSocket().end());
      expect(lost.result.current).toMatchObject({ isUpdating: false, progress: { state: 'lost' } });

      const { result } = renderHook(() => useKioskUpdate(true));
      await flush();
      act(() => result.current.start());
      act(() => latestFakeSocket().end());
      expect(result.current).toMatchObject({ isUpdating: false, progress: { state: 'unanswered' } });
    });

    it('starting again closes the earlier stream, and leaving closes the last', async () => {
      const { result, unmount } = await begin();
      const first = latestFakeSocket();
      act(() => result.current.start());
      expect(first.isClosed).toBe(true);
      expect(fakeSocketCount()).toBe(2);
      const second = latestFakeSocket();
      unmount();
      expect(second.isClosed).toBe(true);
    });

    it('gives up after twenty minutes and closes the stream', async () => {
      vi.useFakeTimers();
      const { result } = await begin();
      const socket = latestFakeSocket();
      await act(() => vi.advanceTimersByTimeAsync(20 * 60 * 1000 + 1000));
      expect(result.current).toMatchObject({ isUpdating: false, progress: { state: 'gave-up' } });
      expect(socket.isClosed).toBe(true);
    });

    it('says the percentage has stood still after a while, until it moves again', async () => {
      vi.useFakeTimers();
      const { result } = await begin();
      act(() => latestFakeSocket().receive({ type: 'status', state: 'installing' }));
      act(() => latestFakeSocket().receive({ type: 'log', line: '… kiosk-update[1]: Update progress: 43% Checking' }));
      expect(result.current.isStalled).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(STALLED_AFTER_MS));
      expect(result.current).toMatchObject({ percent: 43, isStalled: true });
      act(() => latestFakeSocket().receive({ type: 'log', line: '… kiosk-update[1]: Update progress: 70% Copying' }));
      expect(result.current).toMatchObject({ percent: 70, isStalled: false });
    });
  });
});
