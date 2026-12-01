import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DASHBOARD_NOW, feedAt } from '../../../e2e/fake-countdown';
import { fakeAccount, PIXEL_GIF } from '../../../e2e/fake-spotify-account';
import { dashboardProps } from '../dashboard/dashboardProps';
import type { FeedEvent } from '../dashboard/feed';
import { EMPTY_SNAPSHOT, withEvent } from '../dashboard/live';
import { nowPlayingCard } from '../dashboard/nowPlaying';
import { Tab } from '../test/visual';
import Dashboard from './Dashboard';

const noop = () => {};

/**
 * The Dashboard of an owned kiosk at the e2e tests' fixed time, with what countdown-server's live feed sends then (the
 * weather, departures and notices of e2e/fake-countdown.ts), and the fake Spotify account's song playing in the card
 * under the clock.
 */
function OwnedDashboard() {
  const { weather, arrivals, notices } = feedAt(DASHBOARD_NOW);
  const events = [
    { event: 'weather', data: weather },
    { event: 'arrivals', data: arrivals },
    { event: 'notices', data: notices }
  ] as FeedEvent[];
  let snapshot = EMPTY_SNAPSHOT;
  for (const event of events) snapshot = withEvent(snapshot, event);
  const { playback } = fakeAccount(() => `data:image/gif;base64,${PIXEL_GIF}`);
  return (
    <Dashboard
      tabBar={{
        active: 'dashboard',
        onSelect: noop,
        person: { name: 'max', pictureUrl: null },
        onSearch: null,
        now: DASHBOARD_NOW,
        clockFormat: '24h',
        nowPlaying: nowPlayingCard(playback, { controlsEnabled: true, onPlayPause: noop, onNext: noop })
      }}
      {...dashboardProps(snapshot, DASHBOARD_NOW, '24h')}
    />
  );
}

describe('Dashboard', () => {
  it('lays out the live feed of an owned kiosk', async () => {
    const screen = await render(
      <Tab onPhoto={false}>
        <OwnedDashboard />
      </Tab>
    );
    await expect.element(screen.getByRole('region', { name: /^TfL / }).first()).toBeVisible();
    await expect(screen.container).toMatchScreenshot('dashboard');
  });

  it('opens a notice over the Dashboard', async () => {
    const screen = await render(
      <Tab onPhoto={false}>
        <OwnedDashboard />
      </Tab>
    );
    await screen.getByRole('button', { name: /Northern line/ }).click();
    await expect.element(screen.getByRole('dialog', { name: /Northern line/ })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('dashboard-notice');
  });
});
