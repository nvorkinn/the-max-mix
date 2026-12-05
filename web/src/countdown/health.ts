// The kiosk's health report to countdown-server (POST /api/devices/health, countdown-api's reportHealth), which alerts
// the owner to a kiosk that went offline, missed or failed its nightly update, or restarts in a loop. The Pi's service
// collects its part (GET /health/report, server/src/health-report.ts): its versions, the last nightly update, its
// restarts, Home Assistant, uptime, memory, free disk and the warnings and errors it logged. This adds Spotify's state
// and sends it with the device secret, which stays here. Once the server has taken it, the service drops the events it
// carried (POST /health/report/ack), so a report that did not get through loses none.
//
// It reports a minute after the page starts, and every 15 minutes. The nightly update ends by restarting the kiosk,
// which starts the page again, so a report follows each nightly run. All of it is best effort and silent: a failure
// here logs nothing, or the line would be one more event to report.

import type { KioskHealthReport } from 'countdown-api';
import { reportHealth } from '../../../vendor/countdown-api/src/countdown_api/client';
import type { Client } from '../../../vendor/countdown-api/src/countdown_api/client';
import { getAccessToken, isSignedIn } from '../spotify/auth';
import { KIOSK_SERVICE } from '../utils/kioskService';
import { serverClient } from './config';

/** How long after the page starts the first report goes: the Pi's service and the network have settled by then. */
export const FIRST_REPORT_MS = 60_000;
export const REPORT_MS = 15 * 60_000;

type ConnectionState = KioskHealthReport['connections']['spotify'];

/** What the Pi's service answers: the report but for Spotify's state, and the cursor of the events in it. */
interface PiReport {
  report: Omit<KioskHealthReport, 'connections'> & {
    connections: Omit<KioskHealthReport['connections'], 'spotify'>;
  };
  cursor: number;
}

function isPiReport(value: unknown): value is PiReport {
  if (typeof value !== 'object' || value === null) return false;
  const { report, cursor } = value as Record<string, unknown>;
  if (typeof cursor !== 'number' || typeof report !== 'object' || report === null) return false;
  const { versions, connections, events } = report as Record<string, unknown>;
  return typeof versions === 'object' && typeof connections === 'object' && Array.isArray(events);
}

/** The Pi's part, or null when its service doesn't answer it (not the Pi, or a service from before reports). */
async function readPiReport(): Promise<PiReport | null> {
  try {
    const response = await fetch(`${KIOSK_SERVICE}/health/report`);
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isPiReport(body) ? body : null;
  } catch {
    return null;
  }
}

/**
 * Spotify for the report: off with nobody signed in, connected when the active person's login gives a token,
 * disconnected when it doesn't (revoked, or Spotify out of reach).
 */
export async function spotifyState(): Promise<ConnectionState> {
  if (!isSignedIn()) return 'off';
  try {
    return (await getAccessToken()) ? 'connected' : 'disconnected';
  } catch {
    return 'disconnected';
  }
}

/** Sends one report; true when countdown-server took it, and the Pi's service was told so. */
export async function sendHealthReport(client: Client | null = serverClient()): Promise<boolean> {
  // An unregistered kiosk has no secret to report with; its events wait for registration. A build that mocks the
  // server has nobody to report to.
  if (!client || import.meta.env.VITE_COUNTDOWN_CONFIG === 'mock') return false;
  const pi = await readPiReport();
  if (!pi) return false;
  const report: KioskHealthReport = {
    ...pi.report,
    connections: { ...pi.report.connections, spotify: await spotifyState() }
  };
  try {
    const { response } = await reportHealth(client, report);
    if (!response.ok) return false;
    await fetch(`${KIOSK_SERVICE}/health/report/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cursor: pi.cursor })
    });
    return true;
  } catch {
    return false;
  }
}

/** Reports a minute after the start and then every 15 minutes, one at a time. Returns the function that stops it. */
export function startHealthReports(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;
  const next = (delay: number) => {
    timer = setTimeout(() => {
      void sendHealthReport().then(() => {
        if (!isStopped) next(REPORT_MS);
      });
    }, delay);
  };
  next(FIRST_REPORT_MS);
  return () => {
    isStopped = true;
    clearTimeout(timer);
  };
}
