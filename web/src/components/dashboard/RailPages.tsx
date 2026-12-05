import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { statusRowCount } from '../../dashboard/lineStatus';
import type { DayForecast, LineIncidentsProps, NoticeItem, TubeStatusProps } from '../../dashboard/props';
import { carouselSlot } from './carousel';
import LineIncidents, { INCIDENT_ROWS } from './LineIncidents';
import Outlook from './Outlook';
import NoticeBoard, { NOTICE_ROW_HEIGHT, NoticeSheet, useArrivals } from './NoticeBoard';
import TubeStatus, { LINE_ROW_HEIGHT } from './TubeStatus';

/** The heading over the notices and over each status panel. */
const EYEBROW_HEIGHT = 34;
/** The space between the notices and the status panels, and between panels. */
const GAP = 24;

/**
 * A page of the rail: notices `from` up to `to`, and under them the status panels (the Tube's, the subway's, the
 * Norwegian stops' incidents) whose indexes `panels` lists.
 */
export interface RailPage {
  from: number;
  to: number;
  panels: number[];
}

/** How tall a status panel of `rows` rows is, with its heading. */
export const panelHeight = (rows: number) => EYEBROW_HEIGHT + rows * LINE_ROW_HEIGHT;

const noticesHeight = (count: number) => EYEBROW_HEIGHT + count * NOTICE_ROW_HEIGHT;

/**
 * The rail's pages, for `noticeCount` notices in fixed-height rows and status panels `panels` pixels tall, in `height`
 * pixels: one page with the notices over every panel when they fit; otherwise as many notices as fit a page, and each
 * panel in turn under the last page's notices (or the panel before it) if it fits there, else on a page of its own.
 * With nothing to show, the notice board's heading on its own.
 */
export function railPages(noticeCount: number, panels: readonly number[], height: number): RailPage[] {
  const all = panels.map((_, index) => index);
  if (contentHeight(noticeCount, panels) <= height || (noticeCount === 0 && panels.length <= 1)) {
    return [{ from: 0, to: noticeCount, panels: all }];
  }
  const perPage = Math.max(1, Math.floor((height - EYEBROW_HEIGHT) / NOTICE_ROW_HEIGHT));
  const pages: RailPage[] = [];
  let used = 0;
  for (let from = 0; from < noticeCount; from += perPage) {
    const to = Math.min(noticeCount, from + perPage);
    pages.push({ from, to, panels: [] });
    used = noticesHeight(to - from);
  }
  for (const [index, panel] of panels.entries()) {
    const last = pages.at(-1);
    if (last && used + GAP + panel <= height) {
      last.panels.push(index);
      used += GAP + panel;
    } else {
      pages.push({ from: noticeCount, to: noticeCount, panels: [index] });
      used = panel;
    }
  }
  return pages;
}

/** The space between the weather and the outlook, and each of the outlook's rows. */
const OUTLOOK_GAP = 26;
const OUTLOOK_ROW_HEIGHT = 42;
const NO_DAYS: readonly DayForecast[] = [];
/** The fewest days worth an outlook. */
const OUTLOOK_MIN_DAYS = 3;

/** How tall the notices and the status panels are on one page, all of them, the heading alone with neither. */
function contentHeight(noticeCount: number, panels: readonly number[]): number {
  const blocks = [...(noticeCount > 0 ? [noticesHeight(noticeCount)] : []), ...panels];
  return blocks.length === 0
    ? EYEBROW_HEIGHT
    : blocks.reduce((sum, block) => sum + block, 0) + GAP * (blocks.length - 1);
}

/**
 * How many of `days` days the outlook shows over `noticeCount` notices and status panels `panels` pixels tall in `height`
 * pixels: as many as fit (up to all of them) while every notice and panel still fit on one page; none if fewer than
 * three would.
 */
export function outlookDays(days: number, noticeCount: number, panels: readonly number[], height: number): number {
  const room = height - contentHeight(noticeCount, panels) - OUTLOOK_GAP;
  const rows = Math.min(days, Math.floor(room / OUTLOOK_ROW_HEIGHT));
  return rows >= OUTLOOK_MIN_DAYS ? rows : 0;
}

interface RailPagesProps {
  notices: readonly NoticeItem[];
  lineStatus: TubeStatusProps | null;
  /** New York's subway status, under the Tube's when there are both. */
  subwayStatus?: TubeStatusProps | null | undefined;
  /** The incidents at the kiosk's Norwegian stops, under the other panels. */
  incidents?: LineIncidentsProps | null | undefined;
  /** The days after today, shown over the notices while there is room for them; none when left out. */
  days?: readonly DayForecast[] | undefined;
  /** The Dashboard's clock, which turns the pages with the boards along the bottom. */
  time: number;
}

/**
 * The rail under the weather: the next days' outlook while there is room for it, then the notices with the status
 * panels (the Tube's, the subway's, the Norwegian stops' incidents) under them, built up from the bottom. When they don't all fit, the outlook makes way and they page through,
 * turning when the boards along the bottom do.
 */
export default function RailPages({
  notices,
  lineStatus,
  subwayStatus = null,
  incidents = null,
  days = NO_DAYS,
  time
}: Readonly<RailPagesProps>) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [open, setOpen] = useState<NoticeItem | null>(null);
  const arriving = useArrivals(notices);

  useLayoutEffect(() => {
    const element = bodyRef.current;
    if (!element) return;
    const measure = () => setHeight(element.clientHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const panels = [
    lineStatus && { node: <TubeStatus {...lineStatus} />, height: panelHeight(statusRowCount(lineStatus)) },
    subwayStatus && { node: <TubeStatus {...subwayStatus} />, height: panelHeight(statusRowCount(subwayStatus)) },
    incidents && {
      node: <LineIncidents {...incidents} />,
      height: panelHeight(incidents.incidents.length * INCIDENT_ROWS)
    }
  ].filter(panel => panel !== null);
  const heights = panels.map(panel => panel.height);
  const shownDays = height > 0 ? outlookDays(days.length, notices.length, heights, height) : 0;
  const pagesHeight = shownDays ? height - OUTLOOK_GAP - shownDays * OUTLOOK_ROW_HEIGHT : height;
  const pages = railPages(notices.length, heights, pagesHeight);

  return (
    <>
      <div className="dashboard-rail-body" ref={bodyRef}>
        {shownDays > 0 && <Outlook days={days.slice(0, shownDays)} />}
        <div className="dashboard-rail-pages">
          {pages.map((page, index) => {
            const slot = carouselSlot(index, pages.length, time, 1);
            return (
              <div
                key={`${String(page.from)}:${page.panels.join(',')}`}
                className="dashboard-rail-page"
                data-slot={slot}
                inert={slot !== 0}
                style={{ '--slot': slot } as CSSProperties}
              >
                {(page.to > page.from || page.panels.length === 0) && (
                  <NoticeBoard
                    notices={notices.slice(page.from, page.to)}
                    count={notices.length}
                    arriving={arriving}
                    onOpen={setOpen}
                  />
                )}
                {page.panels.map(panel => (
                  <Fragment key={panel}>{panels[panel]?.node}</Fragment>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {open && <NoticeSheet notice={open} onClose={() => setOpen(null)} />}
    </>
  );
}
