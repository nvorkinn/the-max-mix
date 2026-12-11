import type { StoredBikes } from 'countdown-api';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { BIKES_POLL_MS, readBikes } from './bikes';
import { useBikes } from './useBikes';

vi.mock('./bikes', async original => ({ ...(await original<typeof import('./bikes')>()), readBikes: vi.fn() }));

const [midtown, oslo] = fixture.positions.map(position => position.value as StoredBikes);
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(readBikes).mockResolvedValue(midtown ?? null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(readBikes).mockReset();
});

describe('useBikes', () => {
  it('reads the bikes at once and again every minute while showing', async () => {
    const { result } = renderHook(() => useBikes(true));
    expect(result.current).toBeNull();
    await settle();
    expect(result.current).toBe(midtown);
    vi.mocked(readBikes).mockResolvedValue(oslo ?? null);
    await act(() => vi.advanceTimersByTimeAsync(BIKES_POLL_MS - 1));
    expect(readBikes).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current).toBe(oslo);
    expect(readBikes).toHaveBeenCalledTimes(2);
  });

  it('stops reading while hidden, keeps what it had, and reads at once when shown again', async () => {
    const { result, rerender } = renderHook(({ showing }) => useBikes(showing), { initialProps: { showing: true } });
    await settle();
    rerender({ showing: false });
    await act(() => vi.advanceTimersByTimeAsync(BIKES_POLL_MS * 5));
    expect(readBikes).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(midtown);
    vi.mocked(readBikes).mockResolvedValue(null);
    rerender({ showing: true });
    await settle();
    expect(readBikes).toHaveBeenCalledTimes(2);
    expect(result.current).toBeNull();
  });

  it('asks nothing before it first shows', async () => {
    renderHook(() => useBikes(false));
    await act(() => vi.advanceTimersByTimeAsync(BIKES_POLL_MS * 2));
    expect(readBikes).not.toHaveBeenCalled();
  });
});
