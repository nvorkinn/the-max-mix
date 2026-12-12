import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossfade } from './crossfade';

const askForLessMotion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));

describe('crossfade', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('runs the change as a view transition', () => {
    askForLessMotion(false);
    const start = vi.fn((callback: () => void) => {
      callback();
      return { finished: Promise.resolve() };
    });
    Object.assign(document, { startViewTransition: start });
    const update = vi.fn();
    crossfade(update);
    expect(start).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
  });

  it('marks the page as changing tab while the fade runs, so the tab bar morphs, and only the latest fade unmarks it', async () => {
    askForLessMotion(false);
    const ends: (() => void)[] = [];
    Object.assign(document, {
      startViewTransition: (callback: () => void) => {
        callback();
        return {
          finished: new Promise<void>(resolve => {
            ends.push(resolve);
          })
        };
      }
    });
    crossfade(() => {});
    expect(document.documentElement).toHaveAttribute('data-tab-change');
    // A quick second tap starts the next fade, which cuts the first short.
    crossfade(() => {});
    ends[0]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement).toHaveAttribute('data-tab-change');
    ends[1]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement).not.toHaveAttribute('data-tab-change');
  });

  it('changes at once, with no fade, when less motion is asked for (as in the e2e tests)', () => {
    askForLessMotion(true);
    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    const update = vi.fn();
    crossfade(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
  });

  it('changes at once where the browser has no view transitions', () => {
    askForLessMotion(false);
    const update = vi.fn();
    crossfade(update);
    expect(update).toHaveBeenCalledOnce();
  });
});
