import { useEffect, useRef, useState } from 'react';
import { Mic, Plus, Trash2, Video, X } from 'lucide-react';
import { clipTime } from '../clips/recorder';
import { clipMedia } from '../countdown/clips';
import type { InboxClip } from '../countdown/clips';
import type { ClipInboxState } from '../hooks/useClipInbox';
import { useLanguage } from '../i18n/language';
import type { Translate } from '../i18n/translate';
import { useT } from '../i18n/translate';
import ClipComposer from './messages/ClipComposer';
import ClipPlayback from './messages/ClipPlayback';
import Modal from './Modal';

/** How long a first tap on a delete button waits for the second. */
const CONFIRM_MS = 4000;
/** How long "Sent to …" stays after a send. */
const SENT_SHOWN_MS = 6000;

/** How long ago a clip was sent: just now, minutes, hours, then days. */
export function clipAge(sentAt: string, now: number, t: Translate): string {
  const minutes = Math.floor((now - Date.parse(sentAt)) / 60_000);
  if (Number.isNaN(minutes) || minutes < 1) return t('messages.age_now');
  if (minutes < 60) return t('messages.age_minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? t('messages.age_hours', { hours }) : t('messages.age_days', { days: Math.floor(hours / 24) });
}

/** A bin that deletes on a second tap within a few seconds, so a stray touch never deletes a message. */
function DeleteButton({ label, onDelete }: Readonly<{ label: string; onDelete: () => void }>) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return (
    <button
      type="button"
      className="clip-delete"
      data-armed={armed || undefined}
      aria-label={armed ? t('messages.delete_confirm') : label}
      onClick={() => {
        clearTimeout(timerRef.current);
        if (armed) {
          setArmed(false);
          onDelete();
          return;
        }
        setArmed(true);
        timerRef.current = setTimeout(() => setArmed(false), CONFIRM_MS);
      }}
    >
      <Trash2 className="lucide" aria-hidden="true" />
      {armed && <span>{t('messages.delete_confirm')}</span>}
    </button>
  );
}

const fromLabel = (clip: InboxClip, t: Translate) =>
  t(clip.kind === 'video' ? 'messages.video_from' : 'messages.voice_from', { name: clip.from.name });

/** One clip, full screen: its bytes fetched with the device secret, played at once; the first play marks it heard. */
function ClipViewer({
  clip,
  now,
  onHeard,
  onDelete,
  onSound,
  onClose
}: Readonly<{
  clip: InboxClip;
  now: number;
  onHeard: () => void;
  onDelete: () => void;
  onSound: () => void;
  onClose: () => void;
}>) {
  const t = useT();
  const [media, setMedia] = useState<'loading' | 'failed' | { url: string }>('loading');
  const heardRef = useRef(clip.heard);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    void clipMedia(clip.id, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      if (!blob) {
        setMedia('failed');
        return;
      }
      url = URL.createObjectURL(blob);
      setMedia({ url });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [clip.id]);

  const played = () => {
    onSound();
    if (heardRef.current) return;
    heardRef.current = true;
    onHeard();
  };
  const titleId = `clip-${clip.id}-title`;
  return (
    <Modal labelledBy={titleId} onClose={onClose} className="clip-viewer">
      <header className="clip-viewer-head">
        <div>
          <h2 id={titleId} className="clip-viewer-title">
            {fromLabel(clip, t)}
          </h2>
          <p className="clip-viewer-age">{clipAge(clip.sentAt, now, t)}</p>
        </div>
        <DeleteButton label={t('messages.delete')} onDelete={onDelete} />
        <button
          type="button"
          className="clip-round clip-close"
          aria-label={t('common.close')}
          data-modal-autofocus
          onClick={onClose}
        >
          <X className="lucide" aria-hidden="true" />
        </button>
      </header>
      {media === 'loading' && <p className="clip-note">{t('messages.loading_clip')}</p>}
      {media === 'failed' && (
        <p role="alert" className="clip-note">
          {t('messages.media_failed')}
        </p>
      )}
      {typeof media === 'object' && (
        <ClipPlayback src={media.url} kind={clip.kind} durationMs={clip.durationMs} autoPlay onPlay={played} />
      )}
    </Modal>
  );
}

/**
 * The Messages tab: the voice and video clips the friends' tablets sent here, newest first, each tapped to play and
 * with a bin to delete it; and New message, which records one and sends it (ClipComposer). `onBusy` says whether a
 * recording or a clip is open, when the kiosk shouldn't go back to the Dashboard by itself.
 */
export default function MessagesView({
  inbox,
  hasCamera,
  now,
  onSound,
  onBusy
}: Readonly<{
  inbox: ClipInboxState;
  hasCamera: boolean;
  now: number;
  onSound: () => void;
  onBusy: (busy: boolean) => void;
}>) {
  const t = useT();
  const language = useLanguage();
  const [composing, setComposing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string[] | null>(null);
  const busy = composing || openId !== null;
  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => () => onBusy(false), [onBusy]);
  useEffect(() => {
    if (!sentTo) return;
    const timer = setTimeout(() => setSentTo(null), SENT_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [sentTo]);

  if (composing) {
    return (
      <div className="messages-view">
        <ClipComposer
          hasCamera={hasCamera}
          onSound={onSound}
          onClose={() => setComposing(false)}
          onSent={names => {
            setComposing(false);
            setSentTo(names);
          }}
        />
      </div>
    );
  }

  const open = inbox.clips?.find(clip => clip.id === openId) ?? null;
  const names = sentTo && new Intl.ListFormat(language, { type: 'conjunction' }).format(sentTo);
  return (
    <div className="messages-view">
      <div className="messages-top">
        <button
          type="button"
          className="clip-action clip-action-main messages-new"
          onClick={() => {
            setSentTo(null);
            setComposing(true);
          }}
        >
          <Plus className="lucide" aria-hidden="true" />
          {t('messages.new')}
        </button>
        {names && (
          <p role="status" className="messages-sent">
            {t('messages.sent', { names })}
          </p>
        )}
      </div>
      {inbox.clips === null && <p className="clip-note">{t('messages.loading')}</p>}
      {inbox.clips?.length === 0 && <p className="clip-note">{t('messages.empty')}</p>}
      {inbox.clips && inbox.clips.length > 0 && (
        <ul className="messages-list" aria-label={t('tabs.messages')}>
          {inbox.clips.map(clip => {
            const Icon = clip.kind === 'video' ? Video : Mic;
            return (
              <li key={clip.id} className="message" data-unheard={!clip.heard || undefined}>
                <button
                  type="button"
                  className="message-open"
                  aria-label={[
                    fromLabel(clip, t),
                    clipTime(clip.durationMs),
                    clipAge(clip.sentAt, now, t),
                    ...(clip.heard ? [] : [t('messages.unheard')])
                  ].join(', ')}
                  onClick={() => setOpenId(clip.id)}
                >
                  <span className="message-icon" aria-hidden="true">
                    <Icon className="lucide" />
                  </span>
                  <span className="message-from">{clip.from.name}</span>
                  {!clip.heard && (
                    <span className="message-new" aria-hidden="true">
                      {t('messages.unheard')}
                    </span>
                  )}
                  <span className="message-length" aria-hidden="true">
                    {clipTime(clip.durationMs)}
                  </span>
                  <span className="message-age" aria-hidden="true">
                    {clipAge(clip.sentAt, now, t)}
                  </span>
                </button>
                <DeleteButton
                  label={t('messages.delete_from', { name: clip.from.name })}
                  onDelete={() => inbox.remove(clip.id)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <ClipViewer
          key={open.id}
          clip={open}
          now={now}
          onSound={onSound}
          onHeard={() => inbox.markHeard(open.id)}
          onDelete={() => {
            setOpenId(null);
            inbox.remove(open.id);
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}
