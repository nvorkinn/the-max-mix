import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findPostcode,
  locationInUs,
  postcodesNear,
  readStatus,
  saveLocation,
  saveSoloistKey,
  setupAddress,
  skipLocation,
  spotifySignIn
} from './api';
import { goTo } from './browser';

vi.mock('./browser', () => ({ goTo: vi.fn() }));

const DEVICE = '0a1b2c3d4e5f';
const BASE = `/device/${DEVICE}/setup/api`;
const PLACE = { postcode: 'SE17 2PU', latitude: 51.48, longitude: -0.09 };

const answer = (status: number, body?: unknown) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(body === undefined ? new Response(null, { status }) : Response.json(body, { status }));

/** What the one call sent: where, how, and its JSON body. */
function sent(fetched: ReturnType<typeof answer>) {
  expect(fetched).toHaveBeenCalledTimes(1);
  const [path, init] = fetched.mock.calls[0] ?? [];
  return { path, init, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined };
}

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

describe("the wizard's calls to countdown-server", () => {
  it('reads the setup with the login, never from a cache, and never follows a redirect', async () => {
    const fetched = answer(200, { step: 'spotify', spotify_sign_in: null, soloist_device: null });
    expect(await readStatus(DEVICE)).toMatchObject({ step: 'spotify' });
    const { path, init } = sent(fetched);
    expect(path).toBe(`/api/devices/setup?device_id=${DEVICE}`);
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      headers: { Accept: 'application/json' }
    });
    expect(init?.body).toBeUndefined();
  });

  it('has no status when the server is down, answers an error, or answers something else', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await readStatus(DEVICE)).toBeNull();
    answer(404, { error: 'unknown device' });
    expect(await readStatus(DEVICE)).toBeNull();
    answer(200, ['not', 'a', 'status']);
    expect(await readStatus(DEVICE)).toBeNull();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await readStatus(DEVICE)).toBeNull();
    expect(goTo).not.toHaveBeenCalled();
  });

  it("goes back through the login, by the setup's own address, when a call is turned away", async () => {
    expect(setupAddress('a b')).toBe('/device/a%20b/setup');
    answer(401, { error: 'sign in' });
    expect(await readStatus(DEVICE)).toBeNull();
    expect(goTo).toHaveBeenCalledExactlyOnceWith(`/device/${DEVICE}/setup`);
    // A redirect to the sign-in, which the call doesn't follow.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 302, headers: { Location: '/login' } })
    );
    expect(await skipLocation(DEVICE)).toBe(false);
    expect(goTo).toHaveBeenCalledTimes(2);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ type: 'opaqueredirect', status: 0 } as Response);
    expect(await spotifySignIn(DEVICE)).toBeNull();
    expect(goTo).toHaveBeenCalledTimes(3);
  });

  it("asks for the Spotify sign-in to go to, and takes only an address on the server's own site", async () => {
    const fetched = answer(200, { url: '/spotify/sign-in?id=abc' });
    expect(await spotifySignIn(DEVICE)).toBe('/spotify/sign-in?id=abc');
    const { path, init, body } = sent(fetched);
    expect(path).toBe(`${BASE}/spotify`);
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(body).toEqual({});
    answer(200, { url: null });
    expect(await spotifySignIn(DEVICE)).toBeNull();
    answer(409, { error: 'not_at_step' });
    expect(await spotifySignIn(DEVICE)).toBeNull();
    answer(200, { url: 'https://elsewhere.example/' });
    expect(await spotifySignIn(DEVICE)).toBeNull();
    answer(200, { url: '//elsewhere.example/' });
    expect(await spotifySignIn(DEVICE)).toBeNull();
  });

  it('saves a Soloist key, and says how that went', async () => {
    const fetched = answer(204);
    expect(await saveSoloistKey(DEVICE, 'a-key')).toBe('saved');
    expect(sent(fetched)).toMatchObject({ path: `${BASE}/soloist-key`, body: { api_key: 'a-key' } });
    answer(422, { error: 'invalid' });
    expect(await saveSoloistKey(DEVICE, '')).toBe('invalid');
    answer(409, { error: 'spent' });
    expect(await saveSoloistKey(DEVICE, 'a-key')).toBe('spent');
    answer(500);
    expect(await saveSoloistKey(DEVICE, 'a-key')).toBe('failed');
  });

  it('asks whether the place is in the US, which it takes as not until the server says so', async () => {
    const fetched = answer(200, { us: true });
    expect(await locationInUs(DEVICE)).toBe(true);
    expect(sent(fetched).path).toBe(`${BASE}/location`);
    answer(200, { us: false });
    expect(await locationInUs(DEVICE)).toBe(false);
    answer(409, { error: 'not_at_step' });
    expect(await locationInUs(DEVICE)).toBe(false);
  });

  it("posts the phone's position for the postcodes near it", async () => {
    const position = { latitude: 51.48, longitude: -0.09, accuracy: 35 };
    const fetched = answer(200, { us: false, postcodes: ['SE17 2PU', 'SE17 1JE'] });
    expect(await postcodesNear(DEVICE, position)).toEqual({
      kind: 'postcodes',
      us: false,
      postcodes: ['SE17 2PU', 'SE17 1JE']
    });
    const { path, body } = sent(fetched);
    // In the body, never in an address.
    expect(path).toBe(`${BASE}/location/near`);
    expect(body).toEqual(position);
    answer(200, { us: true });
    expect(await postcodesNear(DEVICE, position)).toEqual({ kind: 'postcodes', us: true, postcodes: [] });
    answer(422, { error: 'no_position' });
    expect(await postcodesNear(DEVICE, position)).toEqual({ kind: 'no_position' });
    answer(409, { error: 'not_at_step' });
    expect(await postcodesNear(DEVICE, position)).toEqual({ kind: 'not_at_step' });
    answer(502);
    expect(await postcodesNear(DEVICE, position)).toEqual({ kind: 'problem', problem: 'unavailable' });
  });

  it('takes a postcode: the stops near it, or it saved at once, or why not', async () => {
    const stops = { saved: null, us: false, place: PLACE, subway: false, lametro: false, stations: [], bus_stops: [] };
    const fetched = answer(200, stops);
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'stops', stops });
    expect(sent(fetched)).toMatchObject({ path: `${BASE}/location/postcode`, body: { postcode: 'SE17 2PU' } });
    const saved = { postcode: 'SE17 2PU', place: null, stop_count: 0 };
    answer(200, { saved });
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'saved', saved });
    answer(422, { error: 'not_a_postcode', us: false });
    expect(await findPostcode(DEVICE, 'nope')).toEqual({ kind: 'problem', problem: 'not_a_postcode', us: false });
    answer(422, { error: 'unknown', us: true });
    expect(await findPostcode(DEVICE, '00000')).toEqual({ kind: 'problem', problem: 'unknown', us: true });
    answer(422, { error: 'unavailable' });
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'problem', problem: 'unavailable' });
    answer(409, { error: 'not_at_step' });
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'not_at_step' });
    answer(200, { saved: null });
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'problem', problem: 'unavailable' });
    answer(500);
    expect(await findPostcode(DEVICE, 'SE17 2PU')).toEqual({ kind: 'problem', problem: 'unavailable' });
  });

  it('saves the postcode with the stops ticked', async () => {
    const saved = { postcode: 'SE17 2PU', place: 'London', stop_count: 2 };
    const fetched = answer(200, { saved });
    expect(await saveLocation(DEVICE, PLACE, ['a', 'b'])).toEqual({ kind: 'saved', saved });
    expect(sent(fetched)).toMatchObject({
      path: `${BASE}/location/save`,
      body: { postcode: 'SE17 2PU', latitude: 51.48, longitude: -0.09, stop_ids: ['a', 'b'] }
    });
    answer(422, { error: 'not_a_postcode' });
    expect(await saveLocation(DEVICE, PLACE, [])).toEqual({ kind: 'problem', problem: 'not_a_postcode' });
    answer(409, { error: 'not_at_step' });
    expect(await saveLocation(DEVICE, PLACE, [])).toEqual({ kind: 'not_at_step' });
    answer(200, {});
    expect(await saveLocation(DEVICE, PLACE, [])).toEqual({ kind: 'problem', problem: 'unavailable' });
  });

  it('skips the location', async () => {
    const fetched = answer(204);
    expect(await skipLocation(DEVICE)).toBe(true);
    expect(sent(fetched)).toMatchObject({ path: `${BASE}/location/skip`, body: {} });
    answer(500);
    expect(await skipLocation(DEVICE)).toBe(false);
  });
});
