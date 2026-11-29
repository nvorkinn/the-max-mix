// Recording a clip in the page, with nothing new on the Pi: the USB microphone through getUserMedia (PipeWire's Pulse
// server, which Chromium records from), and for a video the kiosk service's camera picture (an MJPEG <img>, see
// utils/kioskCamera.ts) drawn onto a canvas, whose stream is recorded with the microphone's track. MediaRecorder makes
// WebM: Opus for the voice, VP8 for the picture, at no more than a megabit a second.

import type { ClipKind } from '../countdown/clips';

/** The longest clip: the recording stops by itself here. */
export const MAX_CLIP_MS = 60_000;
/** The picture's frame rate; the camera's clip mode sends this many frames a second. */
const VIDEO_FPS = 15;
const VIDEO_BITS_PER_SECOND = 1_000_000;
const AUDIO_BITS_PER_SECOND = 64_000;

const CANDIDATES: Record<ClipKind, readonly string[]> = {
  video: ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'],
  audio: ['audio/webm;codecs=opus', 'audio/webm']
};

/** The first WebM type the browser records `kind` in; null when it records none. */
export function clipMimeType(kind: ClipKind, isSupported: (type: string) => boolean): string | null {
  return CANDIDATES[kind].find(type => isSupported(type)) ?? null;
}

/** Why the microphone could not be had: there is none, the browser wasn't allowed it, or anything else. */
export type MicrophoneProblem = 'no-microphone' | 'not-allowed' | 'failed';

/** What a failed getUserMedia means for the person at the screen. */
export function microphoneProblem(error: unknown): MicrophoneProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (['NotFoundError', 'OverconstrainedError', 'NotReadableError'].includes(name)) return 'no-microphone';
  if (['NotAllowedError', 'SecurityError'].includes(name)) return 'not-allowed';
  return 'failed';
}

/** The microphone, cleaned up for a voice: the browser's echo cancelling, noise suppression and level. */
export function openMicrophone(): Promise<MediaStream> {
  if (!('mediaDevices' in navigator)) return Promise.reject(new DOMException('No media devices', 'NotFoundError'));
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false
  });
}

/**
 * The camera's picture as a video track: `picture` (showing the kiosk's MJPEG stream) drawn onto a canvas
 * `VIDEO_FPS` times a second, at the picture's own size once its first frame is in. `stop` ends the drawing and the
 * track.
 */
export function pictureTrack(picture: HTMLImageElement): { track: MediaStreamTrack; stop: () => void } {
  const canvas = document.createElement('canvas');
  // A start size, so the track exists before the first frame; the first frame sets the real one.
  canvas.width = 640;
  canvas.height = 480;
  const context = canvas.getContext('2d');
  const stream = canvas.captureStream(VIDEO_FPS);
  const draw = () => {
    if (!context || picture.naturalWidth === 0) return;
    if (canvas.width !== picture.naturalWidth || canvas.height !== picture.naturalHeight) {
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
    }
    try {
      context.drawImage(picture, 0, 0);
    } catch {
      // A frame that could not be drawn; the next one may.
    }
  };
  draw();
  const timer = setInterval(draw, 1000 / VIDEO_FPS);
  const [track] = stream.getVideoTracks();
  if (!track) {
    clearInterval(timer);
    throw new Error('The canvas gave no video track');
  }
  return {
    track,
    stop: () => {
      clearInterval(timer);
      track.stop();
    }
  };
}

/** A finished recording. */
export interface Recording {
  readonly blob: Blob;
  readonly kind: ClipKind;
  readonly durationMs: number;
}

/**
 * One recording of `stream` as `kind`: started at once, stopped by `stop` or at MAX_CLIP_MS, when `onDone` gets it.
 * `cancel` stops it and throws it away. `elapsed` says how long it has been going.
 */
export class ClipRecorder {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private readonly started: number;
  private stoppedAt: number | null = null;
  private cancelled = false;
  private readonly limit: ReturnType<typeof setTimeout>;
  private readonly kind: ClipKind;
  private readonly now: () => number;

  constructor(
    stream: MediaStream,
    kind: ClipKind,
    onDone: (recording: Recording) => void,
    now: () => number = () => performance.now()
  ) {
    this.kind = kind;
    this.now = now;
    const mimeType = clipMimeType(kind, type => MediaRecorder.isTypeSupported(type));
    this.recorder = new MediaRecorder(stream, {
      ...(mimeType && { mimeType }),
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
      ...(kind === 'video' && { videoBitsPerSecond: VIDEO_BITS_PER_SECOND })
    });
    this.recorder.addEventListener('dataavailable', event => {
      if (event.data.size > 0) this.chunks.push(event.data);
    });
    this.recorder.addEventListener('stop', () => {
      clearTimeout(this.limit);
      if (this.cancelled) return;
      const type = this.recorder.mimeType || mimeType || (kind === 'video' ? 'video/webm' : 'audio/webm');
      onDone({
        blob: new Blob(this.chunks, { type: type.split(';', 1)[0] ?? type }),
        kind: this.kind,
        durationMs: Math.min(MAX_CLIP_MS, this.elapsed())
      });
    });
    // A slice a second, so a recording that ends badly still has most of itself.
    this.recorder.start(1000);
    this.started = this.now();
    this.limit = setTimeout(() => this.stop(), MAX_CLIP_MS);
  }

  /** How long it has recorded, in ms. */
  elapsed(): number {
    return (this.stoppedAt ?? this.now()) - this.started;
  }

  stop(): void {
    if (this.recorder.state === 'inactive') return;
    this.stoppedAt = this.now();
    this.recorder.stop();
  }

  cancel(): void {
    this.cancelled = true;
    clearTimeout(this.limit);
    this.stop();
  }
}

/** "0:42": a length in minutes and seconds, rounded down to the second. */
export function clipTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
