import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Mic, Pause, Play } from 'lucide-react';
import { clipTime } from '../../clips/recorder';
import type { ClipKind } from '../../countdown/clips';
import { useT } from '../../i18n/translate';

/**
 * A clip played in the page: the picture of a video, or a large microphone for a voice, with one big play/pause button
 * and how far it has got. WebM from MediaRecorder says no length of its own, so the length is the one it was sent with.
 * `onPlay` is told each time it starts playing.
 */
export default function ClipPlayback({
  src,
  kind,
  durationMs,
  autoPlay = false,
  onPlay
}: Readonly<{ src: string; kind: ClipKind; durationMs: number; autoPlay?: boolean; onPlay?: () => void }>) {
  const t = useT();
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const onPlayRef = useRef(onPlay);
  useEffect(() => {
    onPlayRef.current = onPlay;
  });

  useEffect(() => {
    const media = mediaRef.current;
    if (!media || !autoPlay) return;
    // A refused start (no gesture yet) leaves the play button to do it.
    Promise.resolve(media.play()).catch(() => setPlaying(false));
  }, [src, autoPlay]);

  const toggle = () => {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) {
      if (media.ended || positionMs >= durationMs) media.currentTime = 0;
      Promise.resolve(media.play()).catch(() => setPlaying(false));
    } else {
      media.pause();
    }
  };

  const events = {
    onPlay: () => {
      setPlaying(true);
      onPlayRef.current?.();
    },
    onPause: () => setPlaying(false),
    onEnded: () => {
      setPlaying(false);
      setPositionMs(durationMs);
    },
    onTimeUpdate: () => setPositionMs((mediaRef.current?.currentTime ?? 0) * 1000)
  };
  const shownMs = Math.min(positionMs, durationMs);
  const progress = durationMs > 0 ? shownMs / durationMs : 0;

  return (
    <div className="clip-playback" data-kind={kind}>
      {kind === 'video' ? (
        // The sender's own voice is the only sound, and it has no words to caption.
        // eslint-disable-next-line jsx-a11y-x/media-has-caption -- see above
        <video ref={mediaRef} src={src} className="clip-picture" playsInline {...events} />
      ) : (
        <div className="clip-voice" aria-hidden="true">
          <Mic className="lucide" />
          {/* eslint-disable-next-line jsx-a11y-x/media-has-caption -- a voice clip, as above */}
          <audio ref={mediaRef} src={src} {...events} />
        </div>
      )}
      <div className="clip-controls">
        <button
          type="button"
          className="clip-play"
          aria-label={t(playing ? 'messages.pause' : 'messages.play')}
          onClick={toggle}
        >
          {playing ? <Pause className="lucide" aria-hidden="true" /> : <Play className="lucide" aria-hidden="true" />}
        </button>
        <div className="clip-progress" style={{ '--progress': progress } as CSSProperties} aria-hidden="true">
          <span className="clip-progress-fill" />
        </div>
        <span className="clip-time">
          {clipTime(shownMs)} / {clipTime(durationMs)}
        </span>
      </div>
    </div>
  );
}
