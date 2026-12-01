import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { OwnedDashboard } from '../test/visualDashboard';

/** The panels, the boards and their rows: where each is on the screen, in document order. */
function layout(container: HTMLElement): (string | number)[][] {
  const parts = container.querySelectorAll(
    ':scope :is(.dashboard-rail > *, .dashboard-sky, .dashboard-departures > *, .dashboard-rows li)'
  );
  return [...parts].map(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return [element.getAttribute('class') ?? '', Math.round(x), Math.round(y), Math.round(width), Math.round(height)];
  });
}

/** An element's box on the screen. */
function box(container: HTMLElement, selector: string): DOMRect {
  const element = container.querySelector(selector);
  if (!element) throw new Error(`no ${selector}`);
  return element.getBoundingClientRect();
}

describe('Dashboard', () => {
  it('lays out the live feed of an owned kiosk', async () => {
    const screen = await render(<OwnedDashboard />);
    await expect.element(screen.getByRole('region', { name: /^TfL / }).first()).toBeVisible();
    await expect(screen.container).toMatchScreenshot('dashboard');
  });

  it('opens a notice over the Dashboard', async () => {
    const screen = await render(<OwnedDashboard />);
    await screen.getByRole('button', { name: /Northern line/ }).click();
    await expect.element(screen.getByRole('dialog', { name: /Northern line/ })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('dashboard-notice');
  });

  it('keeps every panel, board and row where it is with names too long for the boards and no notices', async () => {
    const usual = await render(<OwnedDashboard />);
    await expect.element(usual.getByText('Harrow & Wealdstone', { exact: true })).toBeVisible();
    const expected = layout(usual.container);
    expect(expected.length).toBeGreaterThan(8);
    await usual.unmount();

    const long = await render(<OwnedDashboard feed={{ long: true, none: true }} />);
    await expect.element(long.getByText(/Harrow & Wealdstone via/)).toBeVisible();
    expect(layout(long.container)).toEqual(expected);
  });

  it('shows the song playing under the clock, in the band of sky along the top and clear of the weather', async () => {
    const screen = await render(<OwnedDashboard />);
    const card = screen.getByRole('region', { name: 'Now playing' });
    await expect.element(card).toMatchTextContent('One More Time');
    const clock = box(screen.container, '.dashboard-clock');
    const shown = card.element().getBoundingClientRect();
    // Under the clock and lined up with its right edge, on the screen and in the top fifth of the 1280x800 panel.
    expect(shown.top).toBeGreaterThan(clock.bottom);
    expect(Math.abs(shown.right - clock.right)).toBeLessThan(1);
    expect(shown.right).toBeLessThanOrEqual(1280);
    expect(shown.bottom).toBeLessThanOrEqual(800 / 5);
    expect(shown.left).toBeGreaterThan(box(screen.container, '.dashboard-weather').right);
    // The buttons stay big enough to tap.
    const pause = screen.getByRole('button', { name: 'Pause' }).element().getBoundingClientRect();
    expect(pause.width).toBeGreaterThanOrEqual(36);
  });
});
