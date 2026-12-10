// countdown-server's routes for the phone's half of a touchscreen's setup, on the settings site the wizard is served
// from: the same origin, behind the owner's login, whose cookie every call carries. A call the login turns away (a
// 401, or a redirect to the sign-in) sends the phone to the setup's own address, which goes through the login and
// comes back to the wizard.
import type { SetupStatus } from 'countdown-api';
import { goTo } from './browser';

const JSON_TYPE = 'application/json';
const UNAUTHORIZED = 401;
const NO_CONTENT = 204;
const CONFLICT = 409;
const UNPROCESSABLE = 422;

/** The setup's one address on the settings site, which sends a phone wherever is next: back to this wizard. */
export function setupAddress(deviceId: string): string {
  return `/device/${encodeURIComponent(deviceId)}/setup`;
}

const base = (deviceId: string) => `${setupAddress(deviceId)}/api`;

/** A route's answer: its status, and its JSON body when it had one. */
interface Answer {
  status: number;
  body: Record<string, unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Asks a route; null when the server didn't answer, or the login turned the call away (the phone is then leaving). */
async function ask(deviceId: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<Answer | null> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      // A redirect is the login's: followed, it would end on another site's sign-in page, which reads as no answer.
      redirect: 'manual',
      headers: { Accept: JSON_TYPE, ...(body !== undefined && { 'Content-Type': JSON_TYPE }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    });
  } catch {
    return null;
  }
  const { status } = response;
  if (status === UNAUTHORIZED || response.type === 'opaqueredirect' || (status >= 300 && status < 400)) {
    goTo(setupAddress(deviceId));
    return null;
  }
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    // No body (a 204), or one that isn't JSON: the status says enough.
  }
  return { status: response.status, body: isRecord(parsed) ? parsed : {} };
}

/** Where the setup stands (GET /api/devices/setup, with the owner's login); null when the server didn't say. */
export async function readStatus(deviceId: string): Promise<SetupStatus | null> {
  const answer = await ask(deviceId, 'GET', `/api/devices/setup?device_id=${encodeURIComponent(deviceId)}`);
  return answer?.status === 200 && typeof answer.body['step'] === 'string' ? (answer.body as SetupStatus) : null;
}

/**
 * The address of the Spotify sign-in to send the phone to at the `spotify` step, on this site; null when there is
 * none yet (the touchscreen has reported nothing to sign in with, or the phone is just back from Spotify and the
 * touchscreen is catching up), which the next ask may change.
 */
export async function spotifySignIn(deviceId: string): Promise<string | null> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/spotify`, {});
  const url = answer?.status === 200 ? answer.body['url'] : null;
  // Only a path on this site: the wizard goes nowhere else on the server's word.
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : null;
}

/** How saving a Soloist key went: `spent` when the touchscreen's code for it is no longer open. */
export type KeySave = 'saved' | 'invalid' | 'spent' | 'failed';

/** Saves the first person's Soloist API key, against the code the touchscreen last asked for. */
export async function saveSoloistKey(deviceId: string, key: string): Promise<KeySave> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/soloist-key`, { api_key: key });
  if (answer?.status === NO_CONTENT) return 'saved';
  if (answer?.status === UNPROCESSABLE) return 'invalid';
  if (answer?.status === CONFLICT) return 'spent';
  return 'failed';
}

/** A station's line, in its own colours. */
interface Line {
  name: string;
  background: string;
  text: string;
}

/** A station near the postcode: `bullets` draws its lines as letters in circles (New York's, LA Metro's). */
export interface Station {
  id: string;
  name: string;
  distance: string;
  bullets: boolean;
  lines: Line[];
}

/** A bus stop near the postcode: `plain` draws it without London's bus red (LA Metro's). */
export interface BusStop {
  id: string;
  name: string;
  letter: string;
  plain: boolean;
  distance: string;
  routes: string[];
  more_routes: number;
}

/** The stops near a postcode, to pick from. */
export interface StopsNear {
  us: boolean;
  place: { postcode: string; latitude: number; longitude: number };
  subway: boolean;
  lametro: boolean;
  stations: Station[];
  bus_stops: BusStop[];
}

/** What was saved, for the step's last page. */
export interface Saved {
  postcode: string;
  place: string | null;
  stop_count: number;
}

/** Why a postcode wasn't taken. `us` is whether it reads as a ZIP code, when the server said. */
export interface Problem {
  kind: 'problem';
  problem: 'not_a_postcode' | 'unknown' | 'unavailable';
  us?: boolean;
}

/** The setup isn't at the location step (any more): the next status says where it is. */
interface NotAtStep {
  kind: 'not_at_step';
}

const NOT_AT_STEP: NotAtStep = { kind: 'not_at_step' };
const FAILED: Problem = { kind: 'problem', problem: 'unavailable' };

/** A 422's problem, in the server's words for it. */
function problemOf(body: Record<string, unknown>): Problem {
  const { error, us } = body;
  return {
    kind: 'problem',
    problem: error === 'not_a_postcode' || error === 'unknown' ? error : 'unavailable',
    ...(typeof us === 'boolean' && { us })
  };
}

/** Whether the touchscreen seems to be in the US, where a postcode is a ZIP code. False until the server says. */
export async function locationInUs(deviceId: string): Promise<boolean> {
  const answer = await ask(deviceId, 'GET', `${base(deviceId)}/location`);
  return answer?.status === 200 && answer.body['us'] === true;
}

/** The postcodes nearest a position, the best guess first; none when none is near, or the lookup is down. */
export type Near =
  NotAtStep | Problem | { kind: 'postcodes'; us: boolean; postcodes: string[] } | { kind: 'no_position' };

/** Asks for the postcodes nearest where the browser says the phone is. The position goes in the body, never an address. */
export async function postcodesNear(
  deviceId: string,
  position: { latitude: number; longitude: number; accuracy: number }
): Promise<Near> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/location/near`, position);
  if (answer?.status === CONFLICT) return NOT_AT_STEP;
  if (answer?.status === UNPROCESSABLE) return { kind: 'no_position' };
  if (answer?.status !== 200) return FAILED;
  const { us, postcodes } = answer.body;
  return {
    kind: 'postcodes',
    us: us === true,
    postcodes: Array.isArray(postcodes) ? postcodes.filter(postcode => typeof postcode === 'string') : []
  };
}

/** A postcode's answer: the stops near it, or that it is saved already (none is near), or why it wasn't taken. */
export type Found = NotAtStep | Problem | { kind: 'stops'; stops: StopsNear } | { kind: 'saved'; saved: Saved };

/** A 200 of the postcode and save routes: what was saved, or the stops to pick from. */
function found(body: Record<string, unknown>): Found {
  if (isRecord(body['saved'])) return { kind: 'saved', saved: body['saved'] as unknown as Saved };
  return isRecord(body['place']) ? { kind: 'stops', stops: body as unknown as StopsNear } : FAILED;
}

/** Takes the postcode picked or typed: the stops near it, or, with none near, it saved at once. */
export async function findPostcode(deviceId: string, postcode: string): Promise<Found> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/location/postcode`, { postcode });
  if (answer?.status === CONFLICT) return NOT_AT_STEP;
  if (answer?.status === UNPROCESSABLE) return problemOf(answer.body);
  return answer?.status === 200 ? found(answer.body) : FAILED;
}

/** Saves the postcode and the stops ticked, which ends the step. */
export async function saveLocation(
  deviceId: string,
  place: StopsNear['place'],
  stopIds: string[]
): Promise<NotAtStep | Problem | { kind: 'saved'; saved: Saved }> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/location/save`, {
    postcode: place.postcode,
    latitude: place.latitude,
    longitude: place.longitude,
    stop_ids: stopIds
  });
  if (answer?.status === CONFLICT) return NOT_AT_STEP;
  if (answer?.status === UNPROCESSABLE) return problemOf(answer.body);
  return answer?.status === 200 && isRecord(answer.body['saved'])
    ? { kind: 'saved', saved: answer.body['saved'] as unknown as Saved }
    : FAILED;
}

/** Leaves where the touchscreen is for later, in its settings. False when the server didn't take it. */
export async function skipLocation(deviceId: string): Promise<boolean> {
  const answer = await ask(deviceId, 'POST', `${base(deviceId)}/location/skip`, {});
  return answer?.status === NO_CONTENT;
}
