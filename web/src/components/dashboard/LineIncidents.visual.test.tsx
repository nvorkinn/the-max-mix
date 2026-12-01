// cspell:ignore Jernbanetorget Majorstuen Kjelsås Rikshospitalet Snarøya Ljabru Furulund Lilleaker Thune
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DASHBOARD_NOW } from '../../../../e2e/fake-countdown';
import { OwnedDashboard } from '../../test/visualDashboard';

// A kiosk with Norwegian stops lists, where a London one has the Tube's status, what's wrong on the lines serving them:
// each incident in the operator's words under its lines' Ruter route boxes, its text clamped to two lines.

const at = (minutes: number) => new Date(DASHBOARD_NOW.getTime() + minutes * 60_000).toISOString();

/** A departure from an Oslo stop, `minutes` from DASHBOARD_NOW. */
const departure = (line: string, destination: string, minutes: number, mode: string, platform: string) => ({
  vehicle_id: null,
  line,
  destination,
  expected_at: at(minutes),
  platform,
  mode,
  scheduled: false
});
/** An Oslo stop and its departures, as countdown-server's getArrivals answers it. */
const stop = (id: string, name: string, modes: string[], departures: object[]) => ({
  source: 'entur',
  id,
  departures: {
    fetched_at: DASHBOARD_NOW.toISOString(),
    stop_id: id,
    name,
    mode: modes[0],
    stop_letter: null,
    modes,
    departures
  }
});

/** Two Oslo stops, served by trams and buses, read at DASHBOARD_NOW. */
function osloStops() {
  return {
    stops: [
      stop(
        'NSR:StopPlace:58381',
        'Majorstuen',
        ['metro', 'tram'],
        [
          departure('19', 'Ljabru', 3, 'tram', 'C'),
          departure('12', 'Kjelsås', 6, 'tram', 'C'),
          departure('19', 'Ljabru', 11, 'tram', 'C')
        ]
      ),
      stop(
        'NSR:StopPlace:58366',
        'Jernbanetorget',
        ['tram', 'bus'],
        [
          departure('17', 'Rikshospitalet', 2, 'tram', 'E'),
          departure('18', 'Rikshospitalet', 7, 'tram', 'E'),
          departure('31', 'Snarøya', 9, 'bus', 'K')
        ]
      )
    ]
  };
}

const situation = (text: string, reportType = 'incident') => ({
  id: `RUT:SituationNumber:${text}`,
  summary: [{ value: text, language: 'en' }],
  validityPeriod: { startTime: at(-600), endTime: at(600) },
  severity: 'normal',
  reportType
});
const line = (code: string, mode: string, situations: object[]) => ({
  id: `RUT:Line:${code}`,
  publicCode: code,
  transportMode: mode,
  situations
});
const stored = (stopId: string, lines: object[]) => ({
  stop_id: stopId,
  situations: {
    fetched_at: DASHBOARD_NOW.toISOString(),
    stop_id: stopId,
    data: { stopPlace: { name: stopId, situations: [], quays: [{ lines }], estimatedCalls: [] } }
  }
});

/** 19 November 2026's: the T-bane closed for four days (Ruter says so once per line), tram 13 a bus, bus 74 delayed. */
function incidents() {
  const closed = (code: string) => line(code, 'metro', [situation('The Metro will be closed from November 19.–22.')]);
  return [
    stored('NSR:StopPlace:58381', [
      ...['1', '2', '3', '4', '5'].map(code => closed(code)),
      line('13', 'tram', [
        situation('Line 13: Tram replacement bus running directly between Thune and Furulund-Lilleaker')
      ]),
      line('19', 'tram', [situation('Real time updates not working', 'general')])
    ]),
    stored('NSR:StopPlace:58366', [
      ...['1', '2'].map(code => closed(code)),
      line('74', 'bus', [situation('Delays on line 74')])
    ])
  ];
}

describe('LineIncidents', () => {
  it("lists what's wrong at the Norwegian stops under its lines, each text clamped inside its row", async () => {
    const screen = await render(<OwnedDashboard feed={{ none: true, arrivals: osloStops, enturStops: incidents }} />);
    const panel = screen.getByRole('region', { name: 'Disruptions' });
    await expect.element(panel.getByRole('listitem')).toHaveLength(3);
    const closure = panel.getByRole('listitem').filter({ hasText: 'The Metro will be closed' });
    expect(closure.element().querySelectorAll('.dashboard-incident-route')).toHaveLength(5);
    expect(screen.getByRole('region', { name: 'Tube status' }).query()).toBeNull();

    // Every incident's text inside its row, clamped to two lines rather than spilling into the next row or squeezing its
    // lines' route boxes, which stay whole above it.
    for (const row of panel.getByRole('listitem').elements()) {
      const { top, bottom, right } = row.getBoundingClientRect();
      const element = row.querySelector('.dashboard-incident-text');
      if (!element) throw new Error('no incident text');
      const text = element.getBoundingClientRect();
      expect(text.top).toBeGreaterThanOrEqual(top - 1);
      expect(text.bottom).toBeLessThanOrEqual(bottom + 1);
      expect(text.height).toBeLessThanOrEqual(2 * Number(getComputedStyle(element).lineHeight.replace(/px$/, '')) + 1);
      const lines = row.querySelector('.dashboard-incident-lines')?.getBoundingClientRect();
      for (const route of row.querySelectorAll('.dashboard-incident-route')) {
        const box = route.getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual((lines?.top ?? top) - 1);
        expect(box.bottom).toBeLessThanOrEqual(Math.min(lines?.bottom ?? bottom, text.top) + 1);
        expect(box.right).toBeLessThanOrEqual(right + 1);
      }
    }
    await expect.element(panel).toMatchScreenshot('line-incidents');
  });
});
