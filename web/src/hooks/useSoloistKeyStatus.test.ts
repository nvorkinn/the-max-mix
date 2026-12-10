import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as config from '../countdown/config';
import * as soloistKeys from '../countdown/soloistKeys';
import { SETUP_POLL_MS } from './useSetupStatus';
import { useSoloistKeyStatus } from './useSoloistKeyStatus';

function registered() {
  vi.spyOn(config, 'serverClient').mockReturnValue({ baseUrl: 'https://countdown.build', secret: 'a-device-secret' });
}

const waitPolls = (count: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(SETUP_POLL_MS * count);
  });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useSoloistKeyStatus', () => {
  it('asks nothing with no server to ask, or while not watching', async () => {
    const status = vi.spyOn(soloistKeys, 'soloistKeyStatus');
    const { result, rerender } = renderHook(({ isWatching }) => useSoloistKeyStatus(isWatching), {
      initialProps: { isWatching: true }
    });
    expect(result.current).toBeNull();
    registered();
    rerender({ isWatching: false });
    await waitPolls(3);
    expect(status).not.toHaveBeenCalled();
  });

  it('asks at once, then as often as the setup is asked, until a key saved on the phone shows', async () => {
    registered();
    const status = vi.spyOn(soloistKeys, 'soloistKeyStatus').mockResolvedValue('missing');
    const { result } = renderHook(() => useSoloistKeyStatus(true));
    await waitFor(() => expect(result.current).toBe('missing'));
    expect(status).toHaveBeenCalledOnce();
    await waitPolls(1);
    expect(status).toHaveBeenCalledTimes(2);
    // A missed answer keeps what the server said last.
    status.mockResolvedValue(null);
    await waitPolls(1);
    expect(result.current).toBe('missing');
    status.mockResolvedValue('saved');
    await waitPolls(1);
    expect(result.current).toBe('saved');
  });

  it('stops asking once no longer watching', async () => {
    registered();
    const status = vi.spyOn(soloistKeys, 'soloistKeyStatus').mockResolvedValue('missing');
    const { rerender } = renderHook(({ isWatching }) => useSoloistKeyStatus(isWatching), {
      initialProps: { isWatching: true }
    });
    await waitFor(() => expect(status).toHaveBeenCalledOnce());
    rerender({ isWatching: false });
    await waitPolls(3);
    expect(status).toHaveBeenCalledOnce();
  });
});
