// What the visual tests (*.visual.test.tsx) render a component in, so the app's CSS lays it out as on the screen: the
// markup TabletView puts around each tab, with the photo behind, and the Spotify tab's room. They answer the page's requests with the e2e
// tests' own fakes (e2e/fake-*.ts) through answerFetches, and measure what the CSS laid out with the helpers at the end.
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { expect, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import fallbackBackdrop from '../assets/dashboard/backdrop.jpg';
import Backdrop from '../components/dashboard/Backdrop';
import PanelNav from '../components/PanelNav';
import type { PanelView } from '../hooks/usePanelView';
import type { DynamicPalette, ThemeColour } from '../utils/themeColour';

/**
 * The tablet as TabletView draws it, which holds the tabs and the dialogs over them: in the chosen colour (the app's
 * default), or with Dynamic's `palette` when the colours follow the album art.
 */
export function Tablet({
  colour = 'forest',
  palette,
  children
}: Readonly<{ colour?: ThemeColour | undefined; palette?: DynamicPalette | undefined; children: ReactNode }>) {
  return (
    <div
      className="tablet-container"
      data-colour={colour}
      data-dynamic={palette ? '' : undefined}
      style={palette as CSSProperties | undefined}
    >
      {children}
    </div>
  );
}

/**
 * A tab on the tablet: on the photo bundled with the app (TabBackdrop's, with no photo of the day from the server), like
 * the Spotify and Settings tabs, or, with `onPhoto` false, like the Dashboard, which draws its own. `over` is what
 * TabletView draws over every tab, outside the tab itself: the debug console, or the voice assistant.
 */
export function Tab({
  colour,
  palette,
  onPhoto = true,
  over,
  children
}: Readonly<{
  colour?: ThemeColour;
  palette?: DynamicPalette | undefined;
  onPhoto?: boolean;
  over?: ReactNode;
  children?: ReactNode;
}>) {
  return (
    <Tablet colour={colour} palette={palette}>
      <div className={onPhoto ? 'app-tab-panel on-photo' : 'app-tab-panel'}>
        {onPhoto && <Backdrop url={fallbackBackdrop} />}
        {children}
      </div>
      {over}
    </Tablet>
  );
}

/**
 * The Spotify tab's room, as TabletView lays it out: the player, and beside it `panel` showing as the `view` the
 * buttons under it have picked, in Dynamic's `palette` when given.
 */
export function SpotifyRoom({
  player,
  view = 'queue',
  panel,
  palette
}: Readonly<{ player: ReactNode; view?: PanelView; panel?: ReactNode; palette?: DynamicPalette | undefined }>) {
  return (
    <Tab palette={palette}>
      <div className="room-frame">
        <main className="listening-room">
          <section className="player-section">{player}</section>
          <div className="side-panel" data-showing={view}>
            <section className="side-panel-view" data-view={view}>
              {panel}
            </section>
          </div>
          <PanelNav view={view} onShow={() => {}} />
        </main>
      </div>
    </Tab>
  );
}

/**
 * A dialog that opens on a tap, as in the app, where tapping a button opens it: until the test taps "Open", only that
 * button shows. The control the dialog then focuses shows no focus ring, as after a tap in the app; one the dialog
 * focuses with no tap before it would show the ring a keyboard user sees.
 */
export function OpensOnTap({ children }: Readonly<{ children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {!open && (
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
      )}
      {open && children}
    </>
  );
}

/** A request as the e2e fakes read one (a Playwright request's method and URL), and their answer, as route.fulfill takes it. */
type Asked = Readonly<{ method: () => string; url: () => string }>;
type Answer = Readonly<{ status?: number; json?: unknown }> | null | undefined;

/**
 * Answers the page's fetches with `answer`, one of the e2e tests' fakes (e2e/fake-kiosk.ts), as their page.route does.
 * What it leaves unanswered gets an empty 204, as in those tests.
 */
export function answerFetches(answer: (request: Asked) => Answer) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const request = new Request(input, init);
    const { status = 200, json } = answer({ method: () => request.method, url: () => request.url }) ?? { status: 204 };
    return Promise.resolve(json === undefined ? new Response(null, { status }) : Response.json(json, { status }));
  });
}

/** Where `locator`'s element is on the screen, as CSS laid it out. */
export const boxOf = (locator: Locator): DOMRect => locator.element().getBoundingClientRect();

/** How many lines the element's text takes. */
export function lineCount(element: Element): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
}

/** Whether the element shows: it has a box, and is not hidden (Playwright's `:visible`). */
const isShown = (element: Element) => {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden';
};

/**
 * Every button, slider and link that shows in `scope` is at least `min` px each way: 44 for a finger, and 60, about
 * 9 mm on the kiosk, on the Settings tab's pages.
 */
export function expectTouchTargets(scope: Element, min = 44) {
  const targets = [...scope.querySelectorAll('button, input[type="range"], a')].filter(target => isShown(target));
  expect(targets.length).toBeGreaterThan(0);
  for (const target of targets) {
    const { width, height } = target.getBoundingClientRect();
    const label = target.getAttribute('aria-label') || target.textContent;
    expect(width, `${label}: width`).toBeGreaterThanOrEqual(min);
    expect(height, `${label}: height`).toBeGreaterThanOrEqual(min);
  }
}

/**
 * Neither the page nor any dialog on it, nor any of `also`, holds more than its width, so nothing scrolls sideways.
 */
export function expectNoSideScroll(...also: (Element | null)[]) {
  const scrollers = [document.documentElement, ...document.querySelectorAll('dialog, [role="dialog"]'), ...also];
  for (const scroller of scrollers) {
    expect(scroller?.scrollWidth, scroller?.className).toBeLessThanOrEqual(scroller?.clientWidth ?? 0);
  }
}
