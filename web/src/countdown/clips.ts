// Voice and video clips between the friends' tablets, through countdown-server's device routes (GET/POST
// /api/devices/clips…, with the device secret). The server keeps them on its Matrix server for seven days; the tablet
// only ever sees its own inbox, the other tablets it can send to, and each clip's bytes. The calls and their shapes are
// countdown-api's generated client; this keeps the rest of the app off them. A build that sets
// VITE_COUNTDOWN_CONFIG=mock answers from countdown-api's example clips instead.

import type { Clip, ClipTablet } from 'countdown-api';
import {
  deleteClip as deleteClipRoute,
  getClipMedia,
  listClipRecipients,
  listClips,
  markClipHeard as markClipHeardRoute,
  sendClip as sendClipRoute
} from '../../../vendor/countdown-api/src/countdown_api/client';
import { serverClient } from './config';

export type ClipKind = 'audio' | 'video';

/** Another tablet a clip can be sent to. */
export interface ClipRecipient {
  readonly deviceId: string;
  readonly name: string;
}

/** A clip in this tablet's inbox. Times are ISO strings, as the server sends them. */
export interface InboxClip {
  readonly id: string;
  readonly from: ClipRecipient;
  readonly kind: ClipKind;
  readonly durationMs: number;
  readonly sentAt: string;
  readonly expiresAt: string;
  readonly heard: boolean;
}

/** A recorded clip on its way out. */
export interface OutgoingClip {
  readonly blob: Blob;
  readonly kind: ClipKind;
  readonly durationMs: number;
  readonly recipients: readonly string[];
}

/**
 * Why there is no answer: `unpaired` when nobody owns the kiosk (409), `off` when the server has no clips (503, or a
 * server from before them, 404), and null when it can't be told (not registered, unreachable, refused).
 */
export type Unanswered = 'unpaired' | 'off' | null;

/** What a send came to: the tablets it went to, or why it didn't go (`too-big` is 413, `rejected` any other 4xx). */
export type SendResult = { sentTo: readonly string[] } | { error: 'too-big' | 'rejected' | 'failed' };

function unanswered(status: number): Unanswered {
  if (status === 409) return 'unpaired';
  if (status === 503 || status === 404) return 'off';
  return null;
}

const isMock = () => import.meta.env.VITE_COUNTDOWN_CONFIG === 'mock';

interface MockAnswers {
  recipients: { tablets: ClipTablet[] };
  inbox: { clips: Clip[] };
}

async function mockAnswers(): Promise<MockAnswers> {
  const fixture = await import('../../../vendor/countdown-api/src/countdown_api/fixtures/clips.json');
  return fixture.default as unknown as MockAnswers;
}

// The mock build's inbox, which plays, heard and delete change for as long as the page is up.
let mockInbox: InboxClip[] | null = null;
async function mockClips(): Promise<InboxClip[]> {
  const answers = await mockAnswers();
  mockInbox ??= answers.inbox.clips.map(clip => fromClip(clip));
  return mockInbox;
}

const fromTablet = (tablet: ClipTablet): ClipRecipient => ({ deviceId: tablet.device_id, name: tablet.name });

const fromClip = (clip: Clip): InboxClip => ({
  id: clip.id,
  from: fromTablet(clip.from),
  kind: clip.kind,
  durationMs: clip.duration_ms,
  sentAt: clip.sent_at,
  expiresAt: clip.expires_at,
  heard: clip.heard
});

/** The other tablets this one can send to, sorted by name as the server sends them. */
export async function clipRecipients(signal?: AbortSignal): Promise<readonly ClipRecipient[] | Unanswered> {
  if (isMock()) {
    const answers = await mockAnswers();
    return answers.recipients.tablets.map(tablet => fromTablet(tablet));
  }
  const client = serverClient();
  if (!client) return null;
  try {
    const { data, response } = await listClipRecipients(client, { ...(signal && { signal }) });
    return data ? data.tablets.map(tablet => fromTablet(tablet)) : unanswered(response.status);
  } catch {
    return null;
  }
}

/** The clips sent to this tablet that haven't expired, newest first. */
export async function clipInbox(signal?: AbortSignal): Promise<readonly InboxClip[] | Unanswered> {
  if (isMock()) return [...(await mockClips())];
  const client = serverClient();
  if (!client) return null;
  try {
    const { data, response } = await listClips(client, { ...(signal && { signal }) });
    return data ? data.clips.map(clip => fromClip(clip)) : unanswered(response.status);
  } catch {
    return null;
  }
}

/**
 * A clip's bytes, to play from an object URL: a `<video src>` can't send the device secret. Null when it can't be had
 * (gone, expired, or no answer); a mock build has none.
 */
export async function clipMedia(id: string, signal?: AbortSignal): Promise<Blob | null> {
  if (isMock()) return null;
  const client = serverClient();
  if (!client) return null;
  try {
    const { data } = await getClipMedia(client, { id }, { ...(signal && { signal }) });
    return data ?? null;
  } catch {
    return null;
  }
}

/** The file's own type without its codecs (`video/webm`), which is what the server takes. */
const plainType = (kind: ClipKind, type: string) => type.split(';', 1)[0]?.trim() || `${kind}/webm`;

/** Sends a recorded clip to the tablets picked. */
export async function sendClip(clip: OutgoingClip): Promise<SendResult> {
  if (isMock()) return { sentTo: clip.recipients };
  const client = serverClient();
  if (!client) return { error: 'failed' };
  const file = new Blob([clip.blob], { type: plainType(clip.kind, clip.blob.type) });
  try {
    const { data, response } = await sendClipRoute(client, {
      file,
      kind: clip.kind,
      duration_ms: Math.max(1, Math.round(clip.durationMs)),
      recipients: [...clip.recipients]
    });
    if (data) return { sentTo: data.sent_to };
    if (response.status === 413) return { error: 'too-big' };
    return { error: response.status >= 400 && response.status < 500 ? 'rejected' : 'failed' };
  } catch {
    return { error: 'failed' };
  }
}

/** Says a clip has been played here. Idempotent; answers whether the server took it. */
export async function markClipHeard(id: string): Promise<boolean> {
  if (isMock()) {
    const inbox = await mockClips();
    mockInbox = inbox.map(clip => (clip.id === id ? { ...clip, heard: true } : clip));
    return true;
  }
  const client = serverClient();
  if (!client) return false;
  try {
    const { response } = await markClipHeardRoute(client, { id });
    return response.ok;
  } catch {
    return false;
  }
}

/** Takes a clip out of this tablet's inbox. Idempotent; answers whether the server took it. */
export async function deleteClip(id: string): Promise<boolean> {
  if (isMock()) {
    const inbox = await mockClips();
    mockInbox = inbox.filter(clip => clip.id !== id);
    return true;
  }
  const client = serverClient();
  if (!client) return false;
  try {
    const { response } = await deleteClipRoute(client, { id });
    return response.ok;
  } catch {
    return false;
  }
}
