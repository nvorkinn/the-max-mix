import { Bike, House, Scooter, X, Zap } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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

/** A station's pin: a bubble with its count (a cross when closed), which hops once each time its count changes. */
function StationPin({ station, x, y }: Readonly<{ station: BikeTabStation; x: number; y: number }>) {
  const changes = useChangeCount(station.count);
  return (
    <div className="bikes-pin" data-level={station.level} style={{ translate: `${String(x)}px ${String(y)}px` }}>
      <span key={changes} className="bikes-pin-bubble" data-hop={changes > 0 || undefined}>
        {station.level === 'closed' ? <X aria-hidden="true" /> : station.count}
      </span>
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
  return row.docks === null ? row.system : `${row.system} · ${t('bikes.free_docks', { count: row.docks })}`;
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
