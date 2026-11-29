import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clipMedia } from '../countdown/clips';
import type { InboxClip } from '../countdown/clips';
import type { ClipInboxState } from '../hooks/useClipInbox';
import { translate } from '../i18n/translate';
import { defined } from '../test/defined';
import MessagesView, { clipAge } from './MessagesView';

vi.mock('../countdown/clips', () => ({ clipMedia: vi.fn() }));
// The composer has its own tests; here it is only opened, sent from and closed.
vi.mock('./messages/ClipComposer', () => ({
  default: ({ onSent, onClose }: { onSent: (names: string[]) => void; onClose: () => void }) => (
    <div>
      <button type="button" onClick={() => onSent(['Kitchen', 'hallway'])}>
        Fake send
      </button>
      <button type="button" onClick={onClose}>
        Fake cancel
      </button>
    </div>
  )
}));

const NOW = Date.parse('2026-11-29T18:00:00Z');
const VIDEO: InboxClip = {
  id: 'v1',
  from: { deviceId: 'kitchen', name: 'Kitchen' },
  kind: 'video',
  durationMs: 42_850,
  sentAt: '2026-11-29T17:45:12Z',
  expiresAt: '2026-12-06T17:45:12Z',
  heard: false
};
const VOICE: InboxClip = {
  ...VIDEO,
  id: 'a1',
  from: { deviceId: 'hall', name: 'hallway' },
  kind: 'audio',
  heard: true
};

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

function inbox(clips: readonly InboxClip[] | null): ClipInboxState {
  return {
    available: true,
    clips,
    unread: 0,
    refresh: vi.fn(),
    markHeard: vi.fn(),
    remove: vi.fn()
  };
}

function show(state: ClipInboxState, hasCamera = false) {
  const props = { onSound: vi.fn(), onBusy: vi.fn() };
  const view = render(<MessagesView inbox={state} hasCamera={hasCamera} now={NOW} {...props} />);
  return { ...props, ...view };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(clipMedia).mockResolvedValue(new Blob(['clip'], { type: 'video/webm' }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: false });
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: true });
    this.dispatchEvent(new Event('pause'));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('clipAge', () => {
  const t = (id: Parameters<typeof translate>[0], args?: Record<string, string | number>) => translate(id, 'en', args);
  it('says how long ago, in minutes, hours, then days', () => {
    expect(clipAge('2026-11-29T17:59:30Z', NOW, t)).toBe('Just now');
    expect(clipAge('not a time', NOW, t)).toBe('Just now');
    expect(clipAge('2026-11-29T17:45:00Z', NOW, t)).toBe('15 min ago');
    expect(clipAge('2026-11-29T15:00:00Z', NOW, t)).toBe('3 hours ago');
    expect(clipAge('2026-11-28T15:00:00Z', NOW, t)).toBe('Yesterday');
    expect(clipAge('2026-11-26T08:00:00Z', NOW, t)).toBe('3 days ago');
  });
});

describe('MessagesView', () => {
  it('lists the clips, new ones marked, or says there are none yet', () => {
    const { rerender, onSound, onBusy } = show(inbox([VIDEO, VOICE]));
    expect(
      screen.getByRole('button', { name: 'Video message from Kitchen, 0:42, 14 min ago, New' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voice message from hallway, 0:42, 14 min ago' })).toBeInTheDocument();
    rerender(<MessagesView inbox={inbox([])} hasCamera={false} now={NOW} onSound={onSound} onBusy={onBusy} />);
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument();
    rerender(<MessagesView inbox={inbox(null)} hasCamera={false} now={NOW} onSound={onSound} onBusy={onBusy} />);
    expect(screen.getByText('Loading messages…')).toBeInTheDocument();
  });

  it('plays a clip full screen, which marks it heard once, and keeps the kiosk on the tab meanwhile', async () => {
    const state = inbox([VIDEO]);
    const { onSound, onBusy } = show(state);
    fireEvent.click(screen.getByRole('button', { name: /Video message from Kitchen/ }));
    expect(onBusy).toHaveBeenLastCalledWith(true);
    const viewer = screen.getByRole('dialog', { name: 'Video message from Kitchen' });
    expect(viewer).toHaveTextContent('Loading…');
    await settle();
    expect(clipMedia).toHaveBeenCalledWith('v1', expect.any(AbortSignal));
    expect(onSound).toHaveBeenCalled();
    expect(state.markHeard).toHaveBeenCalledExactlyOnceWith('v1');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clip');
    expect(onBusy).toHaveBeenLastCalledWith(false);
  });

  it('says when a clip cannot be loaded, and deletes it from the full screen view', async () => {
    vi.mocked(clipMedia).mockResolvedValue(null);
    const state = inbox([VOICE]);
    show(state);
    fireEvent.click(screen.getByRole('button', { name: /Voice message from hallway/ }));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('couldn’t be loaded');
    const dialog = screen.getByRole('dialog');
    fireEvent.click(defined(dialog.querySelector<HTMLElement>('.clip-delete')));
    fireEvent.click(defined(screen.getAllByRole('button', { name: 'Tap again to delete' })[0]));
    expect(state.remove).toHaveBeenCalledWith('a1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('deletes a clip only on a second tap of its bin within a few seconds', () => {
    const state = inbox([VOICE]);
    show(state);
    const bin = screen.getByRole('button', { name: 'Delete the message from hallway' });
    fireEvent.click(bin);
    expect(bin).toHaveAccessibleName('Tap again to delete');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(bin).toHaveAccessibleName('Delete the message from hallway');
    fireEvent.click(bin);
    fireEvent.click(bin);
    expect(state.remove).toHaveBeenCalledWith('a1');
  });

  it('opens a new message, and says who it went to for a while after', () => {
    const { onBusy } = show(inbox([]));
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    expect(onBusy).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Fake cancel' }));
    expect(onBusy).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fake send' }));
    expect(screen.getByRole('status')).toHaveTextContent('Sent to Kitchen and hallway');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
