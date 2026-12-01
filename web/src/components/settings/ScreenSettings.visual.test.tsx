import type { TouchscreenConfig } from 'countdown-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { DEVICE_CONFIGS } from '../../../../e2e/fake-countdown';
import { answerFetches, Tab } from '../../test/visual';
import { toThemeColour } from '../../utils/themeColour';
import SettingsPanel from '../SettingsPanel';

describe('ScreenSettings', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the brightness beside the screen sleep and quiet hours of a kiosk with a backlight', async () => {
    // Midday, outside the quiet hours, so the screen stays awake.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T12:00:00'));
    // The Screen page is the kiosk's, whose Pi service says nothing here.
    localStorage.setItem('maxmix.kiosk', 'true');
    answerFetches(() => null);
    const quietHours = { on: true, start: 22 * 60, end: 7 * 60 };
    const config = {
      ...DEVICE_CONFIGS.owned,
      brightness_control: true,
      display: { sleep_minutes: 15, brightness: 80, quiet_hours: quietHours }
    } as TouchscreenConfig;
    const { display } = config;
    const screen = await render(
      <Tab colour={toThemeColour(config.style.colour)}>
        <SettingsPanel
          initialSection="screen"
          screenSleep={display.sleep_minutes}
          onScreenSleepChange={() => {}}
          brightness={display.brightness}
          onBrightnessChange={() => {}}
          quietHours={quietHours}
          onQuietHoursChange={() => {}}
          deviceConfig={config}
          onDeviceConfigSave={() => {}}
        />
      </Tab>
    );
    await expect.element(screen.getByRole('slider', { name: 'Brightness' })).toHaveValue('80');
    await expect.element(screen.getByRole('slider', { name: 'From' })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('settings-screen-backlit');
  });
});
