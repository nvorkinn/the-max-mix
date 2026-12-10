import { useEffect, useState } from 'react';
import { serverClient } from '../countdown/config';
import { soloistKeyStatus } from '../countdown/soloistKeys';
import type { SoloistKeyStatus } from '../countdown/soloistKeys';
import { SETUP_POLL_MS } from './useSetupStatus';

/**
 * Whether the kiosk has its Soloist key, asked of countdown-server at once and then every couple of seconds (as often as
 * the setup's own status) while `isWatching`, so a key saved on the owner's phone shows here soon after. Null until the
 * server has said, and while it can't be asked (the kiosk isn't registered); an answer missed keeps what it said last.
 */
export function useSoloistKeyStatus(isWatching: boolean): SoloistKeyStatus {
  const [status, setStatus] = useState<SoloistKeyStatus>(null);
  useEffect(() => {
    const client = serverClient();
    if (!isWatching || !client) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const answer = await soloistKeyStatus(client, signal);
      if (signal.aborted) return;
      if (answer !== null) setStatus(answer);
      timer = setTimeout(() => void ask(), SETUP_POLL_MS);
    };
    void ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [isWatching]);
  return status;
}
