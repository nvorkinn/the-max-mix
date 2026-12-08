import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubRuntimeConfig } from '../config/runtimeConfig';
import { countdownApi, countdownServer } from './server';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('countdownServer', () => {
  it("is the config's settings site origin", () => {
    stubRuntimeConfig('countdownServer', 'https://app.countdown.build/');
    expect(countdownServer()).toBe('https://app.countdown.build');
  });

  it('is null when the config names no server, or one that is not an origin', () => {
    stubRuntimeConfig('countdownServer', '');
    expect(countdownServer()).toBeNull();
    stubRuntimeConfig('countdownServer', 'countdown.build');
    expect(countdownServer()).toBeNull();
  });
});

describe('countdownApi', () => {
  it("is the config's API origin, apart from the settings site's", () => {
    stubRuntimeConfig('countdownServer', 'https://app.countdown.build');
    stubRuntimeConfig('countdownApi', 'https://api.countdown.build/');
    expect(countdownApi()).toBe('https://api.countdown.build');
  });

  it('is null when the config names no API, or one that is not an https origin', () => {
    stubRuntimeConfig('countdownApi', '');
    expect(countdownApi()).toBeNull();
    stubRuntimeConfig('countdownApi', 'wss://api.countdown.build');
    expect(countdownApi()).toBeNull();
  });
});
