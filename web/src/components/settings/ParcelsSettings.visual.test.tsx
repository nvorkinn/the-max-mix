import type { TouchscreenConfig } from 'countdown-api';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DEVICE_CONFIGS } from '../../../../e2e/fake-countdown';
import { Tab } from '../../test/visual';
import { toThemeColour } from '../../utils/themeColour';
import SettingsPanel from '../SettingsPanel';

describe('ParcelsSettings', () => {
  it('shows the parcels of an owned kiosk on the Notices page, above the bank holidays', async () => {
    const config = {
      ...DEVICE_CONFIGS.owned,
      parcels: { enabled: true, days_ahead: 1, kept_hours: 4 }
    } as TouchscreenConfig;
    const screen = await render(
      <Tab colour={toThemeColour(config.style.colour)}>
        <SettingsPanel initialSection="notices" deviceConfig={config} onDeviceConfigSave={() => {}} />
      </Tab>
    );
    await expect.element(screen.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
    await expect(screen.container).toMatchScreenshot('settings-notices');
  });
});
