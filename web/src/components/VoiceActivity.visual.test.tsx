import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import type { VoiceActivity as Activity } from '../../../shared/src/voice';
import { boxOf, Tab } from '../test/visual';
import VoiceActivity from './VoiceActivity';

/** The voice assistant doing `activity` over a tab on the photo, as TabletView draws it over every tab. */
const Over = ({ activity }: Readonly<{ activity: Activity }>) => <Tab over={<VoiceActivity activity={activity} />} />;

/** The glow along the bottom edge, which is drawn only (aria-hidden): none while it speaks or waits. */
function glowIn(container: Element) {
  const glow = container.querySelector<HTMLElement>('.voice-glow');
  if (!glow) throw new Error('No glow');
  return glow;
}

/** The colour that `glow`'s line along the edge is drawn in, and the colour the tablet calls `name` (as --danger). */
const lineColour = (glow: Element) => getComputedStyle(glow, '::after').backgroundColor;
function tabletColour(glow: Element, name: string) {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  glow.after(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

describe('VoiceActivity', () => {
  it('glows along the whole bottom edge while it listens, and lower while it thinks', async () => {
    const screen = await render(<Over activity={{ state: 'listening', heard: null, reply: null }} />);
    const listening = glowIn(screen.container);
    const { left, width, bottom } = listening.getBoundingClientRect();
    expect([left, width, bottom]).toEqual([0, window.innerWidth, window.innerHeight]);
    // Its height as laid out, without the scaling it breathes with.
    const listeningHeight = listening.offsetHeight;
    await expect(screen.container).toMatchScreenshot('voice-listening');

    await screen.rerender(<Over activity={{ state: 'thinking', heard: 'Turn on the kitchen lights', reply: null }} />);
    const thinking = glowIn(screen.container);
    expect(thinking.getBoundingClientRect()).toMatchObject({
      left: 0,
      width: window.innerWidth,
      bottom: window.innerHeight
    });
    await expect.poll(() => thinking.offsetHeight).toBeLessThan(listeningHeight);
  });

  it('shows what it heard and its answer over the whole screen while it says it', async () => {
    const screen = await render(
      <Over
        activity={{ state: 'speaking', heard: 'Turn on the kitchen lights', reply: 'Turned on the kitchen lights.' }}
      />
    );
    const answer = screen.getByRole('status');
    await expect.element(answer.getByText('Turn on the kitchen lights', { exact: true })).toBeVisible();
    await expect.element(answer.getByText('Turned on the kitchen lights.', { exact: true })).toBeVisible();
    const { left, top, width, height } = boxOf(answer);
    expect([left, top, width, height]).toEqual([0, 0, window.innerWidth, window.innerHeight]);
    expect(screen.container.querySelector('.voice-glow')).toBeNull();
    await expect(screen.container).toMatchScreenshot('voice-speaking');
  });

  it('turns red when it fails', async () => {
    const screen = await render(<Over activity={{ state: 'error', heard: null, reply: null }} />);
    const glow = glowIn(screen.container);
    expect(lineColour(glow)).toBe(tabletColour(glow, '--danger'));
    expect(lineColour(glow)).not.toBe(tabletColour(glow, '--accent'));
  });
});
