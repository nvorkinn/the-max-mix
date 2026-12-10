// How the location step draws what countdown-server found: the postcodes near the phone, and the stations and bus
// stops near a postcode, which the server answers as it found them (the contract's NearbyPostcode and
// NearbyStopResult). The names, distances, chips and colours here are the ones the server's own pages drew.
import type { NearbyPostcode, NearbyStopResult, SetupPostcodeAnswer } from 'countdown-api';
import { FALLBACK_LINE_COLOURS, LAMETRO_LINE_COLOURS, LINE_COLOURS } from '../components/dashboard/icons';

type Colours = readonly [background: string, text: string];

/** How many of a bus stop's routes are chips; the rest are counted ("+3"). */
export const MOST_ROUTES = 6;

const KILOMETRE = 1000;
/** What every station's name ends in, which a card leaves out. */
const STATION_SUFFIX = / (?:Underground|DLR|Rail) Station$/;
/** Every Metro Rail station's name ends in it ("7th Street / Metro Center Station"). */
const LAMETRO_SUFFIX = / Station$/;

/** TfL's ids of the lines whose name isn't its id in lower case, by that name (the tablet's colours are by id). */
const TFL_LINE_IDS: Readonly<Record<string, string>> = {
  'elizabeth line': 'elizabeth',
  'hammersmith & city': 'hammersmith-city',
  'waterloo & city': 'waterloo-city'
};

// cspell:ignore BDFM NQRW
/**
 * New York's subway lines' colours by their bullet, as the MTA's GTFS paints its routes (routes.txt), which is where
 * countdown-server took them from: not the shades of the subway's signs, which the tablet's departures are in.
 */
const MTA_TRUNKS: readonly (readonly [bullets: readonly string[], background: string, text: string])[] = [
  [['1', '2', '3'], '#d82233', '#fff'],
  [['4', '5', '6'], '#009952', '#fff'],
  [['7'], '#9a38a1', '#fff'],
  [['A', 'C', 'E'], '#0062cf', '#fff'],
  [['B', 'D', 'F', 'M'], '#eb6800', '#fff'],
  [['G'], '#799534', '#fff'],
  [['J', 'Z'], '#8e5c33', '#fff'],
  [['L', 'S'], '#7c858c', '#fff'],
  [['N', 'Q', 'R', 'W'], '#f6bc26', '#000'],
  [['SIR'], '#08179c', '#fff']
];
/** A line the MTA or LA Metro has no colour for here: their grey. */
const US_FALLBACK_COLOURS: Colours = ['#808183', '#fff'];

/** A table's entry, and nothing an object has of its own accord ("constructor"). */
const entry = (table: Readonly<Record<string, Colours>>, key: string): Colours | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

function mtaColours(bullet: string): Colours {
  const trunk = MTA_TRUNKS.find(([bullets]) => bullets.includes(bullet));
  return trunk ? [trunk[1], trunk[2]] : US_FALLBACK_COLOURS;
}

function tflColours(name: string): Colours {
  const lower = name.toLowerCase();
  return entry(LINE_COLOURS, TFL_LINE_IDS[lower] ?? lower) ?? FALLBACK_LINE_COLOURS;
}

/** A station's line in its colours, as its source paints them: TfL's by the line's name, the others' by its bullet. */
function lineColours(source: NearbyStopResult['source'], line: string): Colours {
  if (source === 'mta') return mtaColours(line);
  if (source === 'lametro') return entry(LAMETRO_LINE_COLOURS, line) ?? US_FALLBACK_COLOURS;
  return tflColours(line);
}

/** A distance as the stops show it: "140 m", or "1.2 km" from a kilometre on. */
export function distanceText(metres: number): string {
  return metres >= KILOMETRE ? `${(metres / KILOMETRE).toFixed(1)} km` : `${Math.round(metres / 10) * 10} m`;
}

/** A station's name without what every station's has ("Kennington Underground Station" is Kennington). */
export function stationName(stop: NearbyStopResult): string {
  const name = stop.name.replace(STATION_SUFFIX, '');
  return stop.source === 'lametro' ? name.replace(LAMETRO_SUFFIX, '') : name;
}

/** Whether a station's lines are letters or numbers in circles, as New York's subway and LA Metro draw theirs. */
export const hasBullets = (stop: NearbyStopResult): boolean => stop.source === 'mta' || stop.source === 'lametro';

/** A station's lines, each a chip in the line's own colours. */
export function lineChips(stop: NearbyStopResult): { name: string; background: string; text: string }[] {
  return stop.lines.map(name => {
    const [background, text] = lineColours(stop.source, name);
    return { name, background, text };
  });
}

/** Whether a bus stop is drawn without London's bus red: LA Metro's, whose letter is the way its buses go ("SB"). */
export const isPlain = (stop: NearbyStopResult): boolean => stop.source === 'lametro';

/** A bus stop's first routes, and how many more there are. */
export function busRoutes(stop: NearbyStopResult): { routes: string[]; more: number } {
  return { routes: stop.lines.slice(0, MOST_ROUTES), more: Math.max(0, stop.lines.length - MOST_ROUTES) };
}

type Stops = Pick<SetupPostcodeAnswer, 'stations' | 'bus_stops'>;

/** Whether any of the stops is LA Metro's, whose terms ask for Metro to be credited as the data's source. */
export const hasLaMetro = ({ stations, bus_stops: busStops }: Stops): boolean =>
  [...stations, ...busStops].some(stop => stop.source === 'lametro');

/** What the stops are times of, for the heading's words: New York's subway, LA's Metro, or London's bus and Tube. */
export function stopsKind(stops: Stops): 'subway' | 'metro' | 'bus' {
  if (stops.stations.some(stop => stop.source === 'mta')) return 'subway';
  return hasLaMetro(stops) ? 'metro' : 'bus';
}

/** By code unit, as the server sorted them: the same order whatever the phone's language. */
function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * The postcodes near the phone as the step offers them: the server's first as the best guess (the nearest, or in the
 * US the ZIP code the phone is in), and the rest in alphabetical order. Null with none.
 */
export function offered(postcodes: readonly NearbyPostcode[]): { best: string; others: string[] } | null {
  const [best, ...rest] = postcodes.map(near => near.postcode);
  return best === undefined ? null : { best, others: rest.toSorted(byCodeUnit) };
}

/** Whether the postcodes near are ZIP codes; undefined with none, which says nothing of where the phone is. */
export const isZipCodes = (postcodes: readonly NearbyPostcode[]): boolean | undefined =>
  postcodes[0] === undefined ? undefined : postcodes[0].country === 'US';

/** Whether the postcode found is a ZIP code. */
export const isZipCode = (answer: Pick<SetupPostcodeAnswer, 'postcode'>): boolean =>
  answer.postcode.country === 'United States';
