import { describe, expect, it } from 'vitest';
import { bikesZoom, MAX_ZOOM, MIN_ZOOM, projector, SHOWN_METRES } from './camera';
import { metresFrom } from './nearby';

const OSLO = { latitude: 59.9227, longitude: 10.7586 };
const MIDTOWN = { latitude: 40.758, longitude: -73.9855 };
/** The tablet's 1280×800, with the panel's 408 pixels on the left and the tab bar's 64 on top left clear. */
const VIEW = { width: 1280, height: 800, left: 408, top: 64 };
const HALF_HEIGHT = (VIEW.height - VIEW.top) / 2;

describe("the Bikes tab's camera", () => {
  it('puts home in the middle of the space the panel and the tab bar leave', () => {
    for (const home of [OSLO, MIDTOWN]) {
      const project = projector(home, bikesZoom(home.latitude, HALF_HEIGHT), VIEW);
      expect(project(home)).toEqual({ x: 408 + (1280 - 408) / 2, y: 64 + HALF_HEIGHT });
    }
  });

  it('zooms so that the walk shown either way of home fills the space above and below it', () => {
    for (const home of [OSLO, MIDTOWN]) {
      const project = projector(home, bikesZoom(home.latitude, HALF_HEIGHT), VIEW);
      const north = { latitude: home.latitude + SHOWN_METRES / 110_574, longitude: home.longitude };
      expect(project(home).y - project(north).y).toBeCloseTo(HALF_HEIGHT, -1);
      // East is to the right and as many pixels a metre as north.
      const east = { latitude: home.latitude, longitude: home.longitude + 0.002 };
      const metres = metresFrom(home, east.latitude, east.longitude).east;
      expect((project(east).x - project(home).x) / metres).toBeCloseTo(HALF_HEIGHT / SHOWN_METRES, 2);
    }
  });

  it('keeps the zoom within what the map extract has', () => {
    expect(bikesZoom(0, 10)).toBe(MIN_ZOOM);
    expect(bikesZoom(70, 100_000)).toBe(MAX_ZOOM);
  });
});
