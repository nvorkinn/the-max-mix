import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { Tab } from '../test/visual';
import DebugConsole from './DebugConsole';
import SettingsPanel from './SettingsPanel';

/** The Settings tab on its About page, which opens the debug console TabletView draws over every tab. */
function SettingsWithDebug() {
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  return (
    <Tab over={<DebugConsole isOpen={isDebugOpen} onClose={() => setIsDebugOpen(false)} status={[]} />}>
      <SettingsPanel initialSection="about" onOpenDebug={() => setIsDebugOpen(true)} />
    </Tab>
  );
}

describe('DebugConsole', () => {
  it('opens dark over Settings from the keyboard, and Escape closes it and gives focus back', async () => {
    const screen = await render(<SettingsWithDebug />);
    const opener = screen.getByRole('button', { name: 'Debug console' });
    opener.element().focus();
    await userEvent.keyboard('{Enter}');
    const debug = screen.getByRole('dialog', { name: 'Debug console' });
    await expect.element(debug).toBeVisible();
    await expect.element(debug).toHaveStyle({ backgroundColor: 'rgb(11, 13, 11)', colorScheme: 'dark' });
    await expect.element(debug.getByRole('button', { name: 'Close debug console' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    await expect.element(debug).not.toBeInTheDocument();
    await expect.element(screen.getByRole('region', { name: 'About' })).toBeVisible();
    await expect.element(opener).toHaveFocus();
  });
});
