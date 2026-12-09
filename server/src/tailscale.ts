// What Tailscale says of itself (`tailscale status --json`), for the helper that joins the tailnet
// (kiosk-tailscale-join.ts, as root) and for the debug console's row (kiosk-server's GET /tailscale/status).
import type { Run } from './run-command.ts';

const TAILSCALE = '/usr/bin/tailscale';
const SYSTEMCTL = '/usr/bin/systemctl';

/** `tailscale status --json`'s BackendState, or null when it has none. */
export function parseBackendState(stdout: string): string | null {
  try {
    const state = (JSON.parse(stdout) as { BackendState?: unknown } | null)?.BackendState;
    return typeof state === 'string' && state !== '' ? state : null;
  } catch {
    return null;
  }
}

/** Tailscale's BackendState now; null when the command failed (tailscaled is off, or would not say). */
export async function backendState(run: Run): Promise<string | null> {
  const result = await run([TAILSCALE, 'status', '--json']);
  // `tailscale status` exits with 1 while logged out or stopped, and still prints the JSON.
  return parseBackendState(result.stdout);
}

/** What the debug console shows: "waiting" is a node that joined and waits for its approval in the admin console. */
export type TailscaleState = 'off' | 'not-joined' | 'waiting' | 'joined' | 'unknown';

const STATES: Record<string, TailscaleState> = {
  NeedsLogin: 'not-joined',
  NeedsMachineAuth: 'waiting',
  Running: 'joined'
};

/**
 * The state for GET /tailscale/status: "off" when tailscaled does not run (KIOSK_TAILSCALE=off), "unknown" when it
 * runs but the status could not be read, or is one in between (Starting, NoState, Stopped after `tailscale down`).
 */
export async function tailscaleState(run: Run): Promise<TailscaleState> {
  const active = await run([SYSTEMCTL, 'is-active', 'tailscaled.service']);
  // 127: no systemctl to ask (not a Pi), which says nothing of Tailscale.
  if (active.code === 127 || active.code === 124) return 'unknown';
  if (active.stdout.trim() !== 'active') return 'off';
  const state = await backendState(run);
  return (state === null ? undefined : STATES[state]) ?? 'unknown';
}
