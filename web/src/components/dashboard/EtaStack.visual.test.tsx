// cspell:ignore Jernbanetorget Snarøya Majorstuen Vestli Lillestrøm GZZLUEAC
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DASHBOARD_NOW } from '../../../../e2e/fake-countdown';
import { departuresIn, laidOut, OwnedDashboard } from '../../test/visualDashboard';

// Grouped by route (the config's arrivals.group_by_route), a board has a row per route (line and destination) with its
// next time in front and the ones after it queued behind it, as on a rolodex, instead of a row per departure.

type Leg = readonly [line: string, destination: string, minutes: number, mode: string, platform: string | null];

function stop(source: 'tfl' | 'entur', id: string, name: string, mode: string, legs: readonly Leg[]) {
  const at = (minutes: number) => new Date(DASHBOARD_NOW.getTime() + minutes * 60_000).toISOString();
  return {
    source,
    id,
    departures: {
      fetched_at: DASHBOARD_NOW.toISOString(),
      stop_id: id,
      name,
      mode,
      stop_letter: null,
      modes: [],
      departures: legs.map(([line, destination, minutes, legMode, platform], index) => ({
        vehicle_id: source === 'tfl' ? `${id}-${String(index)}` : null,
        line,
        destination,
        expected_at: at(minutes),
        platform,
        mode: legMode
      }))
    }
  };
}

/** Elephant & Castle's Tube and Oslo's Jernbanetorget, each with routes that come round more than once. */
function londonAndOslo() {
  const north = 'Northbound - Platform 1';
  const south = 'Southbound - Platform 2';
  return {
    stops: [
      stop('tfl', '940GZZLUEAC', 'Elephant & Castle Underground Station', 'tube', [
        ['Northern', 'Morden', 2, 'tube', south],
        ['Bakerloo', 'Harrow & Wealdstone', 3, 'tube', north],
        ['Northern', 'High Barnet', 5, 'tube', north],
        ['Northern', 'Morden', 9, 'tube', south],
        ['Bakerloo', 'Harrow & Wealdstone', 10, 'tube', north],
        ['Northern', 'High Barnet', 12, 'tube', north],
        ['Northern', 'Morden', 15, 'tube', south],
        ['Northern', 'Edgware', 16, 'tube', north],
        ['Bakerloo', 'Harrow & Wealdstone', 18, 'tube', north],
        ['Northern', 'Morden', 21, 'tube', south]
      ]),
      stop('entur', 'NSR:StopPlace:4000', 'Jernbanetorget', 'metro', [
        ['31', 'Snarøya', 1, 'bus', 'C'],
        ['12', 'Majorstuen', 2, 'tram', 'A'],
        ['5', 'Vestli', 3, 'metro', '2'],
        ['31', 'Snarøya', 8, 'bus', 'C'],
        ['5', 'Vestli', 11, 'metro', '2'],
        ['12', 'Majorstuen', 12, 'tram', 'A'],
        ['VY190', 'Lillestrøm', 13, 'rail', '13'],
        ['31', 'Snarøya', 16, 'bus', 'C'],
        ['5', 'Vestli', 18, 'metro', '2']
      ])
    ]
  };
}

/** A row's queue of times, front first: each one's place and what it says. */
const queueOf = (row: Element) =>
  [...row.querySelectorAll<HTMLElement>('.dashboard-stack-item')].map(
    item => `${item.dataset['slot'] ?? ''}:${item.textContent.replaceAll(/\s+/g, '')}`
  );

/** The rows where a time in sight sits over the one in front of it: its right edge past that one's left edge. */
const overlapping = (rows: readonly Element[]) =>
  rows.filter(row => {
    const edges = [...row.querySelectorAll('.dashboard-stack-item')]
      .filter(item => Number(getComputedStyle(item).opacity) > 0)
      .map(item => item.getBoundingClientRect());
    return edges.slice(1).some((behind, index) => {
      const inFront = edges[index];
      return inFront !== undefined && behind.right > inFront.left + 1;
    });
  });

describe('EtaStack', () => {
  it("queues a route's later times behind its next one, each clear of the one in front", async () => {
    const screen = await render(<OwnedDashboard feed={{ arrivals: londonAndOslo }} groupByRoute />);
    const london = screen.getByRole('region', { name: 'TfL Elephant & Castle' });
    await expect.element(london.getByRole('listitem')).toHaveLength(4);
    const rows = london.getByRole('listitem').elements();
    const oslo = screen.getByRole('region', { name: 'Ruter Jernbanetorget' }).getByRole('listitem').elements();
    expect(oslo).toHaveLength(4);
    await laidOut();

    // Northern to Morden once, at 2 minutes, with 9, 15 and 21 waiting behind it.
    expect(rows.map(row => row.querySelector('.dashboard-dest-name')?.textContent)).toEqual([
      'Morden',
      'Harrow & Wealdstone',
      'High Barnet',
      'Edgware'
    ]);
    expect(rows.map(row => queueOf(row))).toEqual([
      ['front:2min', 'queued1:9min', 'queued2:15min', 'queued3:21min'],
      ['front:3min', 'queued1:10min', 'queued2:18min'],
      ['front:5min', 'queued1:12min'],
      ['front:16min']
    ]);
    // Each time in sight clear of the one in front of it, on both boards.
    expect(overlapping([...rows, ...oslo]).map(row => row.textContent)).toEqual([]);
    // A long destination keeps its whole name, coming in over the queue rather than giving way to it.
    const name = rows[1]?.querySelector(':scope .dashboard-dest strong');
    expect(name?.scrollWidth).toBeLessThanOrEqual(name?.clientWidth ?? 0);

    await expect.element(departuresIn(screen.container)).toMatchScreenshot('boards-grouped-by-route');
  });
});
