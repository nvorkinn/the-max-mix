// Which step the phone shows, from the step the server says the setup is at. It is the server's step, with two
// stops on the way that wait for a tap: once the touchscreen has signed in to Spotify, the phone, back from the
// Spotify app, says so first; and once the location is saved, it says what was set. And where the phone has done its
// part of a step, it waits until the server has moved on from it.
import type { SetupStep } from 'countdown-api';

export interface View {
  /** The server's step: undefined until it has said. */
  step: SetupStep | undefined;
  /** What the phone stays on until Continue: that Spotify's sign-in worked, or what the location step saved. */
  hold: 'signed_in' | 'saved' | null;
  /** A step the phone has done its part of, and now waits for the server to move on from. */
  left: SetupStep | null;
}

export const START: View = { step: undefined, hold: null, left: null };

/** What the phone shows: a step, that Spotify's sign-in worked, or the wait between steps. */
export type Shown = SetupStep | 'signed_in' | 'waiting';

export function shown(view: View): Shown {
  if (view.hold === 'signed_in') return 'signed_in';
  // The location step keeps its last page up, whatever the setup has moved on to.
  if (view.hold === 'saved') return 'location';
  if (view.step === undefined) return 'waiting';
  return view.step === view.left ? 'waiting' : view.step;
}

export type Event =
  /** The server said where the setup stands. */
  | { type: 'status'; step: SetupStep }
  /** The location step saved, and shows what it set. */
  | { type: 'saved' }
  /** Continue, on either stop. */
  | { type: 'continue' }
  /** The phone did its part of the step it shows. */
  | { type: 'left' };

export function follow(view: View, event: Event): View {
  switch (event.type) {
    case 'status': {
      const { step } = event;
      if (view.hold !== null) return view.step === step ? view : { ...view, step };
      // Signed in while the phone was showing how: it says so, rather than moving on by itself.
      if (step === 'location' && view.step === 'soloist_sign_in') return { step, hold: 'signed_in', left: null };
      const left = view.left === step ? view.left : null;
      return view.step === step && view.left === left ? view : { step, hold: null, left };
    }
    case 'saved': {
      return { ...view, hold: 'saved' };
    }
    case 'continue': {
      // The saved location's step is over, though the last status read may not say so yet.
      return { ...view, hold: null, left: view.hold === 'saved' ? 'location' : view.left };
    }
    case 'left': {
      return { ...view, left: view.step ?? null };
    }
  }
}
