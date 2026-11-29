import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SpeakerSelection } from '../speakers/useSpeakerSelection';
import PodcastSpeakersSheet from './PodcastSpeakersSheet';

vi.mock('./SpeakersView', () => ({ default: () => <p>The speakers</p> }));

function selection(overrides: Partial<SpeakerSelection> = {}): SpeakerSelection {
  return {
    dirty: false,
    saving: false,
    save: vi.fn().mockResolvedValue(true),
    cancel: vi.fn(),
    ...overrides
  } as unknown as SpeakerSelection;
}

function sheet(given: SpeakerSelection) {
  const onClose = vi.fn();
  render(<PodcastSpeakersSheet selection={given} onKiosk browserDeviceId={null} onClose={onClose} />);
  return onClose;
}

describe('PodcastSpeakersSheet', () => {
  it('shows the speaker choice, and closes with nothing changed', () => {
    const given = selection();
    const onClose = sheet(given);
    expect(screen.getByRole('dialog', { name: 'Speakers' })).toBeInTheDocument();
    expect(screen.getByText('The speakers')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(given.cancel).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('saves a changed choice and closes once the speakers take it', async () => {
    const given = selection({ dirty: true });
    const onClose = sheet(given);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(given.save).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open when the save fails, and Cancel drops the change', async () => {
    const given = selection({ dirty: true, save: vi.fn().mockResolvedValue(false) });
    const onClose = sheet(given);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(given.cancel).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('says it is saving, with both buttons off', () => {
    sheet(selection({ dirty: true, saving: true }));
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
