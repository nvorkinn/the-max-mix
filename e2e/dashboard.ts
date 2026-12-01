import { expect, type Page } from '@playwright/test';
import { DASHBOARD_NOW, dashboardConfig, fakeCountdownServer, fakeFeed } from './fake-countdown.ts';
import { fakeSpotify } from './fake-spotify.ts';

// The time the Dashboard tests fix the page's clock at, which lives with the feed's fixtures so the visual tests can use it.
export { DASHBOARD_NOW } from './fake-countdown.ts';

/**
 * Opens the Dashboard of an owned kiosk on `screen`, its data from the fake live feed (`feed` gives names too long for
 * the boards, no notices or other stops), once the boards have their `rows` departures, with the page's clock fixed at
 * `now`. Returns the fake Spotify account (fakeSpotify), which is playing a song.
 */
export async function showDashboard(
  page: Page,
  screen: { width: number; height: number },
  feed: Parameters<typeof fakeFeed>[2] = {},
  rows = 6,
  now = DASHBOARD_NOW
) {
  const spotify = await fakeSpotify(page);
  await fakeCountdownServer(page, dashboardConfig());
  await fakeFeed(page, now, feed);
  await page.clock.setFixedTime(now);
  await page.setViewportSize(screen);
  await page.goto('/');
  await expect(page.getByRole('region', { name: /^(TfL|Ruter) / }).first()).toBeVisible();
  await expect(page.locator('.dashboard-rows li')).toHaveCount(rows);
  return spotify;
}
