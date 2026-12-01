// cspell:ignore Kjelsås Vestli
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DASHBOARD_NOW, linesAt, stationsAt } from '../../../../e2e/fake-countdown';
import { departuresIn, OwnedDashboard } from '../../test/visualDashboard';

/** A Tube station and an Entur station serving the metro and trams (Oslo's Majorstuen), read at DASHBOARD_NOW. */
function londonAndOslo() {
  const answer = stationsAt(DASHBOARD_NOW, 2);
  const [first, second] = answer.stops;
  if (!first || !second) throw new Error('too few stops');
  const [metro, tram] = second.departures.departures;
  if (!metro || !tram) throw new Error('too few departures');
  return {
    stops: [
      first,
      {
        ...second,
        source: 'entur',
        departures: {
          ...second.departures,
          name: 'Majorstuen',
          mode: 'metro',
          modes: ['metro', 'tram'],
          departures: [
            { ...metro, vehicle_id: null, line: '5', destination: 'Vestli', platform: '2', mode: 'metro' },
            { ...tram, vehicle_id: null, line: '12', destination: 'Kjelsås', platform: 'C', mode: 'tram' }
          ]
        }
      }
    ]
  };
}

/**
 * Every line TfL's arrivals name (its lineName), four to a station: each fits its square, as its first letter or, for
 * the DLR, the two "& City" lines and the Overground lines sharing a letter, a short form.
 */
const LINES = [
  ['Bakerloo', 'Central', 'Circle', 'District'],
  ['DLR', 'Elizabeth line', 'Hammersmith & City', 'Jubilee'],
  ['Liberty', 'Lioness', 'Metropolitan', 'Mildmay'],
  ['Northern', 'Piccadilly', 'Suffragette', 'Tram'],
  ['Victoria', 'Waterloo & City', 'Weaver', 'Windrush']
] as const;

describe('DepartureBoard', () => {
  it("heads a London stop with TfL's roundel and a Norwegian one with Ruter's mark, its modes on one board", async () => {
    const screen = await render(<OwnedDashboard feed={{ arrivals: londonAndOslo }} />);
    await expect.element(screen.getByRole('region', { name: 'TfL Elephant & Castle' })).toBeVisible();
    const oslo = screen.getByRole('region', { name: 'Ruter Majorstuen' });
    await expect.element(oslo).toBeVisible();
    expect(oslo.getByRole('img', { name: 'TfL' }).query()).toBeNull();
    // The metro and the tram on the one board, each a route number in its mode's colour.
    expect(oslo.getByRole('listitem').elements()).toHaveLength(2);
    await expect.element(oslo.getByText('5', { exact: true })).toHaveAttribute('data-mode', 'metro');
    await expect.element(oslo.getByText('12', { exact: true })).toHaveAttribute('data-mode', 'tram');
    await expect.element(oslo.getByText('Stop C')).toBeVisible();
    // Each board's mark drawn in its heading.
    const marks = screen.getByRole('img', { name: /^(TfL|Ruter)$/ }).elements() as HTMLImageElement[];
    expect(marks).toHaveLength(2);
    await expect.poll(() => marks.every(mark => mark.complete && mark.naturalWidth > 0)).toBe(true);
    for (const mark of marks) {
      const { width, height } = mark.getBoundingClientRect();
      expect(Math.min(width, height)).toBeGreaterThan(10);
    }
    await expect.element(departuresIn(screen.container)).toMatchScreenshot('boards-tfl-ruter');
  });

  it("fits every line's mark in its square", async () => {
    const shown: string[] = [];
    // Two stations' boards at a time, the most the Dashboard shows.
    for (const stations of [LINES.slice(0, 2), LINES.slice(2, 4), LINES.slice(4)]) {
      // eslint-disable-next-line no-await-in-loop -- one Dashboard at a time
      const screen = await render(<OwnedDashboard feed={{ arrivals: () => linesAt(DASHBOARD_NOW, stations) }} />);
      // eslint-disable-next-line no-await-in-loop -- one Dashboard at a time
      await expect
        .element(screen.getByRole('listitem').filter({ hasText: 'Aldgate' }))
        .toHaveLength(stations.flat().length);
      const marks = [...screen.container.querySelectorAll('.dashboard-line-mark')];
      expect(marks.filter(mark => mark.scrollWidth > mark.clientWidth).map(mark => mark.textContent)).toEqual([]);
      shown.push(...marks.map(mark => mark.textContent));
      // eslint-disable-next-line no-await-in-loop -- one Dashboard at a time
      await screen.unmount();
    }
    expect(shown).toEqual(expect.arrayContaining(['C', 'DLR', 'E', 'H&C', 'Lib', 'Lion', 'M', 'W&C', 'Wea', 'Win']));
    expect(shown).toHaveLength(LINES.flat().length);
  });
});
