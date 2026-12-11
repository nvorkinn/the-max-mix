// cspell:ignore podkast
// Serves the web app that is part of the Pi's image (KIOSK_APP_DIR, /opt/the-max-mix/app), so the kiosk starts the app
// with no internet. The folder is Vite's build (dist/) at the image's commit; a new one arrives only with a reboot into
// a new slot, so a page that is already open never asks for files that a newer release removed.
//   GET /                 index.html (the app takes everything else it needs from the query: ?kiosk=1&pi_ref=…), with
//                         a friend's kiosk's own name in <meta name="kiosk-name"> (web/src/brand.ts)
//   GET /assets/…         the built scripts, styles and images, whose names carry a hash of their content
//   GET /<file>           anything else at the top of the build (public/)
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

/** A file of the app: its media type, its bytes and how long the browser may keep it. */
export interface AppFile {
  type: string;
  body: Buffer;
  cache: string;
}

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.mjs': 'text/javascript; charset=utf-8',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

/** A hashed file never changes under its name; everything else is checked again on each load. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';

/** This server, where the app is served from and which it calls for everything on the Pi (web/src/utils/kioskService.ts). */
const KIOSK = '127.0.0.1:7341';
/** countdown-server's settings site and screens' API, as web/public/config.json names them (web/src/config/runtimeConfig.ts). */
const COUNTDOWN = ['https://app.countdown.build', 'https://api.countdown.build'];
/** Spotify's Web API and the token endpoint the app signs in with (web/src/spotify). */
const SPOTIFY_API = ['https://api.spotify.com', 'https://accounts.spotify.com'];
/** Cover art, playlist mosaics and profile pictures, from Spotify's CDNs (and Facebook's, for older linked accounts). */
const SPOTIFY_IMAGES = [
  'https://i.scdn.co',
  'https://mosaic.scdn.co',
  'https://*.spotifycdn.com',
  'https://platform-lookaside.fbsbx.com'
];
/** NRK's podcast audio (podkast.nrk.no, read by hls.js for HLS) and covers (gfx.nrk.no), via countdown-server's links. */
const NRK = 'https://*.nrk.no';

/**
 * The Content-Security-Policy for the app: what the app itself loads. The page talks to the voice assistant
 * (127.0.0.1:6055), Home Assistant and the lyrics services only through this server's /voice socket, /lights and
 * /lyrics, so their hosts are not here. Report-only until it has been checked on a Pi: Chromium then blocks nothing and
 * fires `securitypolicyviolation`, which the debug console logs with source "csp" (web/src/utils/debugLog.ts).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // WebAssembly for the QR code reader (zxing-wasm); no eval.
  "script-src 'self' 'wasm-unsafe-eval'",
  // index.html's inline <style>.
  "style-src 'self' 'unsafe-inline'",
  // Vite inlines small images and fonts as data: URLs; blob: is a recorded clip's preview.
  `img-src 'self' data: blob: http://${KIOSK} ${SPOTIFY_IMAGES.join(' ')} ${NRK}`,
  "font-src 'self' data:",
  // Clips play from object URLs; hls.js feeds podcasts through Media Source (blob:).
  `media-src 'self' blob: ${NRK}`,
  // The kiosk server's HTTP, server-sent events and WebSockets (/voice, /soloist), countdown-server, Spotify, NRK's HLS.
  `connect-src 'self' http://${KIOSK} ws://${KIOSK} ${COUNTDOWN.join(' ')} ${SPOTIFY_API.join(' ')} ${NRK}`,
  // hls.js parses the stream in a worker made from a blob: URL.
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

/** The headers every app file goes out with. */
export const APP_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy-Report-Only': CONTENT_SECURITY_POLICY
};

/**
 * The file of the app in `folder` that a GET of `url` asks for, or null when there is none (or the URL is not a plain
 * path inside the folder). The folder's link is followed once it is there, so one service serves one release however
 * `current` moves.
 */
export function appFiles(folder: string, kioskName?: string): (url: string) => Promise<AppFile | null> {
  let root: string | null = null;
  return async url => {
    // Until the first release is installed there is no folder; it is looked for again on the next request.
    root ??= await resolved(folder);
    const base = root;
    if (!base) return null;
    const file = fileFor(base, url);
    if (!file) return null;
    try {
      const relative = path.relative(base, file);
      const read = await readFile(file);
      const body = relative === 'index.html' && kioskName ? withKioskName(read, kioskName) : read;
      const cache = relative.startsWith(`assets${path.sep}`) ? IMMUTABLE : REVALIDATE;
      return { type: TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', body, cache };
    } catch {
      return null;
    }
  };
}

/** The meta tag web/src/brand.ts reads the kiosk's name from. */
const KIOSK_NAME_META = 'kiosk-name';

/** index.html with the kiosk's name in a meta tag at the end of its head. */
function withKioskName(page: Buffer, name: string): Buffer {
  const escaped = name.replaceAll(/[&<>"']/g, character => `&#${character.codePointAt(0)};`);
  const html = page.toString('utf8');
  const at = html.indexOf('</head>');
  if (at === -1) return page;
  const meta = `<meta name="${KIOSK_NAME_META}" content="${escaped}" />`;
  return Buffer.from(html.slice(0, at) + meta + html.slice(at), 'utf8');
}

/** The folder with its links followed, or null when there is none (until the first release is installed). */
async function resolved(folder: string): Promise<string | null> {
  if (!folder) return null;
  try {
    return await realpath(folder);
  } catch {
    return null;
  }
}

/** The path in `base` for the URL, or null for one that would leave it, is hidden or has no extension. */
export function fileFor(base: string, url: string): string | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (pathname === '/') pathname = '/index.html';
  if (
    pathname.includes('\0') ||
    pathname.split('/').some(part => part.startsWith('.')) ||
    !path.posix.extname(pathname)
  ) {
    return null;
  }
  const file = path.join(base, pathname);
  return file.startsWith(base + path.sep) ? file : null;
}
