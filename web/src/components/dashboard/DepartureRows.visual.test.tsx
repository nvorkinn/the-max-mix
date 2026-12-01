// cspell:ignore GZZLUKNG GZZLUKSX
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DASHBOARD_NOW } from '../../../../e2e/fake-countdown';
import { departuresIn, OwnedDashboard } from '../../test/visualDashboard';

// Overnight, with the Tube shut, a station's board shows the first trains from the timetable: each as its clock time,
// dimmed, where a live one counts down its minutes. A line TfL is predicting again shows only its predictions.

/** Two stations read at DASHBOARD_NOW: one with only the timetable's first trains, one where the Victoria line is live. */
function firstTrains() {
  const at = (minutes: number) => new Date(DASHBOARD_NOW.getTime() + minutes * 60_000).toISOString();
  const departure = (line: string, destination: string, minutes: number, isScheduled: boolean) => ({
    vehicle_id: isScheduled ? null : `${line}-${minutes}`,
    line,
    destination,
    expected_at: at(minutes),
    platform: isScheduled ? null : 'Southbound - Platform 5',
    mode: null,
    scheduled: isScheduled
  });
  const stop = (id: string, name: string, departures: object[]) => ({
    source: 'tfl',
    id,
    departures: {
      fetched_at: DASHBOARD_NOW.toISOString(),
      stop_id: id,
      name,
      mode: 'tube',
      stop_letter: null,
      modes: [],
      departures
    }
  });
  return {
    stops: [
      stop('940GZZLUKNG', 'Kennington Underground Station', [
        departure('Northern', 'High Barnet', 96, true),
        departure('Northern', 'Edgware', 98, true),
        departure('Northern', 'Battersea Power Station', 102, true),
        departure('Northern', 'Morden', 102, true)
      ]),
      stop('940GZZLUKSX', "King's Cross St. Pancras Underground Station", [
        departure('Victoria', 'Brixton', 4, false),
        departure('Circle', 'Aldgate', 62, true),
        departure('Victoria', 'Brixton', 9, false),
        departure('Piccadilly', 'Heathrow T5', 75, true)
      ])
    ]
  };
}

describe('DepartureRows', () => {
  it("shows timetabled first trains as their clock time, dimmer than a live one's minutes", async () => {
    const screen = await render(<OwnedDashboard feed={{ arrivals: firstTrains }} />);
    const kennington = screen.getByRole('region', { name: 'TfL Kennington' });
    await expect.element(kennington.getByRole('listitem')).toHaveLength(4);
    const scheduled = [...kennington.element().querySelectorAll('.dashboard-mins.scheduled')];
    expect(scheduled.map(time => time.textContent)).toEqual(['10:56', '10:58', '11:02', '11:02']);
    expect(kennington.getByText('min', { exact: true }).query()).toBeNull();
    const kingsCross = screen.getByRole('region', { name: "TfL King's Cross St. Pancras" }).element();
    const live = [...kingsCross.querySelectorAll('.dashboard-mins:not(.scheduled)')];
    expect(live.map(time => time.textContent)).toEqual(['4min', '9min']);
    expect(kingsCross.querySelectorAll('.dashboard-mins.scheduled')).toHaveLength(2);
    // Dimmer than a live time.
    const colour = (element: Element | undefined) => (element ? getComputedStyle(element).color : null);
    expect(colour(scheduled[0])).not.toBe(colour(live[1]));
    await expect.element(departuresIn(screen.container)).toMatchScreenshot('boards-first-trains');
  });
});
