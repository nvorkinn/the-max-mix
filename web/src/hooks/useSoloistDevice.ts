import { useEffect, useState } from 'react';
import { kioskSoloistDevice } from '../countdown/registration';

/**
 * The name the kiosk's Soloist goes by in Spotify's device list, as the Pi's service fixed it when it started: null
 * until it has said, and for good when it cannot (off the Pi, or a service from before it said).
 */
export function useSoloistDevice(): string | null {
  const [device, setDevice] = useState<string | null>(null);
  useEffect(() => {
    let isGone = false;
    void kioskSoloistDevice().then(name => {
      if (!isGone) setDevice(name);
    });
    return () => {
      isGone = true;
    };
  }, []);
  return device;
}
