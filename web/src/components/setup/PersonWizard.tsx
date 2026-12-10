import { useCallback, useId, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { deviceCredentials } from '../../countdown/registration';
import { countdownServer } from '../../countdown/server';
import { soloistKeyPage } from '../../countdown/soloistKeys';
import { usePhoneSignIn } from '../../hooks/usePhoneSignIn';
import { useSoloistKeyStatus } from '../../hooks/useSoloistKeyStatus';
import { useT } from '../../i18n/translate';
import { peopleOnKiosk } from '../../spotify/auth';
import type { PersonOnKiosk } from '../../spotify/auth';
import Modal from '../Modal';
import QrCode from '../QrCode';
import { ChapterLayout, Complete, Presence } from './chapters';
import type { Chapter } from './chapters';

/**
 * What the wizard is for: adding someone new (`add`), signing someone in to Spotify again (`sign-in`), or pairing a
 * phone for someone who is signed in (`pair`).
 */
export type PersonTask =
  | { readonly kind: 'add' }
  | { readonly kind: 'sign-in'; readonly person: PersonOnKiosk }
  | { readonly kind: 'pair'; readonly person: PersonOnKiosk };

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

/** Spotify: a code that signs someone in on their phone, someone new or, with `as`, that person again. */
function SpotifyChapter({ as, onSignedIn }: Readonly<{ as: string | undefined; onSignedIn: () => void }>) {
  const t = useT();
  const { code, error } = usePhoneSignIn(onSignedIn, as);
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
 * Every Spotify sign-in and phone pairing after the first-time setup, in the setup's look and with its chapters, over
 * the whole app:
 *
 * - Spotify (`add` and `sign-in`): a QR code their phone signs in to Spotify with.
 * - Soloist (`add` and `sign-in`, while the kiosk has no Soloist key, asked of countdown-server as the wizard opens): a
 *   QR code of the settings site's page for the key, which the owner opens on their phone, and the wizard goes on once
 *   the server says the key is saved. A kiosk with its key, or a server that can't say, has no Soloist chapter. The
 *   player's "Soloist key needed" opens `sign-in` for whoever is playing: Spotify lets someone it already knows straight
 *   through, so the wizard is soon at the key.
 * - Presence: their phone paired over Bluetooth, as in the setup, then Done. Someone whose phone is already paired
 *   goes straight to Done.
 *
 * Signing in changes who is on the kiosk, so from then on Done, or closing it, calls `onDone`, which reloads the app;
 * closed before that, nothing has changed and it calls `onClose`. Pairing a phone changes only which phone is theirs,
 * so `pair` calls `onDone` either way, and its Done doesn't say the app restarts.
 */
export default function PersonWizard({
  task,
  onClose,
  onDone
}: Readonly<{ task: PersonTask; onClose: () => void; onDone: () => void }>) {
  const t = useT();
  const titleId = useId();
  const [person, setPerson] = useState<PersonOnKiosk | null>(task.kind === 'add' ? null : task.person);
  const [isSignedIn, setIsSignedIn] = useState(task.kind === 'pair');
  const [isPaired, setIsPaired] = useState(false);
  // Asked until the Soloist chapter is over: before the sign-in, so the chapters are known by then, and on it.
  const [isPastKey, setIsPastKey] = useState(task.kind === 'pair');
  const key = useSoloistKeyStatus(!isPastKey);
  // Once the server has said the key is missing, the chapter stays, ticked when the key is saved.
  const [needsKey, setNeedsKey] = useState(false);
  if (!needsKey && key === 'missing') setNeedsKey(true);

  let current: Chapter = 'presence';
  if (!isSignedIn) current = 'spotify';
  else if (needsKey && key !== 'saved') current = 'soloist';
  if (current === 'presence' && !isPastKey) setIsPastKey(true);

  const chapters: Chapter[] = [];
  if (task.kind !== 'pair') chapters.push('spotify');
  if (needsKey) chapters.push('soloist');
  chapters.push('presence');
  const done = { spotify: isSignedIn, soloist: needsKey && key === 'saved', presence: isPaired };

  const as = task.kind === 'sign-in' ? task.person.spotifyId : undefined;
  const onSignedIn = useCallback(() => {
    // Someone signed in again is found by their Spotify ID; someone new is the one playing, as signing in made them.
    const people = peopleOnKiosk();
    const signedIn = as
      ? people.find(someone => someone.spotifyId === as)
      : (people.find(someone => someone.active) ?? people.at(-1));
    if (!signedIn) return;
    setPerson(signedIn);
    setIsSignedIn(true);
    if (signedIn.phoneAddress !== '') setIsPaired(true);
  }, [as]);
  const markPaired = useCallback(() => setIsPaired(true), []);
  const isPairOnly = task.kind === 'pair';
  // Once something has changed on the kiosk, closing it says so: Close rather than Cancel.
  const hasChanged = isPairOnly ? isPaired : isSignedIn;
  const close = isSignedIn ? onDone : onClose;

  let label = t('spotify.add_person');
  let completeTitle: string | undefined;
  const name = person?.name || t('spotify.account');
  if (task.kind === 'add') {
    completeTitle = t('add.complete', { name });
  } else if (task.kind === 'sign-in') {
    label = t('spotify.sign_in_title');
    completeTitle = t('add.signed_in', { name });
  } else {
    label = t('pair.title_of', { name });
    completeTitle = t('add.paired', { name });
  }

  let page;
  if (current === 'spotify') {
    page = <SpotifyChapter as={as} onSignedIn={onSignedIn} />;
  } else if (current === 'soloist') {
    page = <CodePage lead={t('add.soloist')} code={keyPage()} label={t('add.soloist_code')} />;
  } else if (person) {
    page = (
      <Presence
        person={person}
        isPaired={isPaired}
        title={completeTitle}
        restarts={!isPairOnly}
        onPaired={markPaired}
        onDone={onDone}
      />
    );
  } else {
    page = <Complete person={undefined} onDone={onDone} />;
  }

  return (
    <Modal
      labelledBy={titleId}
      onClose={close}
      className="app-modal-panel settings-panel setup-wizard text-left select-none"
    >
      {/* Focused as it opens, so a screen reader starts at its name and no button shows focus on the screen. */}
      <h2 id={titleId} className="sr-only" tabIndex={-1} data-modal-autofocus>
        {label}
      </h2>
      <ChapterLayout
        label={label}
        chapters={chapters}
        current={current}
        done={done}
        below={
          <button type="button" className="settings-nav-item setup-wizard-close" onClick={close}>
            <X className="w-6 h-6 shrink-0" aria-hidden="true" />
            <span className="truncate">{t(hasChanged ? 'common.close' : 'common.cancel')}</span>
          </button>
        }
      >
        {page}
      </ChapterLayout>
    </Modal>
  );
}
