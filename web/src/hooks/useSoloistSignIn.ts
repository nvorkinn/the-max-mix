import { useEffect, useState } from 'react';
import { watchSoloistAuth } from '../spotify/soloistSignIn';

/**
 * Whether Soloist has signed in to Spotify, watched while `isWatching`: true from the first time it says so. Soloist
 * says it is signed out for a moment as it starts, before it restores the person's session, so only a sign-in counts.
 */
export function useSoloistSignIn(isWatching: boolean): boolean {
  const [isSignedIn, setIsSignedIn] = useState(false);
  useEffect(() => {
    if (!isWatching) return;
    return watchSoloistAuth(signedIn => {
      if (signedIn) setIsSignedIn(true);
    });
  }, [isWatching]);
  return isSignedIn;
}
