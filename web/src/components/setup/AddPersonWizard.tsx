import { useCallback, useId, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { deviceCredentials } from '../../countdown/registration';
import { countdownServer } from '../../countdown/server';
import { soloistKeyPage } from '../../countdown/soloistKeys';
import { usePhoneSignIn } from '../../hooks/usePhoneSignIn';
import { useSoloistKeyStatus } from '../../hooks/useSoloistKeyStatus';
import { useT } from '../../i18n/translate';
import { peopleOnKiosk, takePhoneToPair } from '../../spotify/auth';
import type { PersonOnKiosk } from '../../spotify/auth';
import Modal from '../Modal';
import QrCode from '../QrCode';
import { ChapterLayout, Complete, Presence } from './chapters';
import type { Chapter } from './chapters';

/** A QR code on a chapter's page, under what to do with it, or a spinner until there is one. */
function CodePage({ lead, code, label }: Readonly<{ lead: string; code: string | null; label: string }>) {
  return (
    <div className="setup-wizard-center">
      <p className="setup-wizard-lead">{lead}</p>
      {code ? (
        <QrCode text={code} className="setup-wizard-code" label={label} />
      ) : (
        <LoaderCircle className="w-10 h-10 animate-spin text-accent" aria-hidden="true" />
      )}
    </div>
  );
}

/** Spotify: a code that signs someone new in on their phone, as Settings › Spotify's sign-in does. */
function SpotifyChapter({ onSignedIn }: Readonly<{ onSignedIn: () => void }>) {
  const t = useT();
  const { code, error } = usePhoneSignIn(onSignedIn);
  if (code === 'unavailable') {
    return (
      <div className="setup-wizard-center">
        <p className="setup-wizard-lead">{t('spotify.sign_in_unavailable')}</p>
      </div>
    );
  }
  return (
    <>
      {error && (
        <p role="alert" className="settings-error status-danger">
          {error}
        </p>
      )}
      <CodePage
        lead={t('setup.scan')}
        code={typeof code === 'object' ? code.pageUrl : null}
        label={t('spotify.sign_in_title')}
      />
    </>
  );
}

/** The settings site's page that sends the owner's phone to the phone wizard's key step, or null with no site. */
function keyPage(): string | null {
  const site = countdownServer();
  const deviceId = deviceCredentials()?.deviceId;
  return site && deviceId ? soloistKeyPage(site, deviceId) : null;
}

/**
 * Adding a person from Settings › Spotify, in the first-time setup's look and with its chapters, over the whole app:
 *
 * - Spotify: a QR code their phone signs in to Spotify with.
 * - Soloist, only while the kiosk has no Soloist key (asked of countdown-server as the wizard opens): a QR code of the
 *   settings site's page for the key, which the owner opens on their phone, and the wizard goes on once the server
 *   says the key is saved. A kiosk with its key, or a server that can't say, has no Soloist chapter.
 * - Presence: their phone paired over Bluetooth, as in the setup, then Done.
 *
 * The person is signed in from Spotify on, so Done (or closing it from then on) reloads the app with them; closed
 * before that, nothing has changed.
 */
export default function AddPersonWizard({ onClose, onAdded }: Readonly<{ onClose: () => void; onAdded: () => void }>) {
  const t = useT();
  const titleId = useId();
  const [person, setPerson] = useState<PersonOnKiosk | null>(null);
  const [isPaired, setIsPaired] = useState(false);
  // Asked until the Soloist chapter is over: before the sign-in, so the chapters are known by then, and on it.
  const [isPastKey, setIsPastKey] = useState(false);
  const key = useSoloistKeyStatus(!isPastKey);
  // Once the server has said the key is missing, the chapter stays, ticked when the key is saved.
  const [needsKey, setNeedsKey] = useState(false);
  if (!needsKey && key === 'missing') setNeedsKey(true);

  let current: Chapter = 'presence';
  if (!person) current = 'spotify';
  else if (needsKey && key !== 'saved') current = 'soloist';
  if (current === 'presence' && !isPastKey) setIsPastKey(true);

  const chapters: Chapter[] = needsKey ? ['spotify', 'soloist', 'presence'] : ['spotify', 'presence'];
  const done = { spotify: person !== null, soloist: needsKey && key === 'saved', presence: isPaired };

  const onSignedIn = useCallback(() => {
    // Signing in someone new makes them the one playing.
    const people = peopleOnKiosk();
    const added = people.find(someone => someone.active) ?? people.at(-1);
    if (!added) return;
    setPerson(added);
    if (added.phoneAddress !== '') setIsPaired(true);
  }, []);
  const markPaired = useCallback(() => setIsPaired(true), []);
  const finish = () => {
    // The sign-in left word to offer pairing their phone, which Presence has done or they chose not to.
    takePhoneToPair();
    onAdded();
  };

  let page;
  if (current === 'spotify') {
    page = <SpotifyChapter onSignedIn={onSignedIn} />;
  } else if (current === 'soloist') {
    page = <CodePage lead={t('add.soloist')} code={keyPage()} label={t('add.soloist_code')} />;
  } else if (person) {
    page = (
      <Presence
        person={person}
        isPaired={isPaired}
        title={t('add.complete', { name: person.name || t('spotify.account') })}
        onPaired={markPaired}
        onDone={finish}
      />
    );
  } else {
    page = <Complete person={undefined} onDone={finish} />;
  }

  return (
    <Modal
      labelledBy={titleId}
      onClose={person ? finish : onClose}
      className="app-modal-panel settings-panel setup-wizard text-left select-none"
    >
      {/* Focused as it opens, so a screen reader starts at its name and no button shows focus on the screen. */}
      <h2 id={titleId} className="sr-only" tabIndex={-1} data-modal-autofocus>
        {t('spotify.add_person')}
      </h2>
      <ChapterLayout
        label={t('spotify.add_person')}
        chapters={chapters}
        current={current}
        done={done}
        below={
          <button type="button" className="settings-nav-item setup-wizard-close" onClick={person ? finish : onClose}>
            <X className="w-6 h-6 shrink-0" aria-hidden="true" />
            <span className="truncate">{t(person ? 'common.close' : 'common.cancel')}</span>
          </button>
        }
      >
        {page}
      </ChapterLayout>
    </Modal>
  );
}
