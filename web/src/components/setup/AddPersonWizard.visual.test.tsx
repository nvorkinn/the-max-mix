import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import type { SoloistKeyStatus } from '../../countdown/soloistKeys';
import { expectNoSideScroll, expectTouchTargets, Tab } from '../../test/visual';
import AddPersonWizard from './AddPersonWizard';

/** What the server says of the kiosk's Soloist key, and whether the phone is back from Spotify as the wizard opens. */
const fake = vi.hoisted(() => ({ key: null as SoloistKeyStatus, isBackFromSpotify: false }));

vi.mock('../../countdown/registration', () => ({
  deviceCredentials: () => ({ deviceId: '0a1b2c3d4e5f', secret: 'a-secret' })
}));
vi.mock('../../countdown/server', () => ({ countdownServer: () => 'https://app.countdown.build' }));
vi.mock('../../hooks/useSoloistKeyStatus', () => ({ useSoloistKeyStatus: () => fake.key }));
vi.mock('../../hooks/usePhoneSignIn', () => ({
  usePhoneSignIn: (onSignedIn: () => void) => {
    useEffect(() => {
      if (fake.isBackFromSpotify) onSignedIn();
    }, [onSignedIn]);
    return { code: { pageUrl: 'https://app.countdown.build/spotify/sign-in?id=a-sign-in' }, error: null };
  }
}));
vi.mock('../../hooks/usePhonePairing', () => ({
  usePhonePairing: () => ({ pairing: { state: 'idle' }, error: null, pick: () => {}, retry: () => {} })
}));
vi.mock('../../spotify/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('../../spotify/auth')>()),
  peopleOnKiosk: () => [{ spotifyId: 'ola', name: 'Ola', imageUrl: '', phoneAddress: '', active: true, signedIn: true }]
}));

/** Settings › Spotify's Add, tapped: the wizard over the Settings tab, on the chapter it opens on. */
async function open(chapter: string) {
  const screen = await render(
    <Tab>
      <AddPersonWizard onClose={() => {}} onAdded={() => {}} />
    </Tab>
  );
  const dialog = screen.getByRole('dialog', { name: 'Add person' });
  await expect.element(dialog.getByRole('region', { name: chapter })).toBeVisible();
  return { screen, dialog };
}

/** The wizard fills the screen as the setup does, its chapters as large to tap as the setup's. */
function expectLikeTheSetup(dialog: Element) {
  const { width, height } = dialog.getBoundingClientRect();
  expect(width).toBe(window.innerWidth);
  expect(height).toBe(window.innerHeight);
  expectTouchTargets(dialog, 60);
  expectNoSideScroll();
}

describe('AddPersonWizard', () => {
  beforeEach(() => {
    fake.key = null;
    fake.isBackFromSpotify = false;
  });

  it('opens on Spotify, with the code to sign in with, over the whole screen like the setup', async () => {
    fake.key = 'missing';
    const { screen, dialog } = await open('Spotify');
    await expect.element(dialog.getByRole('img', { name: 'Sign in to Spotify' })).toBeVisible();
    expectLikeTheSetup(dialog.element());
    await expect(screen.container).toMatchScreenshot('add-person-spotify');
  });

  it("asks for the kiosk's Soloist key with the code of its page, while it has none", async () => {
    fake.key = 'missing';
    fake.isBackFromSpotify = true;
    const { screen, dialog } = await open('Soloist');
    await expect
      .element(dialog.getByRole('img', { name: 'QR code to add the Soloist key on your phone' }))
      .toBeVisible();
    expectLikeTheSetup(dialog.element());
    await expect(screen.container).toMatchScreenshot('add-person-soloist');
  });

  it('goes on to pairing their phone, as the setup ends', async () => {
    fake.key = 'saved';
    fake.isBackFromSpotify = true;
    const { screen, dialog } = await open('Presence');
    await expect.element(dialog.getByRole('button', { name: 'OK' })).toBeVisible();
    expectLikeTheSetup(dialog.element());
    await expect(screen.container).toMatchScreenshot('add-person-presence');
  });
});
