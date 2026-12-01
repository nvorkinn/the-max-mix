import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { wifiAnswer } from '../../../e2e/fake-kiosk';
import { useKioskUpdate } from '../hooks/useKioskUpdate';
import { answerFetches, Tab } from '../test/visual';
import { loadQuietHours } from '../utils/quietHours';
import { getScreenSleep } from '../utils/screenSleep';
import { loadDynamicColour, loadThemeColour } from '../utils/themeColour';
import SettingsPanel from './SettingsPanel';

// Someone signed in, whose login Spotify still takes.
vi.mock('../spotify/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('../spotify/auth')>()),
  peopleOnKiosk: () => [
    { spotifyId: 'max', name: 'max', imageUrl: '', phoneAddress: '', active: true, signedIn: true }
  ],
  checkPerson: () => Promise.resolve('connected')
}));

/** The update channel's answer for a Pi on the newest version. */
const CURRENT = 'v1.12.0+5a39e9a0';
const UP_TO_DATE = {
  channel: 'stable',
  current: CURRENT,
  installed: null,
  failed: null,
  busy: false,
  latest: CURRENT,
  result: 'up-to-date'
};

/** The Settings tab of a kiosk nobody owns yet, with its software update and its screen as they start. */
function KioskSettings() {
  return (
    <SettingsPanel
      kioskUpdate={useKioskUpdate(true)}
      screenSleep={getScreenSleep()}
      onScreenSleepChange={() => {}}
      quietHours={loadQuietHours()}
      onQuietHoursChange={() => {}}
      themeColour={loadThemeColour()}
      onThemeColourChange={() => {}}
      dynamicColour={loadDynamicColour()}
      onDynamicColourChange={() => {}}
      onOpenDebug={() => {}}
    />
  );
}

/**
 * Each page of the Settings tab, its screenshot's name, and what it shows once it is ready: the Wi-Fi page the networks
 * in range, and the About page the update channel's answer.
 */
const PAGES: readonly { section: string; shot: string; ready: (page: Locator) => Locator }[] = [
  { section: 'Wi-Fi', shot: 'settings-wifi', ready: page => page.getByText('Old router') },
  { section: 'Screen', shot: 'settings-screen', ready: page => page },
  { section: 'Appearance', shot: 'settings-appearance', ready: page => page },
  { section: 'Spotify', shot: 'settings-spotify', ready: page => page },
  {
    section: 'About',
    shot: 'settings-about',
    ready: page => page.getByRole('status').filter({ hasText: 'Up to date' })
  }
];

describe('SettingsPanel', () => {
  beforeEach(() => {
    // A kiosk on Home network, its Pi on v1.12.0.
    localStorage.setItem('maxmix.kiosk', 'true');
    localStorage.setItem('maxmix.piVersion', 'v1.12.0 5a39e9a');
    answerFetches(request =>
      new URL(request.url()).pathname === '/update/check' ? { json: UP_TO_DATE } : wifiAnswer(request, 'Home network')
    );
    // The About page says when the update channel was last read.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T08:43:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lays out each page of a kiosk', async () => {
    const screen = await render(
      <Tab>
        <KioskSettings />
      </Tab>
    );
    for (const { section, shot, ready } of PAGES) {
      // eslint-disable-next-line no-await-in-loop -- one page after another
      await screen.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: section }).click();
      // eslint-disable-next-line no-await-in-loop -- the same
      await expect.element(ready(screen.getByRole('region', { name: section }))).toBeVisible();
      // eslint-disable-next-line no-await-in-loop -- the same
      await expect.soft(screen.container).toMatchScreenshot(shot);
    }
  });
});
