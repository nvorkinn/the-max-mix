import { useState } from 'react';

/**
 * How many times `value` has changed since the component mounted: 0 at first, one more each time it differs from the
 * render before. A key made of it starts a one-off animation again on each change, and not on the first render.
 */
export function useChangeCount(value: unknown): number {
  const [seen, setSeen] = useState({ value, changes: 0 });
  if (!Object.is(seen.value, value)) {
    const next = { value, changes: seen.changes + 1 };
    setSeen(next);
    return next.changes;
  }
  return seen.changes;
}
