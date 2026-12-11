import { Bike } from 'lucide-react';
import { useId } from 'react';
import { CARD_WALK_MINUTES } from '../../bikes/board';
import { WALK_METRES_PER_MINUTE } from '../../bikes/nearby';
import type { BikeCardStation, BikesBoardProps, MetresFromHome } from '../../dashboard/props';
import { localeOf, useLanguage } from '../../i18n/language';
import { useT } from '../../i18n/translate';

/** The mini map's size, and how far from its middle (home) the farthest station is drawn. */
const MAP_PX = 176;
const MIDDLE = MAP_PX / 2;
const REACH_PX = 70;
/** The ring round home: the card's walk, which its header counts the bikes within. */
const RING_METRES = CARD_WALK_MINUTES * WALK_METRES_PER_MINUTE;
/** A station's pin, and home's marker; a pin is drawn no nearer home than both together. */
const PIN_RADIUS = 12;
const HOME_RADIUS = 9;
const CLEAR_OF_HOME_PX = PIN_RADIUS + HOME_RADIUS;

/**
 * A schematic of what's round home, drawn to scale but with no streets: home in the middle, a dashed ring at the card's
 * walk, the stations as pins with their counts and the vehicles parked away from them as dots. The scale fits the ring
 * and the farthest station; vehicles beyond that are left off.
 */
function MiniMap({
  stations,
  vehicles,
  label
}: Readonly<{ stations: BikeCardStation[]; vehicles: MetresFromHome[]; label: string }>) {
  const reach = Math.max(RING_METRES, ...stations.map(station => Math.hypot(station.east, station.north)));
  const scale = REACH_PX / reach;
  const x = (place: MetresFromHome) => MIDDLE + place.east * scale;
  const y = (place: MetresFromHome) => MIDDLE - place.north * scale;
  // A station by the door would hide home under its pin: it moves out, the way it lies, until they just touch.
  const pinAt = (station: MetresFromHome) => {
    const off = Math.hypot(station.east, station.north) * scale;
    if (off >= CLEAR_OF_HOME_PX) return { cx: x(station), cy: y(station) };
    const angle = off === 0 ? Math.PI / 2 : Math.atan2(station.north, station.east);
    return { cx: MIDDLE + Math.cos(angle) * CLEAR_OF_HOME_PX, cy: MIDDLE - Math.sin(angle) * CLEAR_OF_HOME_PX };
  };
  return (
    <svg
      className="dashboard-bikes-map"
      width={MAP_PX}
      height={MAP_PX}
      viewBox={`0 0 ${String(MAP_PX)} ${String(MAP_PX)}`}
      role="img"
      aria-label={label}
    >
      <circle className="dashboard-bikes-ring" cx={MIDDLE} cy={MIDDLE} r={RING_METRES * scale} />
      {vehicles
        .filter(vehicle => Math.hypot(vehicle.east, vehicle.north) <= reach)
        .map(vehicle => (
          // Vehicles have no ids (GBFS changes them each trip): where each is tells them apart.
          <circle
            key={`${String(vehicle.east)},${String(vehicle.north)}`}
            className="dashboard-bikes-vehicle"
            cx={x(vehicle)}
            cy={y(vehicle)}
            r={5}
          />
        ))}
      <circle className="dashboard-bikes-home" cx={MIDDLE} cy={MIDDLE} r={HOME_RADIUS} />
      <path className="dashboard-bikes-home-roof" d={`M${String(MIDDLE - 4)} ${String(MIDDLE + 1)}l4-4 4 4v4h-8z`} />
      {stations.map(station => {
        const { cx, cy } = pinAt(station);
        return (
          <g key={station.key} className="dashboard-bikes-pin" data-level={station.level}>
            <circle cx={cx} cy={cy} r={PIN_RADIUS} />
            <text x={cx} y={cy + 4.5} textAnchor="middle">
              {station.count}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * The bikes card, a board along the bottom after the stops': how many bikes are docked within a 5-minute walk, a
 * mini map of what's round home, the three nearest stations with something to rent and their counts, and one line
 * summing the vehicles parked away from any station. Its heading and rows are a board's lines, so it turns in and out
 * of its place line by line like a stop's board. With `onOpen`, a tap anywhere on it opens the Bikes tab.
 */
export default function BikesBoard({ nearby, stations, vehicles, dockless, stale, onOpen }: Readonly<BikesBoardProps>) {
  const id = useId();
  const t = useT();
  const language = useLanguage();
  const kinds =
    dockless &&
    new Intl.ListFormat(localeOf(language), { type: 'conjunction' }).format(
      dockless.counts.map(({ kind, count }) => t(`bikes.kind.${kind}`, { count }))
    );
  return (
    <section className="dashboard-board dashboard-bikes" aria-labelledby={`${id}-title`}>
      <div className="dashboard-board-head">
        <span className="dashboard-bikes-mark" aria-hidden="true">
          <Bike className="lucide" />
        </span>
        <h2 id={`${id}-title`}>{t('bikes.nearby')}</h2>
        <span className="dashboard-bikes-total" data-none={nearby === 0 || undefined}>
          <strong>{nearby}</strong> {t('bikes.within', { minutes: CARD_WALK_MINUTES })}
        </span>
      </div>
      <div className="dashboard-bikes-body">
        <MiniMap stations={stations} vehicles={vehicles} label={t('bikes.map')} />
        <ol className="dashboard-rows dashboard-bikes-rows" data-stale={stale}>
          {stations.map(station => (
            <li key={station.key} aria-label={`${station.name}, ${t('bikes.to_rent', { count: station.count })}`}>
              <span className="dashboard-bikes-station">{station.name}</span>
              <span className="dashboard-bikes-count" data-level={station.level}>
                {station.count}
              </span>
            </li>
          ))}
          {dockless && kinds && (
            <li className="dashboard-bikes-dockless">
              <span className="dashboard-bikes-dot" aria-hidden="true" />
              <span className="dashboard-bikes-dockless-text">
                {t('bikes.dockless', { vehicles: kinds, minutes: dockless.minutes })}
              </span>
            </li>
          )}
        </ol>
      </div>
      {onOpen && (
        <button type="button" className="dashboard-bikes-open" aria-label={t('bikes.open')} onClick={onOpen} />
      )}
    </section>
  );
}
