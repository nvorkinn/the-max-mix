import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { phoneSetupAnswer } from '../../../../e2e/fake-kiosk';
import { answerFetches, OpensOnTap, Tab } from '../../test/visual';
import { WifiHotspotDialog } from './WifiPhoneDialogs';

/** The Hotspot dialog, opened from the Wi-Fi page, with the kiosk saying `hotspotState` from its first answer on. */
async function hotspot(hotspotState: string) {
  answerFetches(request => phoneSetupAnswer(request, hotspotState));
  const screen = await render(
    <Tab>
      <OpensOnTap>
        <WifiHotspotDialog onEnd={() => {}} onClose={() => {}} />
      </OpensOnTap>
    </Tab>
  );
  await screen.getByRole('button', { name: 'Open' }).click();
  return { screen, steps: screen.getByRole('dialog', { name: 'Hotspot' }).getByRole('listitem') };
}

describe('WifiHotspotDialog', () => {
  it('opens on step 1, the code that joins the hotspot', async () => {
    const { screen, steps } = await hotspot('running');
    await expect.element(steps.first()).toHaveAttribute('aria-current', 'step');
    await expect(screen.container).toMatchScreenshot('wifi-hotspot');
  });

  it('opens step 2 once a phone is on the hotspot', async () => {
    const { screen, steps } = await hotspot('connected');
    await expect.element(steps.last()).toHaveAttribute('aria-current', 'step');
    await expect(screen.container).toMatchScreenshot('wifi-hotspot-step-2');
  });

  it('names the network the kiosk is joining', async () => {
    const { screen } = await hotspot('joining');
    await expect.element(screen.getByTestId('hotspot-joining')).toHaveTextContent('Home network');
    await expect(screen.container).toMatchScreenshot('wifi-hotspot-joining');
  });
});
