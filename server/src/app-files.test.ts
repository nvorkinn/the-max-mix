// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { APP_HEADERS, appFiles, CONTENT_SECURITY_POLICY, fileFor } from './app-files.ts';

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map(folder => rm(folder, { recursive: true, force: true })));
});

/** A release folder with an index.html, a hashed script and module, and a `current` link to it. */
async function release(): Promise<{ current: string; folder: string }> {
  const root = await mkdtemp(path.join(tmpdir(), 'app-files-'));
  folders.push(root);
  const folder = path.join(root, 'releases', 'abc1234');
  await mkdir(path.join(folder, 'assets'), { recursive: true });
  await writeFile(path.join(folder, 'index.html'), '<p>app</p>');
  await writeFile(path.join(folder, 'assets', 'index-1a2b3c.js'), 'console.log(1)');
  await writeFile(path.join(folder, 'assets', 'maplibre-gl-worker-4d5e6f.mjs'), 'export {}');
  await writeFile(path.join(folder, 'logo.svg'), '<svg/>');
  const current = path.join(root, 'current');
  await symlink(folder, current);
  return { current, folder };
}

describe('fileFor', () => {
  it('maps / to index.html and other paths into the folder', () => {
    expect(fileFor('/app', '/')).toBe('/app/index.html');
    expect(fileFor('/app', '/?kiosk=1&pi_ref=v1.2.3')).toBe('/app/index.html');
    expect(fileFor('/app', '/assets/index-1a2b3c.js')).toBe('/app/assets/index-1a2b3c.js');
  });

  it('refuses paths that leave the folder, hidden files and paths with no extension', () => {
    expect(fileFor('/app', '/../etc/passwd')).toBeNull();
    expect(fileFor('/app', '/%2e%2e/etc/passwd')).toBeNull();
    expect(fileFor('/app', '/.env')).toBeNull();
    expect(fileFor('/app', '/settings')).toBeNull();
    expect(fileFor('/app', '/%E0%A4%A')).toBeNull();
  });
});

describe('appFiles', () => {
  it('serves the files, hashed ones to keep and the rest to check again', async () => {
    const { current } = await release();
    const files = appFiles(current);
    const page = await files('/');
    expect(page?.type).toBe('text/html; charset=utf-8');
    expect(page?.cache).toBe('no-cache');
    expect(page?.body.toString()).toBe('<p>app</p>');
    const script = await files('/assets/index-1a2b3c.js');
    expect(script?.type).toBe('text/javascript; charset=utf-8');
    expect(script?.cache).toBe('public, max-age=31536000, immutable');
    expect((await files('/logo.svg'))?.type).toBe('image/svg+xml');
    // A module worker (MapLibre's) is refused unless it comes as JavaScript, which nosniff leaves no guessing about.
    expect((await files('/assets/maplibre-gl-worker-4d5e6f.mjs'))?.type).toBe('text/javascript; charset=utf-8');
    expect(await files('/assets/missing.js')).toBeNull();
  });

  it('keeps serving the release it started with when `current` moves', async () => {
    const { current, folder } = await release();
    const files = appFiles(current);
    expect(await files('/')).not.toBeNull();
    const next = path.join(path.dirname(folder), 'def5678');
    await mkdir(next);
    await writeFile(path.join(next, 'index.html'), '<p>new</p>');
    await rm(current);
    await symlink(next, current);
    expect((await files('/'))?.body.toString()).toBe('<p>app</p>');
  });

  it("puts a friend's kiosk's name in the page, and only in the page", async () => {
    const { folder, current } = await release();
    await writeFile(path.join(folder, 'index.html'), '<html><head><title></title></head><body></body></html>');
    const files = appFiles(current, `Jack's <Tracks>`);
    expect((await files('/'))?.body.toString()).toBe(
      '<html><head><title></title><meta name="kiosk-name" content="Jack&#39;s &#60;Tracks&#62;" /></head><body></body></html>'
    );
    expect((await appFiles(current)('/'))?.body.toString()).not.toContain('kiosk-name');
  });

  it('serves nothing without a folder', async () => {
    expect(await appFiles('')('/')).toBeNull();
    expect(await appFiles('/nowhere/at/all')('/')).toBeNull();
  });
});

describe('APP_HEADERS', () => {
  /** The policy's sources for each directive. */
  const directives = new Map(
    CONTENT_SECURITY_POLICY.split(';').map(part => {
      const [name = '', ...sources] = part.trim().split(/\s+/);
      return [name, sources] as const;
    })
  );
  const sources = (directive: string) => directives.get(directive) ?? [];

  it('sends the Content-Security-Policy report-only, beside the other security headers', () => {
    expect(APP_HEADERS['Content-Security-Policy-Report-Only']).toBe(CONTENT_SECURITY_POLICY);
    expect(APP_HEADERS).not.toHaveProperty('Content-Security-Policy');
    expect(APP_HEADERS).toMatchObject({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
  });

  it('lets scripts come only from the app, with WebAssembly but no eval or inline script', () => {
    expect(sources('default-src')).toEqual(["'self'"]);
    expect(sources('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(sources('object-src')).toEqual(["'none'"]);
    expect(sources('frame-ancestors')).toEqual(["'none'"]);
  });

  it("covers the kiosk server's HTTP and WebSockets, Spotify and NRK", () => {
    expect(sources('connect-src')).toEqual(
      expect.arrayContaining([
        'http://127.0.0.1:7341',
        'ws://127.0.0.1:7341',
        'https://api.spotify.com',
        'https://accounts.spotify.com',
        'https://*.nrk.no'
      ])
    );
    expect(sources('img-src')).toEqual(
      expect.arrayContaining(['http://127.0.0.1:7341', 'https://i.scdn.co', 'https://mosaic.scdn.co', 'blob:'])
    );
    expect(sources('media-src')).toEqual(expect.arrayContaining(['blob:', 'https://*.nrk.no']));
    // The voice assistant is reached only through the kiosk server's /voice socket.
    expect(CONTENT_SECURITY_POLICY).not.toContain('6055');
  });

  it("covers the countdown-server origins the app's config names", async () => {
    const config = JSON.parse(
      await readFile(new URL('../../web/public/config.json', import.meta.url), 'utf8')
    ) as Record<string, unknown>;
    const names = [config['countdownServer'], config['countdownApi']].filter(name => typeof name === 'string');
    expect(names).toHaveLength(2);
    const origins = names.map(name => new URL(name).origin);
    expect(sources('connect-src')).toEqual(expect.arrayContaining(origins));
  });
});
