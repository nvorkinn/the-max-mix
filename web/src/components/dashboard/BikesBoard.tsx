import { Bike, Zap } from 'lucide-react';
import { useId } from 'react';
import { CARD_WALK_MINUTES } from '../../bikes/board';
import type { BikesBoardProps } from '../../dashboard/props';
import { localeOf, useLanguage } from '../../i18n/language';
import { useT } from '../../i18n/translate';

/** A count in one of a row's columns, its kind's icon before it, dimmed when there are none. */
function Count({ count, icon }: Readonly<{ count: number; icon: typeof Bike }>) {
  const Icon = icon;
  return (
    <span className="dashboard-bikes-count" data-none={count === 0 || undefined}>
      <Icon className="lucide" aria-hidden="true" />
      {count}
    </span>
  );
}

/**
 * The bikes card, a board along the bottom after the stops': how many bikes are docked within a 5-minute walk, the
 * three nearest stations with something to rent, each with its bikes and its e-bikes in two columns, and one line
 * summing the vehicles parked away from any station. Its heading and rows are a board's lines, so it turns in and out
 * of its place line by line like a stop's board. With `onOpen`, a tap anywhere on it opens the Bikes tab.
 */
export default function BikesBoard({ nearby, stations, dockless, stale, onOpen }: Readonly<BikesBoardProps>) {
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
      <ol className="dashboard-rows dashboard-bikes-rows" data-stale={stale}>
        {stations.map(station => (
          <li
            key={station.key}
            aria-label={`${station.name}, ${[
              t('bikes.kind.bike', { count: station.bikes }),
              t('bikes.kind.ebike', { count: station.ebikes })
            ].join(', ')}`}
          >
            <span className="dashboard-bikes-station">{station.name}</span>
            <Count count={station.bikes} icon={Bike} />
            <Count count={station.ebikes} icon={Zap} />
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
      {onOpen && (
        <button type="button" className="dashboard-bikes-open" aria-label={t('bikes.open')} onClick={onOpen} />
      )}
    </section>
  );
}
