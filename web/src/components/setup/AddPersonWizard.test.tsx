import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '../../test/user';
import { deviceCredentials } from '../../countdown/registration';
import { usePhonePairing } from '../../hooks/usePhonePairing';
import { usePhoneSignIn } from '../../hooks/usePhoneSignIn';
import { useSoloistKeyStatus } from '../../hooks/useSoloistKeyStatus';
import { peopleOnKiosk, takePhoneToPair } from '../../spotify/auth';
import type { PersonOnKiosk } from '../../spotify/auth';
import AddPersonWizard from './AddPersonWizard';

vi.mock('../../countdown/registration', () => ({ deviceCredentials: vi.fn() }));
vi.mock('../../countdown/server', () => ({ countdownServer: () => 'https://app.countdown.build' }));
vi.mock('../../hooks/usePhonePairing', () => ({ usePhonePairing: vi.fn() }));
vi.mock('../../hooks/usePhoneSignIn', () => ({ usePhoneSignIn: vi.fn() }));
vi.mock('../../hooks/useSoloistKeyStatus', () => ({ useSoloistKeyStatus: vi.fn() }));
vi.mock('../../spotify/auth', () => ({ peopleOnKiosk: vi.fn(), takePhoneToPair: vi.fn() }));
// The code's address, to read in the test, under the name a screen reader gives it.
vi.mock('../QrCode', () => ({
  default: ({ text, label }: { text: string; label: string }) => <img alt={label} data-text={text} />
}));

const SIGN_IN_PAGE = 'https://app.countdown.build/spotify/sign-in?id=a-sign-in';
const NIKOLAI: PersonOnKiosk = {
  spotifyId: 'nikolai',
  name: 'Nikolai',
  imageUrl: '',
  phoneAddress: '',
  active: false,
  signedIn: true
};
const ADDED: PersonOnKiosk = {
  spotifyId: 'ola',
  name: 'Ola',
  imageUrl: '',
  phoneAddress: '',
  active: true,
  signedIn: true
};

const chapters = () => within(screen.getByRole('navigation', { name: 'Add person' })).getAllByRole('listitem');
const current = () => chapters().find(item => item.getAttribute('aria-current') === 'step')?.textContent;
const ticked = () =>
  chapters()
    .filter(item => item.classList.contains('is-done'))
    .map(item => item.textContent);
const code = (name: string) => screen.getByRole('img', { name }).dataset['text'];

function open() {
  const onClose = vi.fn();
  const onAdded = vi.fn();
  const view = render(<AddPersonWizard onClose={onClose} onAdded={onAdded} />);
  return { onClose, onAdded, rerender: () => view.rerender(<AddPersonWizard onClose={onClose} onAdded={onAdded} />) };
}

/** The phone is back from Spotify, and the kiosk has signed `person` in, who is now the one playing. */
function signIn(person: PersonOnKiosk = ADDED) {
  vi.mocked(peopleOnKiosk).mockReturnValue([NIKOLAI, person]);
  const onSignedIn = vi.mocked(usePhoneSignIn).mock.lastCall?.[0];
  act(() => onSignedIn?.());
}

beforeEach(() => {
  vi.mocked(deviceCredentials).mockReturnValue({ deviceId: '0a1b2c3d4e5f', secret: 'a-secret' });
  vi.mocked(peopleOnKiosk).mockReturnValue([{ ...NIKOLAI, active: true }]);
  vi.mocked(usePhoneSignIn).mockReturnValue({ code: { pageUrl: SIGN_IN_PAGE }, error: null });
  vi.mocked(useSoloistKeyStatus).mockReturnValue(null);
  vi.mocked(usePhonePairing).mockReturnValue({
    pairing: { state: 'idle' },
    error: null,
    pick: vi.fn(),
    retry: vi.fn()
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('AddPersonWizard', () => {
  it('opens on Spotify with the code a phone signs in with, asking whether the kiosk has its Soloist key', () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Add person' })).toBeInTheDocument();
    expect(chapters().map(item => item.textContent)).toEqual(['Spotify', 'Presence']);
    expect(current()).toBe('Spotify');
    expect(screen.getByRole('region', { name: 'Spotify' })).toHaveTextContent('Scan to proceed.');
    expect(code('Sign in to Spotify')).toBe(SIGN_IN_PAGE);
    // Someone new, so no one to sign in again.
    expect(usePhoneSignIn).toHaveBeenLastCalledWith(expect.any(Function));
    expect(useSoloistKeyStatus).toHaveBeenLastCalledWith(true);
  });

  it('says why a sign-in failed over the next code', () => {
    vi.mocked(usePhoneSignIn).mockReturnValue({
      code: { pageUrl: SIGN_IN_PAGE },
      error: 'Spotify sign-in was declined.'
    });
    open();
    expect(screen.getByRole('alert')).toHaveTextContent('Spotify sign-in was declined.');
  });

  it('changes nothing when cancelled before the sign-in', async () => {
    const { onClose, onAdded } = open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('goes straight on to Presence when the kiosk has its Soloist key, and asks no more', () => {
    vi.mocked(useSoloistKeyStatus).mockReturnValue('saved');
    open();
    signIn();
    expect(chapters().map(item => item.textContent)).toEqual(['Spotify', 'Presence']);
    expect(current()).toBe('Presence');
    expect(ticked()).toEqual(['Spotify']);
    expect(useSoloistKeyStatus).toHaveBeenLastCalledWith(false);
    expect(usePhonePairing).toHaveBeenCalledWith('ola', false);
  });

  it("has a Soloist chapter while the kiosk has no key, with the code of the settings site's page for it", () => {
    vi.mocked(useSoloistKeyStatus).mockReturnValue('missing');
    const { rerender } = open();
    expect(chapters().map(item => item.textContent)).toEqual(['Spotify', 'Soloist', 'Presence']);
    signIn();
    expect(current()).toBe('Soloist');
    expect(ticked()).toEqual(['Spotify']);
    expect(screen.getByRole('region', { name: 'Soloist' })).toHaveTextContent(
      'This screen has no Spotify Soloist key yet'
    );
    expect(code('QR code to add the Soloist key on your phone')).toBe(
      'https://app.countdown.build/device/0a1b2c3d4e5f/soloist-key'
    );
    // Asked until the owner has saved it on their phone, which ticks the chapter.
    expect(useSoloistKeyStatus).toHaveBeenLastCalledWith(true);
    vi.mocked(useSoloistKeyStatus).mockReturnValue('saved');
    rerender();
    expect(current()).toBe('Presence');
    expect(ticked()).toEqual(['Spotify', 'Soloist']);
    expect(useSoloistKeyStatus).toHaveBeenLastCalledWith(false);
  });

  it('has no Soloist chapter when the server could not say', () => {
    open();
    signIn();
    expect(current()).toBe('Presence');
    expect(chapters().map(item => item.textContent)).toEqual(['Spotify', 'Presence']);
  });

  it('pairs their phone, then Done reloads the app with them, without offering to pair it again', async () => {
    vi.mocked(useSoloistKeyStatus).mockReturnValue('saved');
    const { onAdded, rerender } = open();
    signIn();
    expect(screen.getByRole('region', { name: 'Presence' })).toHaveTextContent('pairs with your phone over Bluetooth');
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(usePhonePairing).toHaveBeenLastCalledWith('ola', true);
    vi.mocked(usePhonePairing).mockReturnValue({
      pairing: { state: 'paired' } as ReturnType<typeof usePhonePairing>['pairing'],
      error: null,
      pick: vi.fn(),
      retry: vi.fn()
    });
    rerender();
    expect(await screen.findByText('Ola is added')).toBeInTheDocument();
    expect(ticked()).toEqual(['Spotify', 'Presence']);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(takePhoneToPair).toHaveBeenCalledOnce();
    expect(onAdded).toHaveBeenCalledOnce();
  });

  it('is done at once for someone whose phone is already paired, and closing it after the sign-in reloads too', async () => {
    vi.mocked(useSoloistKeyStatus).mockReturnValue('saved');
    const { onClose, onAdded } = open();
    signIn({ ...ADDED, phoneAddress: 'AA:BB:CC:DD:EE:FF' });
    expect(screen.getByText('Ola is added')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onAdded).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });
});
