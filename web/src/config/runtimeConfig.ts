// What differs between a build for the beta channel and one for stable: which countdown-server the app talks to, and
// the release it is. It comes from config.json beside index.html, read once before the app starts, so a promotion from
// beta to stable only swaps that file and the app itself is not built again (.github/workflows/bundle.yml writes it).
// web/public/config.json is the one for `npm run dev`, the preview and e2e: countdown.build, version dev.

/** config.json's fields. Each is optional: a missing or broken file leaves the app without countdown-server. */
export interface RuntimeConfig {
  /** countdown-server's settings site, such as https://app.countdown.build: the kiosk's pairing QR code opens its /pair/add. */
  readonly countdownServer?: string;
  /** countdown-server's screens' API, such as https://api.countdown.build: the kiosk's config and its saves. */
  readonly countdownApi?: string;
  /** The release (v1.2.3, v1.2.3-beta), or dev for anything else. */
  readonly version?: string;
}

const CONFIG_PATH = '/config.json';

let current: RuntimeConfig = {};

/** The config read at start-up (empty until then, and in tests unless they set one). */
export function runtimeConfig(): RuntimeConfig {
  return current;
}

/** Replaces the config: the loader's result, or a test's own. */
export function setRuntimeConfig(config: RuntimeConfig): void {
  current = config;
}

/** Sets one field and keeps the others, for tests. */
export function stubRuntimeConfig<K extends keyof RuntimeConfig>(key: K, value: RuntimeConfig[K]): void {
  current = { ...current, [key]: value };
}

/** Only the string fields, so that a mistyped file can't hand the app something else. */
function parse(value: unknown): RuntimeConfig {
  if (typeof value !== 'object' || value === null) return {};
  const record = value as Record<string, unknown>;
  const text = (key: keyof RuntimeConfig) => (typeof record[key] === 'string' ? { [key]: record[key] } : {});
  return { ...text('countdownServer'), ...text('countdownApi'), ...text('version') };
}

/**
 * Reads config.json, always afresh (it changes with each release while the app's other files keep their names). The
 * app starts anyway when it can't: without countdown-server, as a build that named none did.
 */
export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  try {
    const response = await fetch(CONFIG_PATH, { cache: 'no-store' });
    current = response.ok ? parse(await response.json()) : {};
  } catch {
    current = {};
  }
  if (!current.countdownApi) console.error(`${CONFIG_PATH} names no countdown-server API; the app runs without it.`);
  return current;
}

/** The version shown in the settings and the debug console. */
export function appVersion(): string {
  return current.version?.trim() || 'dev';
}
