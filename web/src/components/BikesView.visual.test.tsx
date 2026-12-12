// cspell:ignore Birkelunden Bysykkel Grønland Grünerløkka's maplibregl nord Olaf Ryes Sofienbergparken
import type { StoredBikes } from 'countdown-api';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { DASHBOARD_NOW } from '../../../e2e/fake-countdown';
import { bikesTab } from '../bikes/tab';
import type { TabBarProps } from '../dashboard/props';
import { defined } from '../test/defined';
import type { MapTiles } from '../bikes/mapTiles';
import extract from '../test/fixtures/oslo-0184.pmtiles?url';
import { answerFetches, expectNoSideScroll, expectTouchTargets, Tab } from '../test/visual';
import BikesView from './BikesView';
import TabBar from './dashboard/TabBar';

const noop = () => {};
const BAR: TabBarProps = {
  active: 'bikes',
  onSelect: noop,
  person: { name: 'max', pictureUrl: null },
  onSearch: null,
  now: DASHBOARD_NOW,
  clockFormat: '24h',
  hasBikes: true
};

/** countdown-api's example at `key`, as if the provider fetched it at DASHBOARD_NOW. */
function bikesAt(key: string): StoredBikes {
  const position = fixture.positions.find(entry => entry.key === key);
  if (!position) throw new Error(`no ${key} in bikes.json`);
  return { ...(position.value as StoredBikes), fetched_at: DASHBOARD_NOW.toISOString() };
}

/**
 * `bikes` moved, stations and vehicles alike, so its home is at `latitude`, `longitude`: the same layout round another
 * home, such as one a map extract here covers.
 */
function movedTo(bikes: StoredBikes, latitude: number, longitude: number): StoredBikes {
  const north = latitude - bikes.position.latitude;
  const east = longitude - bikes.position.longitude;
  const move = <T extends { latitude: number; longitude: number }>(place: T): T => ({
    ...place,
    latitude: place.latitude + north,
    longitude: place.longitude + east
  });
  return {
    ...bikes,
    position: move(bikes.position),
    stations: bikes.stations.map(station => move(station)),
    vehicles: bikes.vehicles.map(vehicle => move(vehicle))
  };
}

/** The Bikes tab as TabletView draws it: with no map extract to read (`tiles`), the pins on the plain ground. */
function BikesTab({ bikes, tiles = null }: Readonly<{ bikes: StoredBikes; tiles?: MapTiles | null }>) {
  return (
    <Tab onPhoto={false}>
      <div className="floating-bar on-map">
        <TabBar {...BAR} />
      </div>
      <BikesView tab={bikesTab(bikes, DASHBOARD_NOW)} tiles={tiles} />
    </Tab>
  );
}

/** The stations' pins, not home's. */
const STATIONS = '.bikes-pin[data-level]';

const pinOf = (container: HTMLElement, level: string) =>
  [...container.querySelectorAll<HTMLElement>(`.bikes-pin[data-level='${CSS.escape(level)}'] .bikes-pin-bubble`)].map(
    pin => pin.getBoundingClientRect()
  );

describe('BikesView', () => {
  it("shows Grünerløkka's stations, scooters and home on the map, home in the middle under the tab bar", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:59.9227,10.7586')} />);
    // Only the map: no panel over it.
    expect(screen.container.querySelector('aside')).toBeNull();

    // Home in the middle of what the tab bar leaves, a pin like the stations' and waddling with them.
    const homePin = defined(screen.container.querySelector<HTMLElement>('.bikes-home'));
    const bubble = defined(homePin.querySelector<HTMLElement>(':scope > .bikes-pin-bubble'));
    const home = bubble.getBoundingClientRect();
    const view = defined(screen.container.querySelector('.bikes-view')).getBoundingClientRect();
    expect(home.left + home.width / 2).toBeCloseTo(view.left + view.width / 2, 0);
    expect(homePin.style.getPropertyValue('--stem')).not.toBe('0px');
    await expect.element(bubble).toHaveStyle({ backgroundColor: 'rgb(31, 58, 138)' });
    // A size bigger than a station's bubble.
    expect(home.width).toBeGreaterThan(defined(pinOf(screen.container, 'plenty')[0]).width);
    // Every station red, open or empty; only the closed one grey.
    const open = screen.container.querySelectorAll<HTMLElement>(
      `${STATIONS}:not([data-level='closed']) .bikes-pin-bubble`
    );
    expect(new Set([...open].map(pin => getComputedStyle(pin).backgroundColor))).toEqual(new Set(['rgb(231, 96, 79)']));
    // Olaf Ryes plass is by the door: home stretches on its stem, its bubble clear above the station's.
    const byTheDoor = defined(pinOf(screen.container, 'plenty')[0]);
    expect(homePin).toHaveAttribute('data-stem');
    expect(home.bottom).toBeLessThan(byTheDoor.top);
    expect(pinOf(screen.container, 'plenty')).toHaveLength(1);
    // Birkelunden, the station with a few, would stand under the tab bar, so it isn't drawn.
    expect(pinOf(screen.container, 'few')).toHaveLength(0);
    expect(pinOf(screen.container, 'empty')).toHaveLength(1);
    expect(pinOf(screen.container, 'closed')).toHaveLength(1);
    expect(screen.container.querySelectorAll(':scope .bikes-pins .bikes-vehicle')).toHaveLength(4);
    // Each company's vehicles in its brand's colours, named in the legend in the corner: Ryde green ringed in black.
    await expect.element(screen.getByRole('list')).toHaveTextContent('RydeVoi');
    const ryde = defined(
      screen.container.querySelector<HTMLElement>(':scope .bikes-legend li:first-child .bikes-vehicle')
    );
    expect(getComputedStyle(ryde).borderColor).toBe('rgb(17, 17, 17)');

    await expect.element(screen.getByText('Oslo Bysykkel · Voi · Ryde')).toBeVisible();
    await expect.element(screen.getByText('Sofienbergparken nord is closed')).toBeVisible();
    await expect
      .element(defined(screen.container.querySelector<HTMLElement>('.tablet-container')))
      .toMatchScreenshot('bikes-tab-oslo');
  });

  it("badges each station's e-bikes on its pin", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:40.7580,-73.9855')} />);
    // Nothing by the door: home stands as short as the stations.
    expect(screen.container.querySelector('.bikes-home')).not.toHaveAttribute('data-stem');
    // A badge on every station with e-bikes, none on those without.
    const badges = [...screen.container.querySelectorAll(STATIONS)].map(
      pin => pin.querySelector('.bikes-pin-ebikes')?.textContent
    );
    // The two stations without that would stand under the tab bar aren't drawn.
    expect(badges).toEqual(['2', '1', '4', '3']);
    await expect
      .element(defined(screen.container.querySelector<HTMLElement>('.tablet-container')))
      .toMatchScreenshot('bikes-tab-midtown');
  });

  it("hops a pin's bubble when its count changes and its e-bike badge when its e-bikes do, each a beat apart", async () => {
    const before = bikesAt('v1:bikes:40.7580,-73.9855');
    const screen = await render(<BikesTab bikes={before} />);
    const pin = (name: string) => {
      const index = before.stations.findIndex(station => station.name === name);
      return defined(screen.container.querySelectorAll<HTMLElement>(STATIONS)[index]);
    };
    const hops = (name: string) =>
      [pin(name).querySelector('.bikes-pin-bubble'), pin(name).querySelector('.bikes-pin-ebikes')].map(box =>
        box?.hasAttribute('data-hop')
      );
    expect(hops('W 45 St & 8 Ave')).toEqual([false, false]);

    // A bike taken from one station, and an e-bike swapped for a bike at another.
    const changed: Partial<Record<string, Partial<StoredBikes['stations'][number]['available']>>> = {
      'W 45 St & 8 Ave': { bike: 5 },
      'W 43 St & 6 Ave': { bike: 13, ebike: 3 }
    };
    const after: StoredBikes = {
      ...before,
      stations: before.stations.map(station => ({
        ...station,
        available: { ...station.available, ...changed[station.name] }
      }))
    };
    await screen.rerender(<BikesTab bikes={after} />);
    expect(hops('W 45 St & 8 Ave')).toEqual([true, false]);
    expect(hops('W 43 St & 6 Ave')).toEqual([false, true]);
    expect(hops('W 41 St & 8 Ave')).toEqual([false, false]);
    // Each pin keeps its own beat, so they don't waddle or hop in step.
    const beats = [...screen.container.querySelectorAll<HTMLElement>(STATIONS)].map(each =>
      each.style.getPropertyValue('--beat')
    );
    expect(new Set(beats).size).toBe(beats.length);
  });

  it("draws the tab bar as a cream capsule, the Bikes tab's pill dark, each tab big enough for a finger", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:40.7580,-73.9855')} />);
    const bikes = screen.getByRole('tab', { name: 'Bikes' });
    await expect.element(bikes).toHaveAttribute('aria-selected', 'true');
    await expect.element(bikes).toHaveStyle({ backgroundColor: 'rgb(43, 36, 24)', color: 'rgb(242, 234, 214)' });
    await expect.element(screen.getByRole('tab', { name: 'Dashboard' })).toHaveStyle({ color: 'rgb(43, 36, 24)' });
    await expect.element(screen.getByText('Citi Bike · Data: Lime')).toBeVisible();
    expect(screen.container.querySelector('.bikes-closed')).toBeNull();
    expectTouchTargets(defined(screen.container.querySelector('.floating-bar')));
    // A cream capsule inset from the screen's edges, and nothing frosted behind it.
    const bar = defined(screen.container.querySelector<HTMLElement>(':scope .floating-bar .dashboard-bar'));
    await expect.element(bar).toHaveStyle({ backgroundColor: 'rgb(255, 250, 240)', borderRadius: '32px' });
    const box = bar.getBoundingClientRect();
    const view = defined(screen.container.querySelector('.bikes-view')).getBoundingClientRect();
    expect(box.top - view.top).toBe(12);
    expect(box.left - view.left).toBe(12);
    expect(view.right - box.right).toBe(12);
    const floating = defined(screen.container.querySelector('.floating-bar'));
    expect(getComputedStyle(floating, '::before').content).toBe('none');
    // The bar morphs between tabs: while a tab change runs it is lifted out of the screen's fade under its own name.
    expect(getComputedStyle(bar).viewTransitionName).toBe('none');
    document.documentElement.dataset['tabChange'] = '';
    expect(getComputedStyle(bar).viewTransitionName).toBe('tab-bar');
    delete document.documentElement.dataset['tabChange'];
    // No pin is drawn even partly under the capsule.
    for (const pin of screen.container.querySelectorAll(
      ':scope .bikes-pins .bikes-pin-bubble, :scope .bikes-pins .bikes-vehicle'
    )) {
      expect(pin.getBoundingClientRect().top).toBeGreaterThan(box.bottom);
    }
    expectNoSideScroll();
  });

  it('draws the streets round home from a real map extract under the pins, once every tile in view is drawn', async () => {
    // Oslo 0184, Grønland: test/fixtures/oslo-0184.pmtiles is Protomaps' map of the streets round it, cut as
    // countdown-server cuts a kiosk's, with Grünerløkka's stations and vehicles moved there.
    const tiles = { url: new URL(extract, location.href).href, headers: new Headers() };
    const screen = await render(
      <BikesTab bikes={movedTo(bikesAt('v1:bikes:59.9227,10.7586'), 59.9122, 10.758)} tiles={tiles} />
    );
    await vi.waitFor(() => defined(screen.container.querySelector('.bikes-map[data-drawn]')), { timeout: 15_000 });
    await expect
      .element(defined(screen.container.querySelector<HTMLElement>('.tablet-container')))
      .toMatchScreenshot('bikes-tab-map-0184');
  });

  it("lays MapLibre's map over the whole view, under the pins, after MapLibre's own style sheet comes", async () => {
    // No extract to read: the map stays empty, but its box is what's measured.
    answerFetches(() => ({ status: 404 }));
    const tiles = { url: 'https://api.countdown.build/api/devices/bikes/map', headers: new Headers() };
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:40.7580,-73.9855')} tiles={tiles} />);
    const view = defined(screen.container.querySelector('.bikes-view'));
    const map = await vi.waitFor(() => defined(screen.container.querySelector('.bikes-map.maplibregl-map')), {
      timeout: 10_000
    });
    expect(getComputedStyle(map).position).toBe('absolute');
    const { top, left, width, height } = view.getBoundingClientRect();
    expect(map.getBoundingClientRect()).toMatchObject({ top, left, width, height });
    expect(height).toBeGreaterThan(0);
  });
});
