import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wizardHtml from '../../wizard/index.html?raw';
import { goTo } from './browser';

vi.mock('./Wizard', () => ({
  default: ({ deviceId, step }: { deviceId: string; step: string | null }) => (
    <p>
      the wizard for {deviceId}
      {step && ` at ${step}`}
    </p>
  )
}));
vi.mock('./browser', () => ({ goTo: vi.fn() }));
vi.mock('./wizard.css', () => ({}));

describe("the wizard's page", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.mocked(goTo).mockClear();
    document.body.innerHTML = '<div id="root"></div>';
  });

  afterEach(() => {
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('opens the wizard for the touchscreen its address names', async () => {
    history.replaceState(null, '', '/wizard/v2.54.0-beta/?device=0a1b2c3d4e5f');
    await import('./main');
    expect(await screen.findByText('the wizard for 0a1b2c3d4e5f')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('opens the key step alone when its address asks for it', async () => {
    history.replaceState(null, '', '/wizard/v2.54.0-beta/?device=0a1b2c3d4e5f&step=soloist_key');
    await import('./main');
    expect(await screen.findByText('the wizard for 0a1b2c3d4e5f at soloist_key')).toBeInTheDocument();
  });

  it('goes to the settings site when its address names no touchscreen', async () => {
    history.replaceState(null, '', '/wizard/v2.54.0-beta/');
    await import('./main');
    expect(goTo).toHaveBeenCalledExactlyOnceWith('/device');
    expect(document.querySelector('#root')).toBeEmptyDOMElement();
  });

  it('is a page for a phone, which names its files from wherever it is served', () => {
    const page = new DOMParser().parseFromString(wizardHtml, 'text/html');
    expect(page.querySelector('meta[name="viewport"]')?.getAttribute('content')).toBe(
      'width=device-width, initial-scale=1.0'
    );
    expect(page.querySelector('script')?.getAttribute('src')).toBe('../src/wizard/main.tsx');
    expect(page.title).toBe('Setting up');
  });
});
