import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveSoloistKey } from './api';
import SoloistKey from './SoloistKey';

vi.mock('./api', () => ({ saveSoloistKey: vi.fn() }));

const DEVICE = '0a1b2c3d4e5f';

/** The browser lets the page read the clipboard, which holds `text` (or refuses, with none). */
function clipboard(text?: string) {
  const readText = vi.fn(() => (text === undefined ? Promise.reject(new Error('refused')) : Promise.resolve(text)));
  vi.stubGlobal('navigator', { clipboard: { readText } });
  return readText;
}

function open() {
  const onSaved = vi.fn();
  render(<SoloistKey deviceId={DEVICE} onSaved={onSaved} />);
  return onSaved;
}

const type = (key: string) => fireEvent.change(screen.getByLabelText('API key'), { target: { value: key } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('SoloistKey', () => {
  it('says what the key is for and where to make one, with one way to save it where the clipboard cannot be read', () => {
    vi.stubGlobal('navigator', {});
    open();
    expect(screen.getByRole('heading', { name: 'Paste your key' })).toBeInTheDocument();
    expect(screen.getByText(/The touchscreen plays your music with Spotify Soloist/)).toHaveTextContent(
      "The touchscreen plays your music with Spotify Soloist, which needs a key of your own. Make one in your Spotify for Developers dashboard (Spotify Premium is required), and paste it here. Don't use anyone else's."
    );
    const link = screen.getByRole('link', { name: 'Spotify for Developers dashboard' });
    expect(link).toHaveAttribute('href', 'https://developer.spotify.com/dashboard/soloist');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByLabelText('API key')).toHaveAttribute('type', 'password');
    expect(
      screen.getByText(
        'It is kept for this touchscreen only. If you stop using the touchscreen, revoke the key in the dashboard.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Paste' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save key' })).not.toHaveClass('is-quiet');
  });

  it('saves the key typed, without the space around it, and says so', async () => {
    vi.mocked(saveSoloistKey).mockResolvedValue('saved');
    const onSaved = open();
    type('  a-key ');
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(saveSoloistKey).toHaveBeenCalledExactlyOnceWith(DEVICE, 'a-key');
  });

  it('asks again for a key that is not one, and when the server did not answer', async () => {
    vi.mocked(saveSoloistKey).mockResolvedValue('invalid');
    const onSaved = open();
    type(' '.repeat(3));
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Paste the key from your dashboard.');
    expect(screen.getByLabelText('API key')).toBeInTheDocument();

    vi.mocked(saveSoloistKey).mockResolvedValue('failed');
    type('a-key');
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong there. Try again?');
    });
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("says the key wasn't saved when the touchscreen's code for it is spent", async () => {
    vi.mocked(saveSoloistKey).mockResolvedValue('spent');
    open();
    type('a-key');
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByRole('heading', { name: "The key wasn't saved" })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This link has expired or has already been used. Ask for a new one on the touchscreen.'
    );
    expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
  });

  it('pastes the key from the clipboard and saves it in one tap, with Save key the quieter way', async () => {
    const readText = clipboard(' a-pasted-key\n');
    vi.mocked(saveSoloistKey).mockResolvedValue('saved');
    const onSaved = open();
    expect(screen.getByRole('button', { name: 'Save key' })).toHaveClass('is-quiet');
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(readText).toHaveBeenCalledTimes(1);
    expect(saveSoloistKey).toHaveBeenCalledExactlyOnceWith(DEVICE, 'a-pasted-key');
    expect(screen.getByLabelText('API key')).toHaveValue('a-pasted-key');
  });

  it('says to paste into the box when the clipboard is refused or empty, and saves nothing', async () => {
    clipboard();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }));
    expect(await screen.findByText("Couldn't read the clipboard. Paste into the box instead.")).toHaveAttribute(
      'role',
      'status'
    );
    expect(screen.getByLabelText('API key')).toHaveFocus();
    expect(saveSoloistKey).not.toHaveBeenCalled();
  });

  it('takes the line back once a paste works', async () => {
    const readText = clipboard('  ');
    vi.mocked(saveSoloistKey).mockResolvedValue('invalid');
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }));
    expect(await screen.findByText("Couldn't read the clipboard. Paste into the box instead.")).toBeInTheDocument();
    readText.mockResolvedValue('a-key');
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }));
    await waitFor(() => {
      expect(saveSoloistKey).toHaveBeenCalledWith(DEVICE, 'a-key');
    });
    expect(screen.queryByText("Couldn't read the clipboard. Paste into the box instead.")).not.toBeInTheDocument();
  });
});
