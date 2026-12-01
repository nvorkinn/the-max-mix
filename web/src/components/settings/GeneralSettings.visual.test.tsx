import type { TouchscreenConfig } from 'countdown-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { DEVICE_CONFIGS } from '../../../../e2e/fake-countdown';
import { Tab } from '../../test/visual';
import { toThemeColour } from '../../utils/themeColour';
import SettingsPanel from '../SettingsPanel';

describe('GeneralSettings', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the settings of an owned kiosk', async () => {
    // The time formats show the clock as each writes it.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T13:44:00'));
    const config = DEVICE_CONFIGS.owned as TouchscreenConfig;
    const screen = await render(
      <Tab colour={toThemeColour(config.style.colour)}>
        <SettingsPanel initialSection="general" deviceConfig={config} onDeviceConfigSave={() => {}} />
      </Tab>
    );
    await expect.element(screen.getByRole('img', { name: 'Norway' })).toBeVisible();
    await expect(screen.container).toMatchScreenshot('settings-general-owned');
  });
});
