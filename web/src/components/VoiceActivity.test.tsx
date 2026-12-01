import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VoiceActivity from './VoiceActivity';

describe('VoiceActivity', () => {
  it('shows nothing while the assistant waits for the wake word', () => {
    const { container } = render(<VoiceActivity activity={{ state: 'idle', heard: null, reply: null }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('glows while it listens, thinks or fails, without words', () => {
    for (const state of ['listening', 'thinking', 'error'] as const) {
      const { container, unmount } = render(<VoiceActivity activity={{ state, heard: 'Lights on', reply: null }} />);
      expect(container.querySelector(`.voice-glow-${state}`)).toBeInTheDocument();
      expect(container).not.toHaveTextContent('Lights on');
      unmount();
    }
  });

  it('shows what it heard and its answer while it says it', () => {
    render(<VoiceActivity activity={{ state: 'speaking', heard: 'Lights on', reply: 'Done.' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Lights on');
    expect(screen.getByRole('status')).toHaveTextContent('Done.');
  });
});
