import type { Page, Request } from '@playwright/test';
import qrcode from 'qrcode-generator';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true'
};

/** What the Pi answers, with nothing found, for its Bluetooth speakers and Sonos rooms. */
const EMPTY_LISTS: Record<string, object | undefined> = {
  '/bluetooth/devices': { devices: [] },
  '/sonos/groups': { groups: [], ms: 0 }
};

/** A speaker output as the Pi lists it (server/src/speakers.ts). */
interface FakeOutput {
  id: string;
  name: string;
  kind: 'airplay' | 'bluetooth';
  address?: string;
  volume: number | null;
  linked: boolean;
}

/** An AirPlay output with this name and volume. */
export const airPlayOutput = (name: string, volume: number | null = null): FakeOutput => ({
  id: `raop_sink.${name}.local.7000`,
  name,
  kind: 'airplay',
  volume,
  linked: false
});

/**
 * The Pi as the app sees it (server/src/server.ts) on the kiosk: it lists these outputs, and a route request links
 * the sound to exactly the ones it names, as the real one reports afterwards. It finds these Sonos rooms, each a group
 * of its own at 40%, and streams this tablet's sound to a room asked to, until it is paused. Bluetooth finds nothing.
 * Returns the route and volume requests the page sends, and what it asks of Sonos, as they arrive.
 */
export async function fakeKioskOutputs(page: Page, outputs: FakeOutput[], sonosRooms: string[] = []) {
  const routes: string[][] = [];
  const volumes: { output: string; volume: number }[] = [];
  /** Each request to Sonos that changes something, as "stream Kitchen", "volume Kitchen 25" or "pause Kitchen". */
  const sonos: string[] = [];
  let streaming: string[] = [];
  await page.route('http://127.0.0.1:7341/**', async route => {
    const request: Request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/sonos/')) {
      const answer = sonosAnswer(request, sonosRooms, streaming, sonos);
      streaming = answer.streaming;
      return route.fulfill(answer.json ? { headers: CORS, json: answer.json } : { status: 204, headers: CORS });
    }
    if (path === '/speakers') {
      return route.fulfill({ headers: CORS, json: { speakers: outputs.map(output => output.name), outputs } });
    }
    if (path === '/audio/route') {
      const { outputs: ids } = request.postDataJSON() as { outputs: string[] };
      routes.push(ids);
      for (const output of outputs) output.linked = ids.includes(output.id);
    } else if (path === '/audio/volume') {
      const body = request.postDataJSON() as { output: string; volume: number };
      volumes.push(body);
      const output = outputs.find(candidate => candidate.id === body.output);
      if (output) output.volume = body.volume;
    }
    const json = EMPTY_LISTS[path];
    return route.fulfill(json ? { headers: CORS, json } : { status: 204, headers: CORS });
  });
  await page.addInitScript(() => {
    localStorage.setItem('maxmix.kiosk', 'true');
  });
  return { routes, volumes, sonos };
}

/** The Pi's Sonos answer for fakeKioskOutputs, with which rooms stream after it. */
function sonosAnswer(request: Request, rooms: string[], streaming: string[], asked: string[]) {
  const { pathname, searchParams } = new URL(request.url());
  if (request.method() === 'GET') {
    if (pathname === '/sonos/groups') {
      const groups = rooms.map(name => ({ id: `RINCON_${name}`, rooms: [{ id: `RINCON_${name}`, name }] }));
      return { streaming, json: { groups, ms: 0 } };
    }
    if (pathname === '/sonos/stream') return { streaming, json: { rooms: streaming } };
    const room = searchParams.get('room') ?? '';
    const now = { playing: streaming.includes(room), positionMs: 0, track: null, next: [], volume: 40 };
    return { streaming, json: pathname === '/sonos/now' ? now : undefined };
  }
  const body = request.postDataJSON() as { room: string; volume?: number; action?: string };
  if (pathname === '/sonos/stream') {
    asked.push(`stream ${body.room}`);
    return { streaming: [body.room], json: undefined };
  }
  if (pathname === '/sonos/volume') asked.push(`volume ${body.room} ${String(body.volume)}`);
  else if (pathname === '/sonos/control') asked.push(`${String(body.action)} ${body.room}`);
  const isPaused = pathname === '/sonos/control' && body.action === 'pause';
  return { streaming: isPaused ? [] : streaming, json: undefined };
}

/** The networks the Pi's Wi-Fi sees (server/src/nmcli.ts), the one it is on first. */
const FAKE_NETWORKS = [
  { ssid: 'Home network', bars: 4, security: 'psk' },
  { ssid: 'Neighbour', bars: 3, security: 'psk' },
  { ssid: 'Cafe guest', bars: 2, security: 'open' },
  { ssid: 'Old router', bars: 1, security: 'unsupported' }
] as const;

/**
 * A request as the answers below read it: a Playwright request, or the same two methods over a fetch request (the visual
 * tests answer the page's fetches with these too, through answerFetches in web/src/test/visual.tsx).
 */
type Asked = Pick<Request, 'method' | 'url'>;

/**
 * What the Pi answers to the Wi-Fi page's GETs: the network it is on (`ssid`) and FAKE_NETWORKS in range. Undefined for
 * any other request.
 */
export function wifiAnswer(request: Asked, ssid: string | null) {
  const answers: Record<string, object | undefined> = {
    '/wifi/status': { ssid, address: null },
    '/wifi/networks': { networks: FAKE_NETWORKS }
  };
  const json = request.method() === 'GET' ? answers[new URL(request.url()).pathname] : undefined;
  return json && { headers: CORS, json };
}

/** A QR code of `text` as an SVG picture, dark on white with a margin, as a camera would see one held up to it. */
function qrPicture(text: string): string {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const size = (count + 8) * 8;
  let modules = '';
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) modules += `M${column + 4} ${row + 4}h1v1h-1z`;
    }
  }
  const box = `0 0 ${count + 8} ${count + 8}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${box}"><rect width="100%" height="100%" fill="#fff"/><path d="${modules}"/></svg>`;
}

/**
 * What the Pi answers about its screen's camera (server/src/camera.ts): that it has one, and as its picture a QR
 * code of `code`, standing still. Undefined for any other request.
 */
export function cameraAnswer(request: Asked, code: string) {
  if (request.method() !== 'GET') return;
  const path = new URL(request.url()).pathname;
  if (path === '/camera') return { headers: CORS, json: { available: true } };
  return path === '/camera/stream' ? { headers: CORS, contentType: 'image/svg+xml', body: qrPicture(code) } : undefined;
}

/** How a phone joins the Pi's setup hotspot (server/src/hotspot.ts), as POST /wifi/hotspot answers. */
const FAKE_HOTSPOT = {
  ssid: 'THE MAX MIX setup',
  // eslint-disable-next-line sonarjs/no-hardcoded-passwords -- a made-up hotspot password, as hotspot.ts makes them
  password: 'K7PX4RMW2N',
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- the hotspot's page is plain HTTP on the Pi
  url: 'http://10.42.0.1/',
  wifiQr: [],
  urlQr: []
};

/**
 * What the Pi answers while a phone sets up its Wi-Fi over the Hotspot: it starts, then says `hotspotState` (`connected`
 * once a phone is on it, `joining` Home network). Undefined for any other request.
 */
export function phoneSetupAnswer(request: Asked, hotspotState = 'running') {
  const path = new URL(request.url()).pathname;
  const answers: Record<string, object | undefined> =
    request.method() === 'POST'
      ? { '/wifi/hotspot': FAKE_HOTSPOT }
      : { '/wifi/hotspot': { state: hotspotState, ...(hotspotState === 'joining' && { ssid: 'Home network' }) } };
  const json = answers[path];
  return json && { headers: CORS, json };
}
