// cspell:ignore Olaf Ryes
import { describe, expect, it } from 'vitest';
import { homeStem } from './pins';

const HOME = { x: 640, y: 432 };

describe('homeStem', () => {
  it('stands home as short as a station while nothing is in its way', () => {
    expect(homeStem(HOME, [])).toBe(0);
    expect(homeStem(HOME, [{ x: 400, y: 300, ebikes: 3 }])).toBe(0);
    // Beside it, a bubble's width and more away.
    expect(homeStem(HOME, [{ x: 640 + 66, y: 432, ebikes: 0 }])).toBe(0);
  });

  it("stretches just past a station's bubble by the door, its top and a gap", () => {
    // Oslo's Olaf Ryes plass, some 25 pixels west: its bubble's top is 58 above its point, the gap 6.
    expect(homeStem(HOME, [{ x: 615, y: 438, ebikes: 0 }])).toBe(432 - 12 - (438 - 58 - 6));
  });

  it("clears a station's e-bike badge, which stands above and to the right of its bubble", () => {
    const station = { x: 600, y: 432 };
    expect(homeStem(HOME, [{ ...station, ebikes: 0 }])).toBe(52);
    expect(homeStem(HOME, [{ ...station, ebikes: 2 }])).toBe(66);
    // A station off to the left: only its badge, out to its right, reaches under home.
    expect(homeStem(HOME, [{ x: 640 - 70, y: 432, ebikes: 1 }])).toBe(66);
    expect(homeStem(HOME, [{ x: 640 - 70, y: 432, ebikes: 0 }])).toBe(0);
  });

  it('keeps stretching past a station higher up that the first lift brings it against', () => {
    const stations = [
      { x: 640, y: 440, ebikes: 0 },
      { x: 660, y: 380, ebikes: 0 }
    ];
    expect(homeStem(HOME, stations)).toBe(432 - 12 - (380 - 58 - 6));
  });

  it('stretches no further than its most', () => {
    const tower = Array.from({ length: 10 }, (_, index) => ({ x: 640, y: 440 - index * 50, ebikes: 0 }));
    expect(homeStem(HOME, tower)).toBe(160);
  });
});
