import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchSoloistAuth } from '../spotify/soloistSignIn';
import { useSoloistSignIn } from './useSoloistSignIn';

vi.mock('../spotify/soloistSignIn', () => ({ watchSoloistAuth: vi.fn() }));

/** Soloist as the hook watches it: `says` is Soloist saying whether it is signed in. */
function soloist() {
  const stop = vi.fn();
  let tell: ((isSignedIn: boolean) => void) | undefined;
  vi.mocked(watchSoloistAuth).mockImplementation(onAuth => {
    tell = onAuth;
    return stop;
  });
  return { stop, says: (isSignedIn: boolean) => act(() => tell?.(isSignedIn)) };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('useSoloistSignIn', () => {
  it('is not signed in, and does not watch, until asked to', () => {
    soloist();
    const { result } = renderHook(() => useSoloistSignIn(false));
    expect(result.current).toBe(false);
    expect(watchSoloistAuth).not.toHaveBeenCalled();
  });

  it('says Soloist is signed in as soon as it says so, and keeps that', () => {
    const { says } = soloist();
    const { result } = renderHook(() => useSoloistSignIn(true));
    // As it starts, before it restores the person's session.
    says(false);
    expect(result.current).toBe(false);
    says(true);
    expect(result.current).toBe(true);
    says(false);
    expect(result.current).toBe(true);
  });

  it('stops watching once no longer asked to', () => {
    const { stop } = soloist();
    const { rerender } = renderHook(({ isWatching }) => useSoloistSignIn(isWatching), {
      initialProps: { isWatching: true }
    });
    rerender({ isWatching: false });
    expect(stop).toHaveBeenCalledOnce();
  });
});
