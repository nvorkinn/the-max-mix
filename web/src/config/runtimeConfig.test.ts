import { afterEach, describe, expect, it, vi } from 'vitest';
import { appVersion, loadRuntimeConfig, runtimeConfig, setRuntimeConfig } from './runtimeConfig';

function serve(response: Response | Error) {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loadRuntimeConfig', () => {
  it('reads config.json afresh and keeps its fields', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const config = {
      countdownServer: 'https://app.countdown.run',
      countdownApi: 'https://api.countdown.run',
      version: 'v1.2.3'
    };
    const fetchMock = serve(Response.json(config));

    await expect(loadRuntimeConfig()).resolves.toEqual(config);

    expect(fetchMock).toHaveBeenCalledWith('/config.json', { cache: 'no-store' });
    expect(runtimeConfig()).toEqual(config);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('drops fields that are not text', async () => {
    serve(Response.json({ countdownApi: 'https://api.countdown.build', countdownServer: 42, extra: 'x' }));

    await expect(loadRuntimeConfig()).resolves.toEqual({ countdownApi: 'https://api.countdown.build' });
  });

  it.each([
    ['a missing file', new Response('Not found', { status: 404 })],
    ['a broken file', new Response('{', { status: 200 })],
    ['no answer', new TypeError('Failed to fetch')]
  ])('starts without countdown-server after %s, and says so', async (_, response) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeConfig({ countdownApi: 'https://api.countdown.build' });
    serve(response);

    await expect(loadRuntimeConfig()).resolves.toEqual({});

    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('/config.json'));
  });
});

describe('appVersion', () => {
  it("is the config's version, or dev without one", () => {
    expect(appVersion()).toBe('dev');
    setRuntimeConfig({ version: 'v1.2.3-beta' });
    expect(appVersion()).toBe('v1.2.3-beta');
    setRuntimeConfig({ version: ' ' });
    expect(appVersion()).toBe('dev');
  });
});
