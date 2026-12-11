// The Bikes tab's map, drawn like a toy town (design B of the "Max Mix bike share" canvas): a cream ground, chunky white
// roads with a sand edge, green parks, blue water and few labels. Hand-written over the layers of Protomaps' basemap
// (schema version 4: earth, landuse, water, roads, pois), which countdown-server cuts round each kiosk's position. Its
// one font's glyphs are the app's own (web/public/map/fonts), so the map asks nothing of anyone but our servers.

import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

/** The one font the labels are set in, whose glyphs web/public/map/fonts has for Latin scripts. */
export const MAP_FONT = 'Noto Sans Medium';
/** The source the layers read: the kiosk's map extract, as a PMTiles archive. */
const SOURCE = 'protomaps';

const GROUND = '#f2ead6';
const PARK = '#bfe0a8';
const WATER = '#9fd3ee';
const ROAD = '#fffaf0';
const ROAD_EDGE = '#e0d2b0';
const ROAD_LABEL = '#8b7a58';
const PARK_LABEL = '#4f7d3c';
const WATER_LABEL = '#4a8db3';

/** The landuse kinds drawn green: parks and anything else you could sit on the grass in. */
const GREEN = [
  'park',
  'garden',
  'grass',
  'playground',
  'recreation_ground',
  'dog_park',
  'cemetery',
  'golf_course',
  'forest',
  'wood',
  'meadow',
  'nature_reserve',
  'national_park'
];

const kindIn = (kinds: readonly string[]): ExpressionSpecification => ['in', ['get', 'kind'], ['literal', kinds]];
const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const isArea: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const isPoint: ExpressionSpecification = ['==', ['geometry-type'], 'Point'];
/** A road's width by zoom, from `atFifteen` pixels at 15 to twice that at 17. */
const roadWidth = (atFifteen: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  13,
  atFifteen / 4,
  15,
  atFifteen,
  17,
  atFifteen * 4
];
const MAJOR = ['highway', 'major_road'];
const MINOR = ['minor_road'];

/** A label in the map's one font, in capitals, with a halo of the ground under it. */
const label = (colour: string, size: number) => ({
  layout: {
    'text-field': ['get', 'name'] as ExpressionSpecification,
    'text-font': [MAP_FONT],
    'text-size': size,
    'text-transform': 'uppercase' as const,
    'text-letter-spacing': 0.06,
    'text-max-width': 8
  },
  paint: { 'text-color': colour, 'text-halo-color': GROUND, 'text-halo-width': 1.5 }
});

const LAYERS: LayerSpecification[] = [
  { id: 'ground', type: 'background', paint: { 'background-color': GROUND } },
  { id: 'earth', type: 'fill', source: SOURCE, 'source-layer': 'earth', paint: { 'fill-color': GROUND } },
  {
    id: 'parks',
    type: 'fill',
    source: SOURCE,
    'source-layer': 'landuse',
    filter: kindIn(GREEN),
    paint: { 'fill-color': PARK }
  },
  {
    id: 'water',
    type: 'fill',
    source: SOURCE,
    'source-layer': 'water',
    filter: isArea,
    paint: { 'fill-color': WATER }
  },
  {
    id: 'rivers',
    type: 'line',
    source: SOURCE,
    'source-layer': 'water',
    filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': WATER, 'line-width': roadWidth(6) }
  },
  {
    id: 'paths',
    type: 'line',
    source: SOURCE,
    'source-layer': 'roads',
    filter: ['all', isLine, kindIn(['path'])],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ROAD, 'line-width': roadWidth(2), 'line-opacity': 0.8 }
  },
  ...(
    [
      ['minor', MINOR, 9],
      ['major', MAJOR, 14]
    ] as const
  ).flatMap(([name, kinds, width]): LayerSpecification[] => [
    {
      id: `${name}-road-edges`,
      type: 'line',
      source: SOURCE,
      'source-layer': 'roads',
      filter: ['all', isLine, kindIn(kinds)],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ROAD_EDGE, 'line-width': roadWidth(width + 4) }
    },
    {
      id: `${name}-roads`,
      type: 'line',
      source: SOURCE,
      'source-layer': 'roads',
      filter: ['all', isLine, kindIn(kinds)],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ROAD, 'line-width': roadWidth(width) }
    }
  ]),
  {
    id: 'road-names',
    type: 'symbol',
    source: SOURCE,
    'source-layer': 'roads',
    filter: ['all', isLine, kindIn([...MAJOR, ...MINOR]), ['has', 'name']],
    minzoom: 15,
    ...label(ROAD_LABEL, 12),
    layout: { ...label(ROAD_LABEL, 12).layout, 'symbol-placement': 'line' }
  },
  {
    id: 'park-names',
    type: 'symbol',
    source: SOURCE,
    'source-layer': 'pois',
    filter: ['all', isPoint, kindIn(GREEN), ['has', 'name'], ['>=', ['zoom'], ['coalesce', ['get', 'min_zoom'], 0]]],
    ...label(PARK_LABEL, 13)
  },
  {
    id: 'water-names',
    type: 'symbol',
    source: SOURCE,
    'source-layer': 'water',
    filter: ['all', isPoint, ['has', 'name']],
    ...label(WATER_LABEL, 13)
  }
];

/**
 * The toy-town style over the map extract at `tiles` (read through MapLibre's pmtiles protocol), with its glyphs from
 * `glyphs`, a URL template with {fontstack} and {range}.
 */
export function toyMapStyle(tiles: string, glyphs: string): StyleSpecification {
  return {
    version: 8,
    glyphs,
    sources: {
      [SOURCE]: {
        type: 'vector',
        url: `pmtiles://${tiles}`,
        attribution: '<a href="https://protomaps.com">Protomaps</a> © OpenStreetMap'
      }
    },
    layers: LAYERS
  };
}

/** Each font's glyphs, a file per range of code points: MapLibre fills in {fontstack} and {range} itself. */
const GLYPH_FILES = '{fontstack}/{range}.pbf';

/** Where the app serves its glyphs, as the template the style names them by. */
export function glyphsUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}map/fonts/${GLYPH_FILES}`;
}
