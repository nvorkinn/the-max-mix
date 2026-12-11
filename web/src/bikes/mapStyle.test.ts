// cspell:ignore Grünerløkka's
import { existsSync } from 'node:fs';
import path from 'node:path';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { MAP_FONT, toyMapStyle } from './mapStyle';

const style = toyMapStyle(
  'https://api.countdown.build/map.pmtiles',
  'https://kiosk.local/map/fonts/{fontstack}/{range}.pbf'
);
/** The source layers of Protomaps' basemap, schema version 4. */
const PROTOMAPS_V4 = new Set([
  'boundaries',
  'buildings',
  'earth',
  'landcover',
  'landuse',
  'places',
  'pois',
  'roads',
  'transit',
  'water'
]);

describe("the Bikes tab's map style", () => {
  it("reads the kiosk's map extract through the pmtiles protocol, and only that", () => {
    expect(Object.keys(style.sources)).toEqual(['protomaps']);
    expect(style.sources['protomaps']).toMatchObject({
      type: 'vector',
      url: 'pmtiles://https://api.countdown.build/map.pmtiles'
    });
  });

  it('is a style MapLibre accepts, every filter and expression in it', () => {
    expect(validateStyleMin(style).map(error => error.message)).toEqual([]);
  });

  it("draws only Protomaps' layers", () => {
    const used = style.layers.map(layer => ('source-layer' in layer ? layer['source-layer'] : 'none'));
    expect(used.filter(name => name !== 'none').length).toBeGreaterThan(0);
    expect(used.filter(name => name !== 'none' && !PROTOMAPS_V4.has(name))).toEqual([]);
  });

  it('sets every label in the one font whose glyphs the app has, for the Latin ranges a map here needs', () => {
    const symbols = style.layers.filter(layer => layer.type === 'symbol');
    expect(symbols.length).toBeGreaterThan(0);
    expect(symbols.map(layer => layer.layout?.['text-font'])).toEqual(symbols.map(() => [MAP_FONT]));
    // Latin (Grünerløkka's ø, ü), Latin Extended-A, and punctuation (– ’).
    const missing = ['0-255', '256-511', '8192-8447'].filter(
      range => !existsSync(path.resolve('web/public/map/fonts', MAP_FONT, `${range}.pbf`))
    );
    expect(missing).toEqual([]);
    expect(style.glyphs).toBe('https://kiosk.local/map/fonts/{fontstack}/{range}.pbf');
  });
});
