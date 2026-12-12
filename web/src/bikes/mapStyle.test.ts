// cspell:ignore Grünerløkka's
import { existsSync } from 'node:fs';
import path from 'node:path';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { FilterSpecification } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { defined } from '../test/defined';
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

/** The ids of the layers that draw a road with these properties, at zoom 16. */
function drawnBy(properties: Record<string, unknown>): string[] {
  return style.layers
    .filter((layer, index) => {
      if (!('source-layer' in layer) || layer['source-layer'] !== 'roads') return false;
      const filter = 'filter' in layer ? (layer.filter as FilterSpecification | undefined) : undefined;
      return featureFilter(filter, `layers[${index}].filter`).filter({ zoom: 16 }, { type: 2, properties });
    })
    .map(layer => layer.id);
}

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

  it('draws the streets, and no paths, service roads or tunnels', () => {
    expect(drawnBy({ kind: 'major_road', kind_detail: 'primary' })).toEqual(['major-roads-edges', 'major-roads']);
    expect(drawnBy({ kind: 'minor_road', kind_detail: 'residential' })).toEqual(['minor-roads-edges', 'minor-roads']);
    expect(drawnBy({ kind: 'other', kind_detail: 'living_street' })).toEqual(['minor-roads-edges', 'minor-roads']);
    expect(drawnBy({ kind: 'minor_road', kind_detail: 'service' })).toEqual([]);
    expect(drawnBy({ kind: 'path', kind_detail: 'footway' })).toEqual([]);
    expect(drawnBy({ kind: 'major_road', kind_detail: 'primary', is_tunnel: true })).toEqual([]);
  });

  it('names the parks, the water and the streets it draws, the big roads first and the streets kept apart', () => {
    const named = style.layers.filter(layer => layer.type === 'symbol').map(layer => layer['source-layer']);
    expect(named).toEqual(['roads', 'pois', 'water']);
    const streets = defined(style.layers.find(layer => layer.id === 'street-names'));
    const filter = featureFilter('filter' in streets ? streets.filter : undefined, 'street-names.filter');
    const names = (properties: Record<string, unknown>) =>
      filter.filter({ zoom: 16 }, { type: 2, properties: { name: '9th Avenue', ...properties } });
    expect(names({ kind: 'major_road', kind_detail: 'primary' })).toBe(true);
    expect(names({ kind: 'minor_road', kind_detail: 'residential' })).toBe(true);
    expect(names({ kind: 'minor_road', kind_detail: 'service' })).toBe(false);
    expect(names({ kind: 'path', kind_detail: 'footway' })).toBe(false);
    expect(names({ kind: 'major_road', kind_detail: 'primary', is_tunnel: true })).toBe(false);
    expect(streets.type === 'symbol' && streets.layout?.['symbol-placement']).toBe('line');
  });
});
