import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { boxOf, expectTouchTargets, Tab } from '../test/visual';
import RestartCountdown from './RestartCountdown';

/** The countdown over a tab on the photo, as TabletView draws it over whatever shows. */
const OverTab = () => <Tab over={<RestartCountdown onRestart={() => {}} onNotNow={() => {}} />} />;

describe('RestartCountdown', () => {
  beforeEach(() => {
    // The clock stands still, so the counter shows 20 in every screenshot.
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the seconds left large, with one button to put it off', async () => {
    const screen = await render(<OverTab />);
    const dialog = screen.getByRole('dialog', { name: 'Restarting to update' });
    await expect.element(dialog.getByRole('timer')).toHaveTextContent('20');
    expectTouchTargets(dialog.element());
    await expect(screen.container).toMatchScreenshot('restart-countdown');
  });

  it('fits the 7 inch screen and the 10.1 inch one', async () => {
    for (const [width, height] of [
      [1024, 600],
      [1280, 800]
    ] as const) {
      // eslint-disable-next-line no-await-in-loop -- one screen after the other
      await page.viewport(width, height);
      // eslint-disable-next-line no-await-in-loop -- the same
      const screen = await render(<OverTab />);
      const dialog = screen.getByRole('dialog', { name: 'Restarting to update' });
      // eslint-disable-next-line no-await-in-loop -- the same
      await expect.element(dialog.getByRole('button', { name: 'Not now' })).toBeVisible();
      const box = boxOf(dialog);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(height);
      expect(box.right).toBeLessThanOrEqual(width);
      // eslint-disable-next-line no-await-in-loop -- the same
      await screen.unmount();
    }
  });
});
