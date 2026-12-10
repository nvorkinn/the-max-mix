import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpotifySignIn } from 'countdown-api';
import { serverClient } from '../countdown/config';
import { forgetSetupVerifier, setupVerifier } from '../countdown/registration';
import { phoneSignInReply, startPhoneSignIn } from '../countdown/spotifySignIn';
import { finishSignIn } from '../spotify/auth';
import { PHONE_SIGN_IN_POLL_MS, usePhoneSignIn, useSetupSignIn } from './usePhoneSignIn';

vi.mock('../countdown/config', () => ({ serverClient: vi.fn() }));
vi.mock('../countdown/registration', () => ({ forgetSetupVerifier: vi.fn(), setupVerifier: vi.fn() }));
vi.mock('../countdown/server', () => ({ countdownServer: () => 'https://countdown.build' }));
vi.mock('../countdown/spotifySignIn', () => ({ phoneSignInReply: vi.fn(), startPhoneSignIn: vi.fn() }));
vi.mock('../spotify/auth', () => ({ finishSignIn: vi.fn() }));

const CLIENT = { baseUrl: 'https://api.countdown.build', secret: 'a-secret' };
const REDIRECT = 'https://countdown.build/spotify/sign-in/callback';
const SIGN_IN: SpotifySignIn = { id: 'first', redirect_uri: REDIRECT, expires_in: 600 };
const REPLY = { code: 'the-code', error: undefined, redirectUri: REDIRECT };
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.mocked(serverClient).mockReturnValue(CLIENT);
  vi.mocked(setupVerifier).mockReturnValue('the-kept-verifier');
  vi.mocked(phoneSignInReply).mockResolvedValue('waiting');
  vi.mocked(finishSignIn).mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useSetupSignIn', () => {
  it('waits for the sign-in the server made, then finishes it with the verifier the kiosk kept', async () => {
    const onSignedIn = vi.fn();
    renderHook(() => useSetupSignIn(SIGN_IN, onSignedIn));
    await waitFor(() => {
      expect(phoneSignInReply).toHaveBeenCalledTimes(1);
    });
    expect(phoneSignInReply).toHaveBeenLastCalledWith(
      CLIENT,
      { id: 'first', redirectUri: REDIRECT },
      expect.any(AbortSignal)
    );
    expect(finishSignIn).not.toHaveBeenCalled();

    // The phone is back from Spotify.
    vi.mocked(phoneSignInReply).mockResolvedValue(REPLY);
    await advance(PHONE_SIGN_IN_POLL_MS);
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
    expect(finishSignIn).toHaveBeenCalledExactlyOnceWith(REPLY, 'the-kept-verifier');
    expect(forgetSetupVerifier).toHaveBeenCalled();
    // Answered once: it isn't asked for again.
    await advance(PHONE_SIGN_IN_POLL_MS * 2);
    expect(phoneSignInReply).toHaveBeenCalledTimes(2);
  });

  it('asks again while the server cannot be asked', async () => {
    vi.mocked(phoneSignInReply).mockResolvedValue(null);
    renderHook(() => useSetupSignIn(SIGN_IN, vi.fn()));
    await advance(PHONE_SIGN_IN_POLL_MS);
    await waitFor(() => {
      expect(phoneSignInReply).toHaveBeenCalledTimes(2);
    });
  });

  it('leaves a sign-in that failed or lapsed, keeps the verifier, and takes up the next one the status names', async () => {
    const onSignedIn = vi.fn();
    vi.mocked(phoneSignInReply).mockResolvedValue({ error: 'access_denied', redirectUri: REDIRECT });
    vi.mocked(finishSignIn).mockResolvedValue({ ok: false, error: 'Spotify sign-in was declined.' });
    const { rerender } = renderHook(({ signIn }) => useSetupSignIn(signIn, onSignedIn), {
      initialProps: { signIn: SIGN_IN }
    });
    await waitFor(() => {
      expect(finishSignIn).toHaveBeenCalledTimes(1);
    });
    await advance(PHONE_SIGN_IN_POLL_MS * 2);
    expect(phoneSignInReply).toHaveBeenCalledTimes(1);

    // The same sign-in named again changes nothing; a lapsed one is left too.
    rerender({ signIn: { ...SIGN_IN, expires_in: 590 } });
    vi.mocked(phoneSignInReply).mockResolvedValue('gone');
    rerender({ signIn: { ...SIGN_IN, id: 'second' } });
    await waitFor(() => {
      expect(phoneSignInReply).toHaveBeenCalledTimes(2);
    });
    await advance(PHONE_SIGN_IN_POLL_MS * 2);
    expect(phoneSignInReply).toHaveBeenCalledTimes(2);

    vi.mocked(phoneSignInReply).mockResolvedValue(REPLY);
    vi.mocked(finishSignIn).mockResolvedValue({ ok: true });
    rerender({ signIn: { ...SIGN_IN, id: 'third' } });
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
    expect(forgetSetupVerifier).toHaveBeenCalledTimes(1);
    expect(phoneSignInReply).toHaveBeenLastCalledWith(
      CLIENT,
      { id: 'third', redirectUri: REDIRECT },
      expect.anything()
    );
  });

  it('does nothing without a sign-in, a verifier or a registered kiosk', async () => {
    const { rerender } = renderHook(({ signIn }) => useSetupSignIn(signIn, vi.fn()), {
      initialProps: { signIn: undefined as SpotifySignIn | undefined }
    });
    vi.mocked(setupVerifier).mockReturnValue(null);
    rerender({ signIn: SIGN_IN });
    vi.mocked(setupVerifier).mockReturnValue('the-kept-verifier');
    vi.mocked(serverClient).mockReturnValue(null);
    rerender({ signIn: { ...SIGN_IN, id: 'second' } });
    await advance(PHONE_SIGN_IN_POLL_MS);
    expect(phoneSignInReply).not.toHaveBeenCalled();
  });

  it('stops when the chapter goes, whatever was on its way', async () => {
    const onSignedIn = vi.fn();
    let answer: (reply: typeof REPLY) => void = () => {};
    vi.mocked(phoneSignInReply).mockReturnValue(new Promise(resolve => (answer = resolve)));
    const first = renderHook(() => useSetupSignIn(SIGN_IN, onSignedIn));
    first.unmount();
    await act(async () => {
      answer(REPLY);
      await Promise.resolve();
    });
    expect(finishSignIn).not.toHaveBeenCalled();

    // Gone while the code was being exchanged.
    let finished: (result: { ok: true }) => void = () => {};
    vi.mocked(phoneSignInReply).mockResolvedValue(REPLY);
    vi.mocked(finishSignIn).mockReturnValue(new Promise(resolve => (finished = resolve)));
    const second = renderHook(() => useSetupSignIn(SIGN_IN, onSignedIn));
    await waitFor(() => {
      expect(finishSignIn).toHaveBeenCalledTimes(1);
    });
    second.unmount();
    await act(async () => {
      finished({ ok: true });
      await Promise.resolve();
    });
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(forgetSetupVerifier).not.toHaveBeenCalled();
  });
});

describe('usePhoneSignIn', () => {
  const signInNumber = (n: number) => ({
    id: `id-${n}`,
    pageUrl: `https://countdown.build/spotify/sign-in?id=id-${n}`,
    redirectUri: REDIRECT,
    verifier: `verifier-${n}`,
    expiresAt: Date.now() + 600_000
  });

  beforeEach(() => {
    let started = 0;
    vi.mocked(startPhoneSignIn).mockImplementation(() => Promise.resolve(signInNumber(++started)));
  });

  it('shows a code for a phone, and finishes the sign-in with the kiosk’s verifier once the phone is back', async () => {
    const onSignedIn = vi.fn();
    const { result } = renderHook(() => usePhoneSignIn(onSignedIn, 'friend'));
    await waitFor(() => {
      expect(result.current.code).toEqual({ pageUrl: 'https://countdown.build/spotify/sign-in?id=id-1' });
    });
    await advance(PHONE_SIGN_IN_POLL_MS);
    expect(phoneSignInReply).toHaveBeenCalledWith(
      CLIENT,
      expect.objectContaining({ id: 'id-1' }),
      expect.any(AbortSignal)
    );
    expect(onSignedIn).not.toHaveBeenCalled();

    vi.mocked(phoneSignInReply).mockResolvedValue(REPLY);
    await advance(PHONE_SIGN_IN_POLL_MS);
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledOnce();
    });
    expect(finishSignIn).toHaveBeenCalledExactlyOnceWith(REPLY, 'verifier-1', 'friend');
    // Someone the kiosk has is let through by Spotify as before.
    expect(startPhoneSignIn).toHaveBeenCalledWith(CLIENT, expect.any(String), false, expect.any(AbortSignal));
  });

  it('asks Spotify who is signing in for someone new', async () => {
    renderHook(() => usePhoneSignIn(vi.fn()));
    await waitFor(() => {
      expect(startPhoneSignIn).toHaveBeenCalledWith(CLIENT, expect.any(String), true, expect.any(AbortSignal));
    });
  });

  it('says why a sign-in didn’t work, and shows a new code', async () => {
    vi.mocked(finishSignIn).mockResolvedValue({ ok: false, error: 'Spotify sign-in was declined.' });
    const onSignedIn = vi.fn();
    const { result } = renderHook(() => usePhoneSignIn(onSignedIn));
    await waitFor(() => {
      expect(startPhoneSignIn).toHaveBeenCalledTimes(1);
    });
    vi.mocked(phoneSignInReply).mockResolvedValueOnce({
      error: 'access_denied',
      code: undefined,
      redirectUri: REDIRECT
    });
    await advance(PHONE_SIGN_IN_POLL_MS);
    await waitFor(() => {
      expect(result.current.error).toBe('Spotify sign-in was declined.');
    });
    expect(startPhoneSignIn).toHaveBeenCalledTimes(2);
    expect(result.current.code).toEqual({ pageUrl: 'https://countdown.build/spotify/sign-in?id=id-2' });
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('starts a new sign-in when the server no longer has the one shown, or it has lapsed', async () => {
    renderHook(() => usePhoneSignIn(vi.fn()));
    await waitFor(() => {
      expect(startPhoneSignIn).toHaveBeenCalledTimes(1);
    });
    vi.mocked(phoneSignInReply).mockResolvedValueOnce('gone');
    await advance(PHONE_SIGN_IN_POLL_MS);
    await advance(PHONE_SIGN_IN_POLL_MS);
    expect(startPhoneSignIn).toHaveBeenCalledTimes(2);
    await advance(600_000);
    expect(vi.mocked(startPhoneSignIn).mock.calls.length).toBeGreaterThan(2);
  });

  it('keeps asking while the server cannot be asked, or cannot make a sign-in', async () => {
    vi.mocked(startPhoneSignIn).mockResolvedValueOnce(null);
    const { result } = renderHook(() => usePhoneSignIn(vi.fn()));
    await waitFor(() => {
      expect(startPhoneSignIn).toHaveBeenCalledTimes(1);
    });
    expect(result.current.code).toBe('starting');
    await advance(PHONE_SIGN_IN_POLL_MS);
    expect(startPhoneSignIn).toHaveBeenCalledTimes(2);
    vi.mocked(phoneSignInReply).mockResolvedValueOnce(null);
    await advance(PHONE_SIGN_IN_POLL_MS);
    await advance(PHONE_SIGN_IN_POLL_MS);
    expect(vi.mocked(phoneSignInReply).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('is unavailable while the kiosk isn’t registered with countdown-server', () => {
    vi.mocked(serverClient).mockReturnValue(null);
    const { result } = renderHook(() => usePhoneSignIn(vi.fn()));
    expect(result.current.code).toBe('unavailable');
    expect(startPhoneSignIn).not.toHaveBeenCalled();
  });

  it('stops asking once it is gone', async () => {
    const { unmount } = renderHook(() => usePhoneSignIn(vi.fn()));
    await waitFor(() => {
      expect(startPhoneSignIn).toHaveBeenCalledTimes(1);
    });
    unmount();
    await advance(PHONE_SIGN_IN_POLL_MS * 3);
    expect(phoneSignInReply).not.toHaveBeenCalled();
  });
});
