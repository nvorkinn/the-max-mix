import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ClipRecorder,
  clipMimeType,
  clipTime,
  MAX_CLIP_MS,
  microphoneProblem,
  openMicrophone,
  pictureTrack
} from './recorder';
import type { Recording } from './recorder';

let supported = new Set<string>();
let last: { options: MediaRecorderOptions } | null = null;

/** MediaRecorder as far as ClipRecorder uses it: a slice of data at each stop. */
class FakeMediaRecorder extends EventTarget {
  static readonly isTypeSupported = (type: string) => supported.has(type);
  state: RecordingState = 'inactive';
  readonly mimeType: string;
  readonly options: MediaRecorderOptions;
  constructor(_stream: MediaStream, options: MediaRecorderOptions = {}) {
    super();
    this.options = options;
    this.mimeType = options.mimeType ?? '';
    last = { options };
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    const data = new Event('dataavailable') as Event & { data: Blob };
    data.data = new Blob(['clip']);
    this.dispatchEvent(data);
    const empty = new Event('dataavailable') as Event & { data: Blob };
    empty.data = new Blob([]);
    this.dispatchEvent(empty);
    this.dispatchEvent(new Event('stop'));
  }
}

beforeEach(() => {
  supported = new Set(['audio/webm;codecs=opus', 'video/webm;codecs=vp8,opus']);
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('clipMimeType', () => {
  it('picks the first WebM type the browser records', () => {
    expect(clipMimeType('video', type => type === 'video/webm')).toBe('video/webm');
    expect(clipMimeType('audio', () => true)).toBe('audio/webm;codecs=opus');
    expect(clipMimeType('audio', () => false)).toBeNull();
  });
});

describe('microphoneProblem', () => {
  it('tells a missing microphone from a refused one', () => {
    expect(microphoneProblem(new DOMException('', 'NotFoundError'))).toBe('no-microphone');
    expect(microphoneProblem(new DOMException('', 'NotReadableError'))).toBe('no-microphone');
    expect(microphoneProblem(new DOMException('', 'NotAllowedError'))).toBe('not-allowed');
    expect(microphoneProblem(new Error('odd'))).toBe('failed');
    expect(microphoneProblem('odd')).toBe('failed');
  });
});

describe('clipTime', () => {
  it('says minutes and seconds', () => {
    expect(clipTime(42_850)).toBe('0:42');
    expect(clipTime(MAX_CLIP_MS)).toBe('1:00');
    expect(clipTime(-5)).toBe('0:00');
  });
});

describe('openMicrophone', () => {
  it('asks for the microphone, cleaned up for a voice', async () => {
    const stream = {} as MediaStream;
    const getUserMedia = vi.fn(() => Promise.resolve(stream));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    await expect(openMicrophone()).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
  });

  it('finds none without media devices', async () => {
    vi.stubGlobal('navigator', {});
    await expect(openMicrophone()).rejects.toMatchObject({ name: 'NotFoundError' });
  });
});

describe('ClipRecorder', () => {
  it('records until stopped, as WebM of the kind, and says how long', () => {
    let now = 1000;
    const done = vi.fn<(recording: Recording) => void>();
    const recorder = new ClipRecorder({} as MediaStream, 'audio', done, () => now);
    expect(last?.options).toEqual({ mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64_000 });
    now = 9500;
    expect(recorder.elapsed()).toBe(8500);
    recorder.stop();
    recorder.stop();
    expect(done).toHaveBeenCalledOnce();
    const [recording] = done.mock.calls[0] ?? [];
    expect(recording?.kind).toBe('audio');
    expect(recording?.durationMs).toBe(8500);
    expect(recording?.blob.type).toBe('audio/webm');
    expect(recording?.blob.size).toBe(4);
  });

  it('records a video at a megabit a second, and stops by itself at 60 seconds', () => {
    let now = 0;
    const done = vi.fn<(recording: Recording) => void>();
    const recorder = new ClipRecorder({} as MediaStream, 'video', done, () => now);
    expect(last?.options).toMatchObject({ videoBitsPerSecond: 1_000_000 });
    now = MAX_CLIP_MS + 20;
    vi.advanceTimersByTime(MAX_CLIP_MS);
    expect(done.mock.calls[0]?.[0]).toMatchObject({ kind: 'video', durationMs: MAX_CLIP_MS });
    expect(done.mock.calls[0]?.[0].blob.type).toBe('video/webm');
    expect(recorder.elapsed()).toBe(MAX_CLIP_MS + 20);
  });

  it('throws a cancelled recording away, and records in what the browser has without a WebM type', () => {
    supported = new Set();
    const done = vi.fn();
    const recorder = new ClipRecorder({} as MediaStream, 'audio', done);
    expect(last?.options).not.toHaveProperty('mimeType');
    recorder.cancel();
    vi.advanceTimersByTime(MAX_CLIP_MS);
    expect(done).not.toHaveBeenCalled();
    const kept = vi.fn<(recording: Recording) => void>();
    new ClipRecorder({} as MediaStream, 'video', kept).stop();
    expect(kept.mock.calls[0]?.[0].blob.type).toBe('video/webm');
  });
});

describe('pictureTrack', () => {
  it('draws the camera’s picture onto a canvas at its own size, and stops', () => {
    const track = { stop: vi.fn() };
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage
    } as unknown as CanvasRenderingContext2D);
    const captureStream = vi.fn(() => ({ getVideoTracks: () => [track] }));
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { configurable: true, value: captureStream });
    const picture = { naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
    const drawn = pictureTrack(picture);
    expect(drawn.track).toBe(track);
    expect(captureStream).toHaveBeenCalledWith(15);
    expect(drawImage).not.toHaveBeenCalled();
    Object.assign(picture, { naturalWidth: 640, naturalHeight: 480 });
    vi.advanceTimersByTime(100);
    expect(drawImage).toHaveBeenCalledWith(picture, 0, 0);
    drawImage.mockImplementation(() => {
      throw new Error('broken frame');
    });
    expect(() => vi.advanceTimersByTime(100)).not.toThrow();
    drawn.stop();
    expect(track.stop).toHaveBeenCalled();
    const calls = drawImage.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(drawImage).toHaveBeenCalledTimes(calls);
  });

  it('gives up when the canvas gives no track', () => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
      configurable: true,
      value: () => ({ getVideoTracks: () => [] })
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() => pictureTrack({ naturalWidth: 0 } as HTMLImageElement)).toThrow('no video track');
  });
});
