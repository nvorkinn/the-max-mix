// cspell:ignore Sterk vind kastene Akershus kommune Renovasjons gjenvinningsetaten
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import { OwnedDashboard } from '../../test/visualDashboard';

// The notice board has every kind of notice the e-paper screens have: beside the lines, the weather and the parcels, a
// Tube station's own disruptions, TfL's road disruptions and the Environment Agency's flood warnings for a London
// board; MET Norway's weather warnings, Norway's public holidays and the household's next bin collection for an Oslo
// one; and on either, the clocks changing in the week before, worked out on the kiosk in its own time zone.

/** Wednesday 24 March 2027, 10:00 in Oslo: Maundy Thursday is tomorrow, and the clocks go forward on Sunday. */
const EASTER_WEEK = new Date('2027-03-24T09:00:00Z');

/** One of MetAlerts' warnings: a strong wind in Oslo until tomorrow evening, `description` in its language. */
const feature = (description: string) => ({
  type: 'Feature',
  geometry: null,
  properties: {
    id: '2.49.0.1.578.0.20270324060000.001',
    area: 'Oslo and Akershus',
    awareness_level: '3; orange; Severe',
    eventAwarenessName: 'Wind',
    event: 'wind',
    riskMatrixColor: 'Orange',
    title: 'Wind, orange level, Oslo and Akershus',
    description
  },
  when: { interval: ['2027-03-24T06:00:00+00:00', '2027-03-25T18:00:00+00:00'] }
});

/** MetAlerts' answer for 0150, as countdown-server narrows it: a strong wind warning until tomorrow evening. */
const WIND_WARNING = {
  fetched_at: EASTER_WEEK.toISOString(),
  no: { type: 'FeatureCollection', features: [feature('Sterk vind i kastene.')] },
  en: { type: 'FeatureCollection', features: [feature('Strong gusts of wind.')] }
};

/** Binable's collection days for an Oslo household, as countdown's bins provider stores them: paper and residual waste on Friday. */
const BINS = {
  fetched_at: EASTER_WEEK.toISOString(),
  found: true,
  provider: 'Oslo kommune – Renovasjons- og gjenvinningsetaten',
  collections: [
    { fraction: 'paper', dates: ['2027-03-26', '2027-04-02'] },
    { fraction: 'residualWaste', dates: ['2027-03-26', '2027-03-29'] }
  ]
};

/** The notice board's page on show, and the text of each of its notices' `part` (title or summary). */
function onShow() {
  const shown = document.querySelector('.dashboard-rail-page[data-slot="0"]');
  if (!shown) throw new Error('no rail page on show');
  const texts = (part: 'title' | 'summary') =>
    [...shown.querySelectorAll(`.dashboard-notice-${part}`)].map(element => element.textContent.trim());
  return { locator: page.elementLocator(shown), titles: texts('title'), summaries: texts('summary') };
}

describe('NoticeBoard', () => {
  it("has a London station's, roads' and flood notices", async () => {
    const screen = await render(<OwnedDashboard feed={{ others: true }} />);
    await expect.element(screen.getByText('Flood warning').first()).toBeVisible();
    const { locator, titles, summaries } = onShow();
    expect(locator.element().querySelector('.dashboard-eyebrow-count')).toHaveTextContent('4');
    expect(titles).toEqual(['Flood warning', 'Road disruption', 'Elephant & Castle station', 'Flood alert']);
    expect(summaries.slice(0, 2)).toEqual([
      'River Thames at Southwark',
      'Collisions: [A3] Kennington Park Road – Northbound closed at Kennington Cross after a collision.'
    ]);
    await expect.element(locator).toMatchScreenshot('notice-board-london');
  });

  it("has MET's warnings, the public holidays, the clocks changing and the bins in Oslo", async () => {
    // The kiosk is in Oslo, whose clocks go forward on Sunday.
    const kiosk = { ...new Intl.DateTimeFormat().resolvedOptions(), timeZone: 'Europe/Oslo' };
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue(kiosk);
    const feed = { enturStops: () => [], metalerts: WIND_WARNING, bins: BINS };
    const screen = await render(<OwnedDashboard now={EASTER_WEEK} feed={feed} />);
    await expect.element(screen.getByText('Weather warning')).toBeVisible();
    const { locator, titles, summaries } = onShow();
    expect(locator.element().querySelector('.dashboard-eyebrow-count')).toHaveTextContent('4');
    expect(titles).toEqual(['Weather warning', 'Clock change', 'Upcoming public holiday', 'Bin collection']);
    expect(summaries).toEqual([
      expect.stringContaining('Orange warning: wind until Thu'),
      'Clocks go forward an hour on Sun 28 Mar, at 02:00',
      'Tomorrow – Maundy Thursday',
      'Fri 26 Mar – Paper, Residual waste'
    ]);
    await expect.element(locator).toMatchScreenshot('notice-board-oslo');
  });
});
