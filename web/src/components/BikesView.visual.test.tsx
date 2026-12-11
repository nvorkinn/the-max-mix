// cspell:ignore Birkelunden Bysykkel Grünerløkka's maplibregl nord Olaf Ryes Sofienbergparken
import type { StoredBikes } from 'countdown-api';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import fixture from '../../../vendor/countdown-api/src/countdown_api/fixtures/bikes.json';
import { DASHBOARD_NOW } from '../../../e2e/fake-countdown';
import { bikesTab } from '../bikes/tab';
import type { TabBarProps } from '../dashboard/props';
import { defined } from '../test/defined';
import type { MapTiles } from '../bikes/mapTiles';
import { answerFetches, boxOf, expectNoSideScroll, expectTouchTargets, Tab } from '../test/visual';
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

const pinOf = (container: HTMLElement, level: string) =>
  [...container.querySelectorAll<HTMLElement>(`.bikes-pin[data-level='${CSS.escape(level)}'] .bikes-pin-bubble`)].map(
    pin => pin.getBoundingClientRect()
  );

describe('BikesView', () => {
  it("shows Grünerløkka's stations, scooters and home, the nearest five and what there is to rent", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:59.9227,10.7586')} />);
    const panel = screen.getByRole('complementary', { name: 'Grab a ride' });
    await expect.element(panel).toBeVisible();
    expect(panel.getByText('9', { exact: true }).element().nextElementSibling?.textContent).toBe('bikes');
    expect(panel.getByText('3', { exact: true }).element().nextElementSibling?.textContent).toBe('scooters');
    expect(panel.getByText('1', { exact: true }).element().nextElementSibling?.textContent).toBe('e-bike');
    const rows = panel.getByRole('listitem').elements();
    expect(rows.map(row => row.querySelector('.bikes-row-name')?.textContent)).toEqual([
      'Olaf Ryes plass',
      'Voi scooter',
      'Ryde scooter',
      'Voi e-bike',
      'Birkelunden'
    ]);
    // The panel holds all five without spilling.
    expect(panel.element().scrollHeight).toBeLessThanOrEqual(panel.element().clientHeight);

    // Home in the middle of what the panel and the tab bar leave, its stations round it, the closed one crossed.
    const home = screen.container.querySelector('.bikes-home')?.getBoundingClientRect();
    const view = screen.container.querySelector('.bikes-view')?.getBoundingClientRect();
    if (!home || !view) throw new Error('no home or no view');
    expect(home.left + home.width / 2).toBeCloseTo(view.left + 408 + (view.width - 408) / 2, 0);
    expect(pinOf(screen.container, 'plenty')).toHaveLength(1);
    expect(pinOf(screen.container, 'few')).toHaveLength(1);
    expect(pinOf(screen.container, 'empty')).toHaveLength(1);
    expect(pinOf(screen.container, 'closed')).toHaveLength(1);
    expect(screen.container.querySelectorAll('.bikes-vehicle')).toHaveLength(4);
    // Every pin clear of the panel.
    for (const pin of screen.container.querySelectorAll('.bikes-pin-bubble, .bikes-vehicle')) {
      expect(pin.getBoundingClientRect().left).toBeGreaterThan(boxOf(panel).right);
    }

    await expect.element(screen.getByText('Oslo Bysykkel · Voi · Ryde')).toBeVisible();
    await expect.element(screen.getByText('Sofienbergparken nord is closed')).toBeVisible();
    await expect
      .element(defined(screen.container.querySelector<HTMLElement>('.tablet-container')))
      .toMatchScreenshot('bikes-tab-oslo');
  });

  it("badges each station's e-bikes on its pin, and counts them apart from its bikes in the nearest", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:40.7580,-73.9855')} />);
    const panel = screen.getByRole('complementary', { name: 'Grab a ride' });
    const details = panel
      .getByRole('listitem')
      .elements()
      .map(row => row.querySelector('.bikes-row-detail')?.textContent);
    expect(details).toContain('6 bikes · 2 e-bikes · 30 free docks');
    expect(details).toContain('1 e-bike · 49 free docks');
    // A badge on every station with e-bikes, none on those without.
    const badges = [...screen.container.querySelectorAll('.bikes-pin')].map(
      pin => pin.querySelector('.bikes-pin-ebikes')?.textContent
    );
    expect(badges).toEqual(['2', '1', '4', '3', undefined, undefined]);
    await expect
      .element(defined(screen.container.querySelector<HTMLElement>('.tablet-container')))
      .toMatchScreenshot('bikes-tab-midtown');
  });

  it("hops a pin's bubble when its count changes and its e-bike badge when its e-bikes do, each a beat apart", async () => {
    const before = bikesAt('v1:bikes:40.7580,-73.9855');
    const screen = await render(<BikesTab bikes={before} />);
    const pin = (name: string) => {
      const index = before.stations.findIndex(station => station.name === name);
      return defined(screen.container.querySelectorAll<HTMLElement>('.bikes-pin')[index]);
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
    const beats = [...screen.container.querySelectorAll<HTMLElement>('.bikes-pin')].map(each =>
      each.style.getPropertyValue('--beat')
    );
    expect(new Set(beats).size).toBe(beats.length);
  });

  it("draws the tab bar dark on the cream, the Bikes tab's pill dark, each tab big enough for a finger", async () => {
    const screen = await render(<BikesTab bikes={bikesAt('v1:bikes:40.7580,-73.9855')} />);
    const bikes = screen.getByRole('tab', { name: 'Bikes' });
    await expect.element(bikes).toHaveAttribute('aria-selected', 'true');
    await expect.element(bikes).toHaveStyle({ backgroundColor: 'rgb(43, 36, 24)', color: 'rgb(242, 234, 214)' });
    await expect.element(screen.getByRole('tab', { name: 'Dashboard' })).toHaveStyle({ color: 'rgb(43, 36, 24)' });
    await expect.element(screen.getByText('Citi Bike · Data: Lime')).toBeVisible();
    expect(screen.container.querySelector('.bikes-closed')).toBeNull();
    expectTouchTargets(defined(screen.container.querySelector('.floating-bar')));
    expectNoSideScroll();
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
