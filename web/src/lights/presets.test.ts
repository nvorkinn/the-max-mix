import { describe, expect, it } from 'vitest';
import { COLOUR_PRESETS, colourCss, isSameColour } from './presets';

describe('COLOUR_PRESETS', () => {
  it("are the Tapo app's seven, warm white first", () => {
    expect(COLOUR_PRESETS).toHaveLength(7);
    expect(COLOUR_PRESETS[0]?.colour).toEqual({ kelvin: 2700 });
  });
});

describe('isSameColour', () => {
  it('takes a colour a bulb has rounded as the one sent', () => {
    expect(isSameColour({ hue: 238, saturation: 98 }, { hue: 240, saturation: 100 })).toBe(true);
    expect(isSameColour({ hue: 358, saturation: 100 }, { hue: 0, saturation: 100 })).toBe(true);
    expect(isSameColour({ kelvin: 2702 }, { kelvin: 2700 })).toBe(true);
  });

  it('tells colours and whites apart', () => {
    expect(isSameColour({ hue: 120, saturation: 100 }, { hue: 240, saturation: 100 })).toBe(false);
    expect(isSameColour({ kelvin: 2700 }, { hue: 0, saturation: 100 })).toBe(false);
    expect(isSameColour({ kelvin: 4000 }, { kelvin: 2700 })).toBe(false);
    expect(isSameColour(null, { kelvin: 2700 })).toBe(false);
  });
});

describe('colourCss', () => {
  it('shows a hue at half lightness, and a white as its warm colour', () => {
    expect(colourCss({ hue: 240, saturation: 100 })).toBe('hsl(240 100% 50%)');
    expect(colourCss({ kelvin: 2700 })).toMatch(/^rgb\(255 \d+ \d+\)$/);
    expect(colourCss({ kelvin: 6500 })).toMatch(/^rgb\(255 \d+ \d+\)$/);
  });
});
