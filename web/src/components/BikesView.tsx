import { Bike, House, Scooter, X, Zap } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { bikesZoom, projector } from '../bikes/camera';
import type { MapTiles } from '../bikes/mapTiles';
import type { BikeKind, BikesTabProps, BikeTabRow, BikeTabStation } from '../dashboard/props';
import { useChangeCount } from '../hooks/useChangeCount';
import { useT } from '../i18n/translate';
import type { Translate } from '../i18n/translate';
import './bikes/bikes.css';

const BikesMap = lazy(() => import('./bikes/BikesMap'));

/** What the panel on the left and the tab bar on top take, which the map centres home beside and below. */
const PANEL_INSET = 408;
const BAR_INSET = 64;

const KIND_ICONS: Partial<Record<BikeKind, ReactNode>> = {
  bike: <Bike aria-hidden="true" />,
  cargo_bike: <Bike aria-hidden="true" />,
  ebike: <Zap aria-hidden="true" />,
  scooter: <Scooter aria-hidden="true" />
};

/**
 * Where in its waddle a pin is, from 0 to 1: the same for a station's key every time, and spread across the stations,
 * so the pins waddle out of step with each other and hop one after another when a batch of counts comes in together.
 */
function beatOf(key: string): number {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1009;
  return hash / 1009;
}

/**
 * `children` in a box that hops each time `value` changes, and not when it first shows. A change starts its box
 * afresh, and with it any box inside, which hops along without hopping for a change of its own.
 */
function Hopping({ value, className, children }: Readonly<{ value: number; className: string; children: ReactNode }>) {
  const changes = useChangeCount(value);
  return (
    <span key={changes} className={className} data-hop={changes > 0 || undefined}>
      {children}
    </span>
  );
}

/**
 * A station's pin, waddling on the spot: a bubble with its count (a cross when closed), with its e-bikes in a badge on
 * the corner when it has any. The bubble hops when its count changes, the badge when the e-bikes do.
 */
function StationPin({ station, x, y }: Readonly<{ station: BikeTabStation; x: number; y: number }>) {
  const style = { translate: `${String(x)}px ${String(y)}px`, '--beat': beatOf(station.key) } as CSSProperties;
  return (
    <div className="bikes-pin" data-level={station.level} style={style}>
      <Hopping value={station.count} className="bikes-pin-bubble">
        {station.level === 'closed' ? <X aria-hidden="true" /> : station.count}
        {station.ebikes > 0 && (
          <Hopping value={station.ebikes} className="bikes-pin-ebikes">
            <Zap aria-hidden="true" />
            {station.ebikes}
          </Hopping>
        )}
      </Hopping>
    </div>
  );
}

function rowName(row: BikeTabRow, t: Translate): string {
  if (row.type === 'station') return row.name;
  const noun = t(`bikes.noun.${row.kind}`);
  return `${row.system} ${noun}`;
}

function rowDetail(row: BikeTabRow, t: Translate): string | null {
  if (row.type === 'vehicle') {
    return row.range === null ? null : t('bikes.battery', { km: Math.round(row.range / 1000) });
  }
  const bikes = row.count - row.ebikes;
  return [
    ...(bikes > 0 ? [t('bikes.kind.bike', { count: bikes })] : []),
    ...(row.ebikes > 0 ? [t('bikes.kind.ebike', { count: row.ebikes })] : []),
    ...(row.docks === null ? [] : [t('bikes.free_docks', { count: row.docks })])
  ].join(' · ');
}

/** The panel on the left: what there is to rent, in three tiles, and the nearest of it. */
function Panel({ tab }: Readonly<{ tab: BikesTabProps }>) {
  const t = useT();
  return (
    <aside className="bikes-panel" aria-labelledby="bikes-panel-title">
      <h2 id="bikes-panel-title">{t('bikes.grab')}</h2>
      <div className="bikes-totals">
        {(['bikes', 'scooters', 'ebikes'] as const).map(kind => (
          <div key={kind} className="bikes-total" data-kind={kind}>
            <strong>{tab.totals[kind]}</strong>
            <span>{t(`bikes.tile.${kind}`, { count: tab.totals[kind] })}</span>
          </div>
        ))}
      </div>
      {tab.nearest.length > 0 && (
        <ol className="bikes-nearest" aria-label={t('bikes.nearest')}>
          {tab.nearest.map(row => {
            const detail = rowDetail(row, t);
            return (
              <li key={row.key}>
                {row.type === 'station' ? (
                  <span className="bikes-badge" data-level={row.level}>
                    {row.count}
                  </span>
                ) : (
                  <span className="bikes-badge" data-kind={row.kind}>
                    {KIND_ICONS[row.kind]}
                  </span>
                )}
                <span className="bikes-row-text">
                  <span className="bikes-row-name">{rowName(row, t)}</span>
                  {detail && <span className="bikes-row-detail">{detail}</span>}
                </span>
                <span className="bikes-row-walk">{t('bikes.minutes', { minutes: row.minutes })}</span>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

/**
 * The Bikes tab (design B, "toy town", of the Max Mix bike share canvas): a map round home in a toy style, with the
 * stations as bubbles of their counts, the vehicles parked away from them as dots by kind, and home; the panel summing
 * them on the left; and the systems' and the map's credits under it all. Without `tiles` (no map extract to read yet)
 * the pins stand on the plain ground, where they would be on the map.
 */
export default function BikesView({ tab, tiles }: Readonly<{ tab: BikesTabProps; tiles: MapTiles | null }>) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const view = { ...size, left: PANEL_INSET, top: BAR_INSET };
  const zoom = bikesZoom(tab.home.latitude, (size.height - BAR_INSET) / 2);
  const project = projector(tab.home, zoom, view);
  const homeAt = project(tab.home);
  const credits = [...tab.credits, ...(tiles ? [t('bikes.map_credit')] : [])];
  return (
    <div ref={ref} className="bikes-view" data-stale={tab.stale || undefined}>
      {tiles && size.height > 0 && (
        <Suspense fallback={null}>
          <BikesMap tiles={tiles} home={tab.home} zoom={zoom} padding={{ left: PANEL_INSET, top: BAR_INSET }} />
        </Suspense>
      )}
      {size.width > 0 && (
        <div className="bikes-pins" aria-hidden="true">
          {tab.vehicles.map(vehicle => {
            const { x, y } = project(vehicle);
            return (
              <span
                key={vehicle.key}
                className="bikes-vehicle"
                data-kind={vehicle.kind}
                style={{ translate: `${String(x)}px ${String(y)}px` }}
              />
            );
          })}
          {tab.stations.map(station => {
            const { x, y } = project(station);
            return <StationPin key={station.key} station={station} x={x} y={y} />;
          })}
          {/* Over the pins, so a station by the door doesn't hide it. */}
          <span className="bikes-home" style={{ translate: `${String(homeAt.x)}px ${String(homeAt.y)}px` }}>
            <House />
          </span>
        </div>
      )}
      <Panel tab={tab} />
      {credits.length > 0 && <p className="bikes-credits">{credits.join(' · ')}</p>}
      {tab.closed && (
        <p className="bikes-closed">
          <span className="bikes-closed-mark" aria-hidden="true" />
          {t('bikes.closed', { name: tab.closed })}
        </p>
      )}
    </div>
  );
}
