// cspell:ignore Jernbanetorget Snarøya Majorstuen Vestli Lillestrøm GZZLUEAC
import { expect, test, type Page } from '@playwright/test';
import { advance } from './clock.ts';
import { DASHBOARD_NOW } from './dashboard.ts';
import { dashboardConfig, fakeCountdownServer, fakeFeed } from './fake-countdown.ts';
import { fakeSpotify } from './fake-spotify.ts';

// The Dashboard's journeys that need the built app: its motion, which must stay smooth on the Pi, and a board's times
// after another tab has shown. How its parts look and fit is in the visual tests beside them, and its logic and timers in
// the unit tests (see the test map in README.md).

// The Dashboard's animations must stay smooth on the Pi, so they may only change opacity and transforms, which the GPU
// composites without laying the page out again. The motion test drives the live feed and the clock through a bus
// leaving, the 35 overtaking the 148 and the weather moving on, and checks every transition and animation that ran.

const NOW = new Date('2026-11-17T09:20:00Z');
// The page opens two and a half minutes after the feed was read, ten seconds before the first move. Every second the
// page's clock passes costs the test real time (the Dashboard redraws each one), so it does not start at NOW.
const START = new Date(NOW.getTime() + 150_000);

/** A bus at the kiosk's stop, due at `time` (09:mm:ss). */
const bus = (vehicle: string, line: string, destination: string, time: string) => ({
  vehicle_id: vehicle,
  line,
  destination,
  expected_at: `2026-11-17T${time}Z`,
  platform: null,
  mode: null
});

/** The bus stop's departures as countdown-server sends them, read at 09:20. */
function busStop(departures: object[]) {
  const stop = { stop_id: '490000077E', name: 'Elephant & Castle', mode: 'bus', stop_letter: 'E', modes: [] };
  return {
    stops: [{ source: 'tfl', id: '490000077E', departures: { fetched_at: NOW.toISOString(), ...stop, departures } }]
  };
}

const oxfordCircus = bus('LX11AVC', '12', 'Oxford Circus', '09:22:00');
const newCross = bus('LTZ1234', '343', 'New Cross', '09:26:00');
const whiteCity = bus('LX11AVE', '148', 'White City', '09:28:00');
const aldgate = bus('LX11AVF', '40', 'Aldgate', '09:35:00');
/** The 35 to Clapham Junction, first behind the 148 and then, at 09:22:40, ahead of it. */
const behind = bus('LX11AVD', '35', 'Clapham Junction', '09:29:00');
const ahead = { ...behind, expected_at: '2026-11-17T09:27:30Z' };

/**
 * Records the property of every transition that starts, and the properties the keyframes of every animation change on
 * the Dashboard's rows and notices, read as the animation is given (the page's clock runs far faster than the screen's).
 */
async function recordMotion(page: Page) {
  await page.addInitScript(() => {
    // What was seen goes on the page's root element, for the test to read.
    // eslint-disable-next-line unicorn/consistent-function-scoping -- The init script runs in the page, apart from this file.
    const note = (kind: string) => {
      const root = document.documentElement;
      root.dataset['motion'] = `${root.dataset['motion'] ?? ''} ${kind}`;
    };
    document.addEventListener(
      'transitionstart',
      event => {
        note(`transition:${event.propertyName}`);
      },
      { capture: true }
    );
    const ignored = new Set(['offset', 'easing', 'composite', 'computedOffset']);
    const read = (element: Element) => {
      for (const animation of element.getAnimations()) {
        const keyframes = (animation.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
        const properties = keyframes.flatMap(frame => Object.keys(frame));
        for (const property of properties) {
          if (!ignored.has(property)) note(`animation:${property}`);
        }
      }
    };
    new MutationObserver(records => {
      for (const record of records) {
        if (record.target instanceof Element) read(record.target);
        const added = record.addedNodes;
        for (const node of added) {
          if (!(node instanceof Element)) continue;
          read(node);
          const inside = node.querySelectorAll('*');
          for (const element of inside) read(element);
        }
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-row', 'data-arriving', 'class']
    });
  });
}

const motion = async (page: Page) =>
  new Set(((await page.locator('html').getAttribute('data-motion')) ?? '').split(' ').filter(Boolean));

// Grouped by route (the config's arrivals.group_by_route), a board has a row per route (line and destination) with its
// next time in front and the ones after it queued behind it, instead of a row per departure.

type Leg = readonly [line: string, destination: string, minutes: number, mode: string, platform: string | null];

/** A stop and its departures, as countdown-server's getArrivals answers it, each leg `minutes` from DASHBOARD_NOW. */
function routeStop(source: 'tfl' | 'entur', id: string, name: string, mode: string, legs: readonly Leg[]) {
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
      routeStop('tfl', '940GZZLUEAC', 'Elephant & Castle Underground Station', 'tube', [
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
      routeStop('entur', 'NSR:StopPlace:4000', 'Jernbanetorget', 'metro', [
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

/** Opens the Dashboard of an owned kiosk whose boards are grouped by route, with the page's clock fixed. */
async function showGrouped(page: Page) {
  await fakeSpotify(page);
  const config = dashboardConfig();
  await fakeCountdownServer(page, { ...config, arrivals: { ...config.arrivals, group_by_route: true } });
  await fakeFeed(page, DASHBOARD_NOW, { arrivals: londonAndOslo });
  await page.clock.setFixedTime(DASHBOARD_NOW);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('.dashboard-rows li')).toHaveCount(8);
}

test.describe('Dashboard', { tag: '@dashboard' }, () => {
  test.describe('motion', () => {
    // The motion itself is under test (playwright.config.ts asks for reduced motion everywhere else).
    test.use({ contextOptions: { reducedMotion: 'no-preference' } });
    test('a bus leaving, a bus overtaking and the weather moving on change only opacity and transforms', async ({
      page
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      // The Dashboard's own motion: Dynamic's colour fades follow the music, not the Dashboard.
      await page.addInitScript(() => {
        localStorage.setItem('maxmix.dynamicColour', 'off');
      });
      await fakeSpotify(page);
      await fakeCountdownServer(page, dashboardConfig());
      // A stream every second, each with what the server knows by then.
      let hasOvertaken = false;
      await fakeFeed(page, NOW, {
        retryMs: 1000,
        arrivals: () => busStop([oxfordCircus, newCross, whiteCity, hasOvertaken ? ahead : behind, aldgate])
      });
      await recordMotion(page);
      await page.clock.install({ time: START });
      await page.clock.pauseAt(new Date(START.getTime() + 1000));
      await page.goto('/');
      const buses = page.getByRole('region', { name: /^TfL / });
      await expect(buses.getByText('Oxford Circus')).toBeVisible();
      const destinations = () => buses.locator('li strong').allTextContents();
      expect(await destinations()).toEqual(['Oxford Circus', 'New Cross', 'White City', 'Clapham Junction']);

      // 09:22:40: the 35 has passed the 148, and its row slides up past it.
      await advance(page, 10_000);
      hasOvertaken = true;
      // The clock moves on a second at a time until the next stream has brought it: the stream's round trip is real
      // time, and a slow one can miss a fixed couple of seconds, leaving the page waiting on a paused clock.
      await expect
        .poll(async () => {
          await advance(page, 1000);
          return destinations();
        })
        .toEqual(['Oxford Circus', 'New Cross', 'Clapham Junction', 'White City']);

      // A minute after the 12 was due it leaves: its row fades, then the rest move up and the 40 fades in.
      await advance(page, 20_000);
      await expect.poll(destinations).toEqual(['New Cross', 'Clapham Junction', 'White City', 'Aldgate']);

      const seen = await motion(page);
      expect([...seen]).toEqual(
        expect.arrayContaining(['animation:opacity', 'transition:opacity', 'transition:transform'])
      );
      expect([...seen].filter(kind => !/:(opacity|transform)$/.test(kind))).toEqual([]);
    });
  });

  test('times that change while another tab shows still queue apart, none over another, when the Dashboard comes back', async ({
    page
  }) => {
    await showGrouped(page);
    // On Settings the Dashboard is hidden but still drawn: the front train goes, and the next one's time is "Due".
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.clock.setFixedTime(new Date(DASHBOARD_NOW.getTime() + 3.5 * 60_000));
    await page.getByRole('tab', { name: 'Dashboard' }).click();

    const london = page.getByRole('region', { name: 'TfL Elephant & Castle' });
    await expect(london.locator('li').first()).toContainText('Due');
    // Each time's left edge clear of the right edge of the one waiting behind it.
    const overlaps = () =>
      london.locator('li').evaluateAll(rows =>
        rows.flatMap(row => {
          const edges = [...row.querySelectorAll('.dashboard-stack-item:not([data-slot="gone"])')]
            .filter(item => Number(getComputedStyle(item).opacity) > 0)
            .map(item => item.getBoundingClientRect());
          return edges
            .slice(1)
            .filter((queued, index) => {
              const inFront = edges[index];
              return inFront !== undefined && queued.right > inFront.left + 1;
            })
            .map(() => row.textContent);
        })
      );
    await expect.poll(overlaps).toEqual([]);
  });
});
