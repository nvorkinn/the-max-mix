// The kiosk's health report to countdown-server (POST /api/devices/health, countdown-api's reportHealth): a ping with
// the version it runs, and a failed nightly update's journal lines, which the server forwards to VictoriaLogs. The Pi's
// service makes the report (GET /health/report, server/src/health-report.ts); this sends it with the device secret,
// which stays here. Once the server has taken a report with a failure, the service is told (POST /health/report/ack),
// so the failure goes once.
//
// It reports a minute after the page starts, and every 15 minutes. The nightly update ends by restarting the kiosk,
// which starts the page again, so a report follows each nightly run. All of it is best effort and silent.

import type { KioskHealthReport } from 'countdown-api';
import { reportHealth } from '../../../vendor/countdown-api/src/countdown_api/client';
import type { Client } from '../../../vendor/countdown-api/src/countdown_api/client';
import { KIOSK_SERVICE } from '../utils/kioskService';
import { serverClient } from './config';

/** How long after the page starts the first report goes: the Pi's service and the network have settled by then. */
export const FIRST_REPORT_MS = 60_000;
export const REPORT_MS = 15 * 60_000;

function isReport(value: unknown): value is KioskHealthReport {
  if (typeof value !== 'object' || value === null) return false;
  const { version, update_failure: failure } = value as Record<string, unknown>;
  return typeof version === 'string' && typeof failure === 'object';
}

/** The Pi's report, or null when its service doesn't answer it (not the Pi, or a service from before reports). */
async function readReport(): Promise<KioskHealthReport | null> {
  try {
    const response = await fetch(`${KIOSK_SERVICE}/health/report`);
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isReport(body) ? body : null;
  } catch {
    return null;
  }
}

/** Sends one report; true when countdown-server took it (and the Pi's service was told of a failure it carried). */
export async function sendHealthReport(client: Client | null = serverClient()): Promise<boolean> {
  // An unregistered kiosk has no secret to report with. A build that mocks the server has nobody to report to.
  if (!client || import.meta.env.VITE_COUNTDOWN_CONFIG === 'mock') return false;
  const report = await readReport();
  if (!report) return false;
  try {
    const { response } = await reportHealth(client, report);
    if (!response.ok) return false;
    if (report.update_failure) {
      await fetch(`${KIOSK_SERVICE}/health/report/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ at: report.update_failure.at })
      });
    }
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
