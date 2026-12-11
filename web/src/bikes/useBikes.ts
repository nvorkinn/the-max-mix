import type { StoredBikes } from 'countdown-api';
import { useEffect, useState } from 'react';
import { BIKES_POLL_MS, readBikes } from './bikes';

/**
 * The bikes and scooters near the kiosk (readBikes), read at once and every BIKES_POLL_MS while `showing` (the
 * Dashboard or the Bikes tab is on screen and awake). Hidden, it keeps the last answer and reads nothing.
 */
export function useBikes(showing: boolean): StoredBikes | null {
  const [bikes, setBikes] = useState<StoredBikes | null>(null);
  useEffect(() => {
    if (!showing) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const answer = await readBikes(new Date(), controller.signal);
      if (controller.signal.aborted) return;
      setBikes(answer);
      timer = setTimeout(() => void read(), BIKES_POLL_MS);
    };
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [showing]);
  return bikes;
}
