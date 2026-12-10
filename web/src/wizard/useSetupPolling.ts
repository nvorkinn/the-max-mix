import { useCallback, useEffect, useRef, useState } from 'react';
import type { SetupStatus } from 'countdown-api';
import { readStatus } from './api';

/** How often the phone asks where the setup stands, so it shows the step the touchscreen is on. */
export const POLL_MS = 2000;
/** How many answers in a row may fail before the page says it is waiting for the touchscreen. */
export const QUIET_FAILURES = 3;

export interface SetupPolling {
  /** The server hasn't answered several times running. */
  isQuiet: boolean;
  /** Asks now rather than at the next turn: the phone has just changed where the setup stands. */
  refresh: () => void;
}

/**
 * Asks the server where the setup of `deviceId` stands, at once and then every couple of seconds while `isRunning`,
 * and hands each answer to `onStatus`.
 */
export function useSetupPolling(
  deviceId: string,
  isRunning: boolean,
  onStatus: (status: SetupStatus) => void
): SetupPolling {
  const [isQuiet, setIsQuiet] = useState(false);
  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);
  // Asks now, when a wait for the next turn is what is on; set by the running effect.
  const askNowRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!isRunning) return;
    let isStopped = false;
    // Read through a call, so each step sees whether it has been stopped while it waited.
    const stopped = () => isStopped;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let isAsking = false;
    let isAskedAgain = false;
    const ask = async (): Promise<void> => {
      isAsking = true;
      const status = await readStatus(deviceId);
      isAsking = false;
      if (stopped()) return;
      if (status === null) {
        failures += 1;
        if (failures >= QUIET_FAILURES) setIsQuiet(true);
      } else {
        failures = 0;
        setIsQuiet(false);
        onStatusRef.current(status);
      }
      // The answer may be from before what `refresh` was called for.
      const delay = isAskedAgain ? 0 : POLL_MS;
      isAskedAgain = false;
      timer = setTimeout(() => void ask(), delay);
    };
    askNowRef.current = () => {
      if (isAsking) {
        isAskedAgain = true;
        return;
      }
      clearTimeout(timer);
      void ask();
    };
    void ask();
    return () => {
      isStopped = true;
      clearTimeout(timer);
      askNowRef.current = () => {};
    };
  }, [deviceId, isRunning]);

  const refresh = useCallback(() => {
    askNowRef.current();
  }, []);
  return { isQuiet, refresh };
}
