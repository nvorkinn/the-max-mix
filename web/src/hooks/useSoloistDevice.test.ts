import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kioskSoloistDevice } from '../countdown/registration';
import { useSoloistDevice } from './useSoloistDevice';

vi.mock('../countdown/registration', () => ({ kioskSoloistDevice: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
});

describe('useSoloistDevice', () => {
  it("is the name the Pi's service gives, asked once", async () => {
    vi.mocked(kioskSoloistDevice).mockResolvedValue('The Max Mix 4');
    const { result, rerender } = renderHook(() => useSoloistDevice());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('The Max Mix 4'));
    rerender();
    expect(kioskSoloistDevice).toHaveBeenCalledTimes(1);
  });

  it('stays null when the Pi cannot say', async () => {
    vi.mocked(kioskSoloistDevice).mockResolvedValue(null);
    const { result } = renderHook(() => useSoloistDevice());
    await waitFor(() => expect(kioskSoloistDevice).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });
});
