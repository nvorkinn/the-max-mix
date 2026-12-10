import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { SetupStatus } from 'countdown-api';
import OpenBluetooth from '../components/setup/OpenBluetooth';
import PickInSpotify from '../components/setup/PickInSpotify';
import type { StringId } from '../i18n/strings';
import { useT } from '../i18n/translate';
import { spotifySignIn } from './api';
import { closePage, goTo } from './browser';
import Location from './Location';
import { Line, Tick, Waiting } from './parts';
import SoloistKey from './SoloistKey';
import { useSetupPolling } from './useSetupPolling';
import { follow, shown, START } from './view';
import type { Shown } from './view';

/** How long Close waits for the browser to close the page before it takes it that it won't. */
export const CLOSE_WAIT_MS = 300;

/** Each page's heading; the rest say "Setting up". */
const HEADINGS: Partial<Record<Shown, StringId>> = {
  soloist_key: 'wizard.key_title',
  soloist_sign_in: 'setup.chapter_spotify',
  signed_in: 'setup.chapter_spotify',
  location: 'setup.chapter_location',
  presence: 'pair.bluetooth',
  done: 'wizard.done_title'
};

/** Each page's name in the browser's tab, where it has one of its own. */
const TITLES: Partial<Record<Shown, StringId>> = {
  soloist_key: 'wizard.key_title',
  location: 'setup.chapter_location',
  done: 'wizard.done_page'
};

/** The pages that say so when the server can't be reached: those that wait for the touchscreen (Location says it itself). */
const QUIET_ON: ReadonlySet<Shown> = new Set(['waiting', 'account', 'spotify', 'soloist_sign_in', 'presence']);

/**
 * The `spotify` step: asks the server for the sign-in to send the phone to, and goes there. With none yet (the
 * touchscreen has reported nothing to sign in with, or the phone is just back from Spotify and the touchscreen is
 * catching up) it waits, and asks again each time the status has been read (`asked`).
 */
function SpotifyStep({ deviceId, asked }: Readonly<{ deviceId: string; asked: number }>) {
  const isAskingRef = useRef(false);
  const isShownRef = useRef(true);
  useEffect(() => {
    isShownRef.current = true;
    return () => {
      isShownRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (isAskingRef.current) return;
    isAskingRef.current = true;
    void spotifySignIn(deviceId).then(url => {
      isAskingRef.current = false;
      // The setup may have moved on while the server answered.
      if (url !== null && isShownRef.current) goTo(url);
    });
  }, [deviceId, asked]);
  return <Waiting />;
}

/**
 * Spotify's sign-in of the touchscreen itself: the owner picks it in the Spotify app on this phone, which the drawing
 * shows. It is named as soon as the touchscreen has reported the name its Soloist goes by.
 */
function PickTouchscreen({ device }: Readonly<{ device: string | undefined }>) {
  const t = useT();
  return (
    <div className="step-part">
      <h2 className="lead">{t('wizard.sign_in_lead')}</h2>
      <p className="note">
        {device ? <Line id="wizard.pick_named" name="device" part={<b>{device}</b>} /> : t('wizard.pick')}
      </p>
      <PickInSpotify device={device ?? t('wizard.touchscreen')} />
      <a className="button" href="https://open.spotify.com/">
        {t('wizard.open_spotify')}
      </a>
    </div>
  );
}

/** The touchscreen has signed in: the owner, back from Spotify, sees that it did, and goes on. */
function SignedIn({ onContinue }: Readonly<{ onContinue: () => void }>) {
  const t = useT();
  return (
    <div className="step-part">
      <Tick />
      <h2 className="lead" role="status">
        {t('wizard.successful')}
      </h2>
      <p className="note">{t('wizard.signed_in')}</p>
      <button type="button" className="button" onClick={onContinue}>
        {t('common.continue')}
      </button>
    </div>
  );
}

function Presence() {
  const t = useT();
  return (
    <>
      <h2 className="lead">{t('wizard.presence_lead')}</h2>
      <p className="note">{t('wizard.presence_note')}</p>
      <OpenBluetooth />
    </>
  );
}

/**
 * The end: the screen is ready (or, with `saved`, its Soloist key is). It closes the page if the browser lets it, at
 * once and on Close: browsers close only a tab a script opened, so for one a camera's QR scan opened both may do
 * nothing, and the page stays as the end of the visit. Close is a tap of its own, which some browsers count; still here
 * after it, the button goes.
 */
function Done({ saved = false }: Readonly<{ saved?: boolean }>) {
  const t = useT();
  const [isClosing, setIsClosing] = useState(false);
  const [canClose, setCanClose] = useState(true);
  useEffect(() => {
    closePage();
  }, []);
  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => setCanClose(false), CLOSE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);
  return (
    <>
      <Tick />
      <h2 className="lead">{t(saved ? 'wizard.key_saved' : 'wizard.done_lead')}</h2>
      <p className="note">{t(saved ? 'wizard.key_saved_note' : 'wizard.done_note')}</p>
      {canClose && (
        <button
          type="button"
          className="button"
          onClick={() => {
            closePage();
            setIsClosing(true);
          }}
        >
          {t('common.close')}
        </button>
      )}
    </>
  );
}

/**
 * The key step alone, for a touchscreen set up since that has no Soloist key: the settings site's page for one
 * (soloistKeyPage) sends the owner's phone here. It follows no setup: once the key is saved, that is the end.
 */
function KeyAlone({ deviceId }: Readonly<{ deviceId: string }>) {
  const t = useT();
  const [isSaved, setIsSaved] = useState(false);
  const title = t(isSaved ? 'wizard.key_saved' : 'wizard.key_title');
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <main className="page">
      <h1 className="page-title">{t('wizard.key_title')}</h1>
      <div className="step">
        {isSaved ? <Done saved /> : <SoloistKey deviceId={deviceId} onSaved={() => setIsSaved(true)} />}
      </div>
    </main>
  );
}

/**
 * A touchscreen's setup on its owner's phone: the same step the touchscreen is showing, in the same words. It asks
 * the server which step the setup is at every couple of seconds (useSetupPolling) and shows that one (view.ts), so
 * the phone and the touchscreen stay in step, and says so when the server can't be reached.
 */
function Setup({ deviceId }: Readonly<{ deviceId: string }>) {
  const t = useT();
  const [view, dispatch] = useReducer(follow, START);
  // The touchscreen's name as Spotify lists it, and how many times the status has been read.
  const [device, setDevice] = useState<string>();
  const [asked, setAsked] = useState(0);
  const onStatus = useCallback((status: SetupStatus) => {
    dispatch({ type: 'status', step: status.step });
    setDevice(status.soloist_device || undefined);
    setAsked(count => count + 1);
  }, []);
  // `done` is the end: nothing follows it.
  const { isQuiet, refresh } = useSetupPolling(deviceId, view.step !== 'done', onStatus);
  const showing = shown(view);
  /** The phone has done its part of the step: it waits for the server to move on, which is asked now. */
  const leave = useCallback(() => {
    dispatch({ type: 'left' });
    refresh();
  }, [refresh]);

  const title = t(TITLES[showing] ?? 'wizard.title');
  useEffect(() => {
    document.title = title;
  }, [title]);

  let step;
  switch (showing) {
    case 'spotify': {
      step = <SpotifyStep deviceId={deviceId} asked={asked} />;
      break;
    }
    case 'soloist_key': {
      step = <SoloistKey deviceId={deviceId} onSaved={leave} />;
      break;
    }
    case 'soloist_sign_in': {
      step = <PickTouchscreen device={device} />;
      break;
    }
    case 'signed_in': {
      step = <SignedIn onContinue={() => dispatch({ type: 'continue' })} />;
      break;
    }
    case 'location': {
      step = (
        <Location
          deviceId={deviceId}
          isQuiet={isQuiet}
          onSaved={() => dispatch({ type: 'saved' })}
          onContinue={() => {
            dispatch({ type: 'continue' });
            refresh();
          }}
          onSkipped={leave}
          onMoved={refresh}
        />
      );
      break;
    }
    case 'presence': {
      step = <Presence />;
      break;
    }
    case 'done': {
      step = <Done />;
      break;
    }
    default: {
      step = <Waiting />;
    }
  }
  return (
    <main className="page">
      <h1 className="page-title">{t(HEADINGS[showing] ?? 'wizard.title')}</h1>
      <div className="step">
        {step}
        {isQuiet && QUIET_ON.has(showing) && (
          <p className="note" role="status">
            {t('wizard.offline')}
          </p>
        )}
      </div>
    </main>
  );
}

/**
 * The phone's half of a touchscreen's setup, or with `step` `soloist_key` (the address's `step`) its key step alone.
 */
export default function Wizard({ deviceId, step }: Readonly<{ deviceId: string; step?: string | null }>) {
  return step === 'soloist_key' ? <KeyAlone deviceId={deviceId} /> : <Setup deviceId={deviceId} />;
}
