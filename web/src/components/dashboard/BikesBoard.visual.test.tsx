// cspell:ignore Birkelunden elsykkel innen nærheten Olaf Ryes sparkesykler Sykler
import type { StoredBikes } from 'countdown-api';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import fixture from '../../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { DASHBOARD_NOW, stationsAt } from '../../../../e2e/fake-countdown';
import { LanguageContext } from '../../i18n/language';
import { departuresIn, OwnedDashboard } from '../../test/visualDashboard';
import { defined } from '../../test/defined';
import { boxOf, lineCount } from '../../test/visual';

/** countdown-api's example at `key`, as if the provider fetched it at DASHBOARD_NOW. */
function bikesAt(key: string): StoredBikes {
  const position = fixture.positions.find(entry => entry.key === key);
  if (!position) throw new Error(`no ${key} in bikes.json`);
  return { ...(position.value as StoredBikes), fetched_at: DASHBOARD_NOW.toISOString() };
}

/** One stop's board and the bikes card after it: the two places along the bottom. */
const oneStop = { arrivals: () => stationsAt(DASHBOARD_NOW, 1) };

describe('BikesBoard', () => {
  it("shows Midtown's bikes beside a stop: three stations with bikes and e-bikes in columns headed by their icons", async () => {
    const screen = await render(<OwnedDashboard feed={oneStop} bikes={bikesAt('v1:bikes:40.7580,-73.9855')} />);
    const card = screen.getByRole('region', { name: 'Bikes nearby' });
    await expect.element(card).toBeVisible();
    // No total in the heading: the bike and e-bike icons head the columns instead.
    expect(card.element().querySelector('.dashboard-bikes-total')).toBeNull();
    const headings = [...card.element().querySelectorAll('.dashboard-bikes-column')];
    expect(headings).toHaveLength(2);
    expect(card.getByRole('img').query()).toBeNull();
    const rows = card.getByRole('listitem').elements();
    expect(rows.map(item => item.getAttribute('aria-label'))).toEqual([
      'W 45 St & 8 Ave, 6 bikes, 2 e-bikes',
      'Broadway & W 41 St, 0 bikes, 1 e-bike',
      'W 43 St & 6 Ave, 12 bikes, 4 e-bikes',
      null
    ]);
    // The bikes and the e-bikes each in a column under its icon, lined up down the rows.
    const columns = rows.slice(0, 3).map(row => [...row.querySelectorAll('.dashboard-bikes-count')]);
    for (const column of [0, 1]) {
      const rights = [defined(headings[column]), ...columns.map(counts => defined(counts[column]))].map(
        cell => cell.getBoundingClientRect().right
      );
      expect(Math.max(...rights) - Math.min(...rights)).toBeLessThan(1);
    }
    await expect.element(card.getByText('3 e-bikes within 4 min')).toBeVisible();
    // In the right-hand place, beside the stop's board, as tall as it.
    const stop = screen.getByRole('region', { name: /^TfL / });
    expect(boxOf(card).left).toBeGreaterThan(boxOf(stop).right);
    expect(Math.abs(boxOf(card).bottom - boxOf(stop).bottom)).toBeLessThan(2);
    await expect.element(departuresIn(screen.container)).toMatchScreenshot('boards-bikes-midtown');
  });

  it("fits Oslo's card in Norwegian: two stations, and the scooters and the e-bike on one line of two at most", async () => {
    const screen = await render(
      <LanguageContext value="nb">
        <OwnedDashboard feed={oneStop} bikes={bikesAt('v1:bikes:59.9227,10.7586')} />
      </LanguageContext>
    );
    const card = screen.getByRole('region', { name: 'Sykler i nærheten' });
    await expect.element(card).toBeVisible();
    await expect.element(card.getByText('Olaf Ryes plass')).toBeVisible();
    await expect.element(card.getByText('Birkelunden')).toBeVisible();
    const dockless = card.getByText('3 sparkesykler og 1 elsykkel innen 4 min');
    await expect.element(dockless).toBeVisible();
    expect(lineCount(dockless.element())).toBeLessThanOrEqual(2);
    // Nothing spills out of the card.
    const section = card.element();
    expect(section.scrollHeight).toBeLessThanOrEqual(section.clientHeight + 1);
    await expect.element(departuresIn(screen.container)).toMatchScreenshot('boards-bikes-oslo');
  });

  it('has no card where nothing is near', async () => {
    const screen = await render(<OwnedDashboard feed={oneStop} bikes={bikesAt('v1:bikes:51.4893,-0.0997')} />);
    await expect.element(screen.getByRole('region', { name: /^TfL / })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Bikes nearby' }).query()).toBeNull();
  });
});
