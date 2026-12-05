import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import RestartCountdown, { COUNTDOWN_SECONDS } from './RestartCountdown';

const seconds = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 1000));

describe('RestartCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down from twenty and restarts once at nought', async () => {
    const onRestart = vi.fn();
    render(<RestartCountdown onRestart={onRestart} onNotNow={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Restarting to update' })).toBeInTheDocument();
    expect(COUNTDOWN_SECONDS).toBe(20);
    expect(screen.getByRole('timer')).toHaveTextContent('20');
    await seconds(2);
    expect(screen.getByRole('timer')).toHaveTextContent('18');
    await seconds(17);
    expect(screen.getByRole('timer')).toHaveTextContent('1');
    expect(onRestart).not.toHaveBeenCalled();
    await seconds(1);
    expect(screen.getByRole('timer')).toHaveTextContent('0');
    expect(onRestart).toHaveBeenCalledOnce();
    // It stays at nought while the kiosk restarts, and asks no second time.
    await seconds(30);
    expect(screen.getByRole('timer')).toHaveTextContent('0');
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('restarts with the newest handler it was given', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<RestartCountdown onRestart={first} onNotNow={vi.fn()} />);
    await seconds(10);
    rerender(<RestartCountdown onRestart={second} onNotNow={vi.fn()} />);
    await seconds(10);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it('Not now, and Escape, put it off', () => {
    const onNotNow = vi.fn();
    render(<RestartCountdown onRestart={vi.fn()} onNotNow={onNotNow} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onNotNow).toHaveBeenCalledOnce();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onNotNow).toHaveBeenCalledTimes(2);
  });

  it('stops counting when it closes, so nothing restarts', async () => {
    const onRestart = vi.fn();
    const { unmount } = render(<RestartCountdown onRestart={onRestart} onNotNow={vi.fn()} />);
    await seconds(5);
    unmount();
    await seconds(30);
    expect(onRestart).not.toHaveBeenCalled();
  });
});
