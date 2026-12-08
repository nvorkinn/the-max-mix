import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TouchscreenConfig } from 'countdown-api';
import { loadDeviceConfig } from '../../countdown/config';
import { KIOSK_SERVICE } from '../../utils/kioskService';
import { RESTART_WAIT_MS, useSetupTimezone } from './useSetupTimezone';

vi.mock('../../countdown/config', () => ({ loadDeviceConfig: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
const withZone = (timezone: string | null) =>
  vi.mocked(loadDeviceConfig).mockResolvedValue({ timezone } as TouchscreenConfig);
/** The kiosk's answer to POST /clock/timezone: 202 when the zone is new and the session restarts, 204 when not. */
const kioskAnswers = (status: number) => fetchMock.mockResolvedValue(new Response(null, { status }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal('fetch', fetchMock);
  withZone('America/New_York');
  kioskAnswers(204);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('useSetupTimezone', () => {
  it('does nothing until Location is done', () => {
    const { result } = renderHook(() => useSetupTimezone(false));
    expect(result.current).toBe(false);
    expect(loadDeviceConfig).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gets the config again once Location is done and sets the kiosk to its time zone', async () => {
    const { result, rerender } = renderHook(({ isPast }) => useSetupTimezone(isPast), {
      initialProps: { isPast: false }
    });
    rerender({ isPast: true });
    await waitFor(() => {
      expect(result.current).toBe(true);
    });
    expect(loadDeviceConfig).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${KIOSK_SERVICE}/clock/timezone`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ timezone: 'America/New_York' });
  });

  it('stays unsettled while the restart for a new zone is on its way, and gives up waiting after a while', async () => {
    kioskAnswers(202);
    const { result } = renderHook(() => useSetupTimezone(true));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    await act(() => vi.advanceTimersByTimeAsync(RESTART_WAIT_MS - 1000));
    expect(result.current).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(result.current).toBe(true);
  });

  it('is settled at once when the config has no zone (Location skipped), asking the kiosk nothing', async () => {
    withZone(null);
    const { result } = renderHook(() => useSetupTimezone(true));
    await waitFor(() => {
      expect(result.current).toBe(true);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is settled when the kiosk refuses the zone or does not answer, as off the Pi', async () => {
    kioskAnswers(422);
    const refused = renderHook(() => useSetupTimezone(true));
    await waitFor(() => {
      expect(refused.result.current).toBe(true);
    });
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const unanswered = renderHook(() => useSetupTimezone(true));
    await waitFor(() => {
      expect(unanswered.result.current).toBe(true);
    });
  });

  it('sets the zone once, however often the page renders', async () => {
    const { result, rerender } = renderHook(() => useSetupTimezone(true));
    rerender();
    rerender();
    await waitFor(() => {
      expect(result.current).toBe(true);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
