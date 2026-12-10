import { describe, expect, it } from 'vitest';
import type { SetupStep } from 'countdown-api';
import { follow, shown, START } from './view';
import type { View } from './view';

const at = (step: SetupStep, view: View = START) => follow(view, { type: 'status', step });

describe('the step the phone shows', () => {
  it('waits until the server has said where the setup stands, then shows that step', () => {
    expect(shown(START)).toBe('waiting');
    expect(shown(at('presence'))).toBe('presence');
    const presence = at('presence');
    expect(shown(at('done', presence))).toBe('done');
  });

  it('keeps the same view while the server says the same', () => {
    const view = at('spotify');
    expect(at('spotify', view)).toBe(view);
  });

  it("says Spotify's sign-in worked, and waits for Continue, rather than moving on to Location by itself", () => {
    const signedIn = at('location', at('soloist_sign_in'));
    expect(shown(signedIn)).toBe('signed_in');
    // Whatever the server says meanwhile.
    expect(shown(at('location', signedIn))).toBe('signed_in');
    expect(at('location', signedIn)).toBe(signedIn);
    expect(shown(at('presence', signedIn))).toBe('signed_in');
    expect(shown(follow(signedIn, { type: 'continue' }))).toBe('location');
  });

  it('goes straight on from the sign-in to any step but Location, and straight to Location from any other', () => {
    const signIn = at('soloist_sign_in');
    const key = at('soloist_key');
    expect(shown(at('presence', signIn))).toBe('presence');
    expect(shown(at('location', key))).toBe('location');
    expect(shown(at('location'))).toBe('location');
  });

  it('keeps what the location step saved up until Continue, then waits for the server to have moved on', () => {
    const saved = follow(at('location'), { type: 'saved' });
    expect(shown(saved)).toBe('location');
    expect(shown(at('presence', saved))).toBe('location');
    // The last status read may still say Location.
    const stale = follow(saved, { type: 'continue' });
    expect(shown(stale)).toBe('waiting');
    expect(shown(at('location', stale))).toBe('waiting');
    expect(shown(at('presence', stale))).toBe('presence');
    const moved = at('presence', saved);
    expect(shown(follow(moved, { type: 'continue' }))).toBe('presence');
  });

  it('waits once the phone has done its part of a step, until the server names another', () => {
    const left = follow(at('soloist_key'), { type: 'left' });
    expect(shown(left)).toBe('waiting');
    expect(at('soloist_key', left)).toBe(left);
    const next = at('soloist_sign_in', left);
    expect(shown(next)).toBe('soloist_sign_in');
    // Back at the step later, it shows again.
    expect(shown(at('soloist_key', next))).toBe('soloist_key');
    expect(follow(START, { type: 'left' }).left).toBeNull();
  });
});
