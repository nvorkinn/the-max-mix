import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defined } from '../../test/defined';
import ClipPlayback from './ClipPlayback';

describe('ClipPlayback', () => {
  it('follows the clip as it plays, and plays it from the start again once it has ended', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('no gesture'));
    const { container } = render(<ClipPlayback src="blob:voice" kind="audio" durationMs={8000} autoPlay />);
    expect(play).toHaveBeenCalledOnce();
    const audio = defined(container.querySelector('audio'));
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 3.2 });
    fireEvent.timeUpdate(audio);
    expect(screen.getByText('0:03 / 0:08')).toBeInTheDocument();
    fireEvent.ended(audio);
    expect(screen.getByText('0:08 / 0:08')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(audio.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
  });
});
