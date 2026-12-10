import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetupStatus } from 'countdown-api';
import { deferred } from '../test/deferred';
import { readStatus } from './api';
import { POLL_MS, QUIET_FAILURES, useSetupPolling } from './useSetupPolling';

vi.mock('./api', () => ({ readStatus: vi.fn() }));

const SPOTIFY: SetupStatus = { step: 'spotify' };
const LOCATION: SetupStatus = { step: 'location' };
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(readStatus).mockResolvedValue(SPOTIFY);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useSetupPolling', () => {
  it('asks where the setup stands at once, then every couple of seconds, and hands each answer on', async () => {
    const onStatus = vi.fn();
    renderHook(() => useSetupPolling('a-device', true, onStatus));
    await advance(0);
    expect(readStatus).toHaveBeenCalledExactlyOnceWith('a-device');
    expect(onStatus).toHaveBeenCalledExactlyOnceWith(SPOTIFY);

    vi.mocked(readStatus).mockResolvedValue(LOCATION);
    await advance(POLL_MS - 1);
    expect(readStatus).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(readStatus).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenLastCalledWith(LOCATION);
  });

  it('says it is waiting for the touchscreen after three answers in a row fail, until one comes', async () => {
    vi.mocked(readStatus).mockResolvedValue(null);
    const onStatus = vi.fn();
    const { result } = renderHook(() => useSetupPolling('a-device', true, onStatus));
    await advance(0);
    await advance(POLL_MS * (QUIET_FAILURES - 2));
    expect(readStatus).toHaveBeenCalledTimes(QUIET_FAILURES - 1);
    expect(result.current.isQuiet).toBe(false);
    await advance(POLL_MS);
    expect(result.current.isQuiet).toBe(true);
    expect(onStatus).not.toHaveBeenCalled();

    vi.mocked(readStatus).mockResolvedValue(SPOTIFY);
    await advance(POLL_MS);
    expect(result.current.isQuiet).toBe(false);
    // The count starts again: two more failures say nothing.
    vi.mocked(readStatus).mockResolvedValue(null);
    await advance(POLL_MS * 2);
    expect(result.current.isQuiet).toBe(false);
  });

  it('asks nothing while it is not running, and stops when it no longer is', async () => {
    const onStatus = vi.fn();
    const { rerender, unmount } = renderHook(({ isRunning }) => useSetupPolling('a-device', isRunning, onStatus), {
      initialProps: { isRunning: false }
    });
    await advance(POLL_MS * 2);
    expect(readStatus).not.toHaveBeenCalled();
    rerender({ isRunning: true });
    await advance(0);
    expect(readStatus).toHaveBeenCalledTimes(1);
    rerender({ isRunning: false });
    await advance(POLL_MS * 2);
    expect(readStatus).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('drops an answer that comes after it stopped', async () => {
    const answer = deferred<SetupStatus | null>();
    vi.mocked(readStatus).mockReturnValue(answer.promise);
    const onStatus = vi.fn();
    const { unmount } = renderHook(() => useSetupPolling('a-device', true, onStatus));
    unmount();
    answer.resolve(SPOTIFY);
    await advance(POLL_MS);
    expect(onStatus).not.toHaveBeenCalled();
    expect(readStatus).toHaveBeenCalledTimes(1);
  });

  it('asks at once on refresh, and again straight after an answer that was already on its way', async () => {
    const onStatus = vi.fn();
    const { result } = renderHook(() => useSetupPolling('a-device', true, onStatus));
    await advance(0);
    expect(readStatus).toHaveBeenCalledTimes(1);
    act(() => result.current.refresh());
    await advance(0);
    expect(readStatus).toHaveBeenCalledTimes(2);
    // The next turn is counted from that answer.
    await advance(POLL_MS - 1);
    expect(readStatus).toHaveBeenCalledTimes(2);

    const slow = deferred<SetupStatus | null>();
    vi.mocked(readStatus).mockReturnValueOnce(slow.promise);
    await advance(1);
    expect(readStatus).toHaveBeenCalledTimes(3);
    act(() => result.current.refresh());
    expect(readStatus).toHaveBeenCalledTimes(3);
    slow.resolve(SPOTIFY);
    await advance(0);
    expect(readStatus).toHaveBeenCalledTimes(4);
  });

  it('follows the newest onStatus without asking afresh', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ onStatus }) => useSetupPolling('a-device', true, onStatus), {
      initialProps: { onStatus: first }
    });
    await advance(0);
    rerender({ onStatus: second });
    await advance(POLL_MS);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(readStatus).toHaveBeenCalledTimes(2);
  });
});
