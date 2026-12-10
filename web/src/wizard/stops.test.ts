import { describe, expect, it } from 'vitest';
import type { NearbyStopResult } from 'countdown-api';
import { FALLBACK_LINE_COLOURS, LAMETRO_LINE_COLOURS, MTA_LINE_COLOURS } from '../components/dashboard/icons';
import {
  LONDON_STOPS,
  LOS_ANGELES_STOPS,
  NEW_YORK_STOPS,
  POSTCODES_NEAR,
  SAVED_AT_ONCE
} from '../../../e2e/fake-wizard';
import {
  busRoutes,
  distanceText,
  hasBullets,
  hasLaMetro,
  isPlain,
  isZipCode,
  isZipCodes,
  lineChips,
  MOST_ROUTES,
  offered,
  stationName,
  stopsKind
} from './stops';

/** The contract's stop with that name, from its example answers. */
function stop(name: string): NearbyStopResult {
  const found = [LONDON_STOPS, NEW_YORK_STOPS, LOS_ANGELES_STOPS]
    .flatMap(answer => [...answer.stations, ...answer.bus_stops])
    .find(candidate => candidate.name.startsWith(name));
  if (!found) throw new Error(`No stop named ${name} in setup_wizard.json`);
  return found;
}

/** A Tube station with these lines, or another source's. */
const station = (lines: string[], source: NearbyStopResult['source'] = 'tfl', name = 'Bank Underground Station') => ({
  ...stop('Kennington'),
  name,
  source,
  lines
});

/** A line's chip at a station of `source`: its background and text. */
const colours = (line: string, source: NearbyStopResult['source'] = 'tfl') =>
  lineChips(station([line], source)).map(chip => [chip.background, chip.text])[0];

describe("a station's name", () => {
  it('leaves out what every station ends in', () => {
    expect(stationName(stop('Kennington'))).toBe('Kennington');
    expect(stationName(stop('Elephant'))).toBe('Elephant & Castle');
    expect(stationName(station([], 'tfl', 'Canary Wharf DLR Station'))).toBe('Canary Wharf');
    expect(stationName(station([], 'tfl', 'Peckham Rye Rail Station'))).toBe('Peckham Rye');
    // Only at the end, and only those.
    expect(stationName(station([], 'tfl', 'Rail Station Road'))).toBe('Rail Station Road');
    expect(stationName(station([], 'tfl', 'Victoria Coach Station'))).toBe('Victoria Coach Station');
    expect(stationName(stop('Times Sq'))).toBe('Times Sq-42 St');
  });

  it("leaves out an LA Metro station's Station, and no one else's", () => {
    expect(stop('7th Street').name).toBe('7th Street / Metro Center Station');
    expect(stationName(stop('7th Street'))).toBe('7th Street / Metro Center');
    expect(stationName(station([], 'mta', 'Union Station'))).toBe('Union Station');
  });
});

describe('a distance', () => {
  it('is in tens of metres below a kilometre', () => {
    expect(distanceText(136)).toBe('140 m');
    expect(distanceText(180)).toBe('180 m');
    expect(distanceText(4)).toBe('0 m');
    expect(distanceText(86.4)).toBe('90 m');
    expect(distanceText(999)).toBe('1000 m');
  });

  it('is in kilometres to one decimal from a kilometre on', () => {
    expect(distanceText(1000)).toBe('1.0 km');
    expect(distanceText(1062)).toBe('1.1 km');
    expect(distanceText(1198)).toBe('1.2 km');
    expect(distanceText(12_340.5)).toBe('12.3 km');
  });
});

describe("a station's lines", () => {
  it("are named chips in TfL's colours, by the line's name in any case", () => {
    expect(hasBullets(stop('Elephant'))).toBe(false);
    expect(lineChips(stop('Elephant'))).toEqual([
      { name: 'Bakerloo', background: '#a45a2a', text: '#fff' },
      { name: 'Northern', background: '#111', text: '#fff' }
    ]);
    expect(colours('CENTRAL')).toEqual(['#e32017', '#fff']);
  });

  it.each([
    ['Bakerloo', '#a45a2a', '#fff'],
    ['Central', '#e32017', '#fff'],
    ['Circle', '#ffd300', '#000'],
    ['District', '#00782a', '#fff'],
    ['DLR', '#00a4a7', '#fff'],
    ['Elizabeth line', '#6950a1', '#fff'],
    ['Hammersmith & City', '#f3a9bb', '#000'],
    ['Jubilee', '#a0a5a9', '#000'],
    ['Metropolitan', '#9b0056', '#fff'],
    ['Northern', '#111', '#fff'],
    ['Piccadilly', '#003688', '#fff'],
    ['Victoria', '#0098d4', '#fff'],
    ['Waterloo & City', '#95cdba', '#000'],
    ['Liberty', '#ee7c0e', '#fff'],
    ['Lioness', '#ee7c0e', '#fff'],
    ['Mildmay', '#ee7c0e', '#fff'],
    ['Suffragette', '#ee7c0e', '#fff'],
    ['Weaver', '#ee7c0e', '#fff'],
    ['Windrush', '#ee7c0e', '#fff']
  ])("draws TfL's %s in %s with %s text", (line, background, text) => {
    expect(colours(line)).toEqual([background, text]);
  });

  it('are grey for a line TfL has no colour for here, whatever it is called', () => {
    expect(colours('Tram')).toEqual(['#3a4252', '#fff']);
    expect(colours('London Overground')).toEqual(['#3a4252', '#fff']);
    // Nothing an object has of its own accord.
    expect(colours('constructor')).toEqual(['#3a4252', '#fff']);
  });

  it("are New York's bullets in the colours the tablet's departures have them in", () => {
    expect(hasBullets(stop('Times Sq'))).toBe(true);
    expect(lineChips(stop('Times Sq'))).toEqual([
      { name: '1', background: '#EE352E', text: '#fff' },
      { name: '2', background: '#EE352E', text: '#fff' },
      { name: '3', background: '#EE352E', text: '#fff' },
      { name: '7', background: '#B933AD', text: '#fff' },
      { name: 'N', background: '#FCCC0A', text: '#000' },
      { name: 'Q', background: '#FCCC0A', text: '#000' }
    ]);
    expect(lineChips(stop('47-50 Sts')).map(chip => chip.background)).toEqual(
      Array.from({ length: 4 }, () => '#FF6319')
    );
    // One table for the phone and the departure board: every bullet a station has, as the tablet paints it. The
    // server writes an express as its line, and a shuttle as S.
    const bullets = '1 2 3 4 5 6 7 A C E B D F M G J Z L N Q R W S SIR'.split(' ');
    expect(new Set(Object.keys(MTA_LINE_COLOURS))).toEqual(new Set(bullets));
    for (const bullet of bullets) expect(colours(bullet, 'mta')).toEqual(MTA_LINE_COLOURS[bullet]);
    // One the tablet has no colour for: its grey, as on the departure board.
    expect(colours('T', 'mta')).toEqual(FALLBACK_LINE_COLOURS);
    expect(colours('constructor', 'mta')).toEqual(['#3a4252', '#fff']);
  });

  it("are LA Metro's letters in circles, in Metro's colours", () => {
    expect(hasBullets(stop('7th Street'))).toBe(true);
    expect(lineChips(stop('7th Street'))).toEqual([
      { name: 'A', background: '#0072BC', text: '#fff' },
      { name: 'B', background: '#EB131B', text: '#fff' },
      { name: 'D', background: '#A05DA5', text: '#fff' },
      { name: 'E', background: '#FDB913', text: '#000' }
    ]);
    expect(colours('C', 'lametro')).toEqual(['#58A738', '#fff']);
    expect(colours('K', 'lametro')).toEqual(['#E56DB1', '#000']);
    for (const [letter, painted] of Object.entries(LAMETRO_LINE_COLOURS)) {
      expect(colours(letter, 'lametro')).toEqual(painted);
    }
    // One Metro has no colour for here: the tablet's grey, as on the departure board.
    expect(colours('G', 'lametro')).toEqual(FALLBACK_LINE_COLOURS);
    // Metro's A is not New York's.
    expect(colours('A', 'lametro')).not.toEqual(colours('A', 'mta'));
  });
});

describe('a stop as the server itself answers it', () => {
  it('is drawn from its name, lines and letter, whatever its subtitle says', () => {
    // A Tube station's name comes without "Underground Station" already, and its subtitle in other words.
    const kennington = { ...stop('Kennington'), name: 'Kennington', subtitle: 'Underground • Northern' };
    expect(stationName(kennington)).toBe('Kennington');
    expect(lineChips(kennington)).toEqual(lineChips(stop('Kennington')));
    const nine = LONDON_STOPS.bus_stops.find(candidate => candidate.letter === 'M');
    const worded = nine && { ...nine, subtitle: 'Stop M • 12, 68, 148, 171, 176, 468 (+3 more)' };
    expect(worded && busRoutes(worded)).toEqual(nine && busRoutes(nine));
    expect(worded && busRoutes(worded).more).toBe(3);
  });
});

describe('a bus stop', () => {
  it('shows its first routes as chips, and counts the rest', () => {
    expect(MOST_ROUTES).toBe(6);
    expect(busRoutes(stop('Portland Street'))).toEqual({ routes: ['42'], more: 0 });
    const nine = LONDON_STOPS.bus_stops.find(candidate => candidate.letter === 'M');
    expect(nine?.lines).toHaveLength(9);
    expect(nine && busRoutes(nine)).toEqual({ routes: ['12', '68', '148', '171', '176', '468'], more: 3 });
    expect(busRoutes({ ...stop('Portland Street'), lines: ['1', '2', '3', '4', '5', '6'] }).more).toBe(0);
    expect(busRoutes({ ...stop('Portland Street'), lines: [] })).toEqual({ routes: [], more: 0 });
  });

  it("is drawn plain when it is LA Metro's, and in London's bus red otherwise", () => {
    expect(isPlain(stop('7th / Flower'))).toBe(true);
    expect(isPlain(stop('Westmoreland Road'))).toBe(false);
  });
});

describe('the stops near a postcode', () => {
  it("are London's bus and Tube, New York's subway, or LA's Metro, for the heading", () => {
    expect(stopsKind(LONDON_STOPS)).toBe('bus');
    expect(stopsKind(NEW_YORK_STOPS)).toBe('subway');
    expect(stopsKind(LOS_ANGELES_STOPS)).toBe('metro');
    expect(stopsKind({ stations: [], bus_stops: LOS_ANGELES_STOPS.bus_stops })).toBe('metro');
    expect(stopsKind({ stations: [], bus_stops: [] })).toBe('bus');
  });

  it("credit LA Metro when any of them is Metro's", () => {
    expect(hasLaMetro(LOS_ANGELES_STOPS)).toBe(true);
    expect(hasLaMetro({ stations: LOS_ANGELES_STOPS.stations, bus_stops: [] })).toBe(true);
    expect(hasLaMetro({ stations: [], bus_stops: LOS_ANGELES_STOPS.bus_stops })).toBe(true);
    expect(hasLaMetro(LONDON_STOPS)).toBe(false);
    expect(hasLaMetro(NEW_YORK_STOPS)).toBe(false);
  });

  it('are near a ZIP code when the postcode is in the United States', () => {
    expect(isZipCode(NEW_YORK_STOPS)).toBe(true);
    expect(isZipCode(LOS_ANGELES_STOPS)).toBe(true);
    expect(isZipCode(LONDON_STOPS)).toBe(false);
    expect(isZipCode(SAVED_AT_ONCE)).toBe(false);
  });
});

describe('the postcodes near the phone', () => {
  const near = (postcode: string, country: 'GB' | 'US' = 'GB') => ({
    postcode,
    latitude: 51.48,
    longitude: -0.09,
    distance: 20,
    country
  });

  it("offer the server's first as the best guess, and the rest in alphabetical order", () => {
    expect(POSTCODES_NEAR.map(postcode => postcode.postcode)).toEqual([
      'SE17 2PU',
      'SE17 2PT',
      'SE17 2PX',
      'SE17 2AS',
      'SE17 2GS'
    ]);
    expect(offered(POSTCODES_NEAR)).toEqual({
      best: 'SE17 2PU',
      others: ['SE17 2AS', 'SE17 2GS', 'SE17 2PT', 'SE17 2PX']
    });
    // The first stays first, wherever it would sort; the list itself is left as it was.
    const found = [near('SE17 2PU'), near('SE1 7AA'), near('SE17 1JE'), near('E1 6AN')];
    expect(offered(found)).toEqual({ best: 'SE17 2PU', others: ['E1 6AN', 'SE1 7AA', 'SE17 1JE'] });
    expect(found.map(postcode => postcode.postcode)).toEqual(['SE17 2PU', 'SE1 7AA', 'SE17 1JE', 'E1 6AN']);
    expect(offered([near('10036', 'US'), near('10110', 'US'), near('10020', 'US')])).toEqual({
      best: '10036',
      others: ['10020', '10110']
    });
  });

  it('offer one alone, and nothing with none', () => {
    expect(offered([near('10036', 'US')])).toEqual({ best: '10036', others: [] });
    expect(offered([])).toBeNull();
  });

  it("are ZIP codes when the first one's country is the US, and say nothing of the country with none", () => {
    expect(isZipCodes(POSTCODES_NEAR)).toBe(false);
    expect(isZipCodes([near('10036', 'US'), near('10110', 'US')])).toBe(true);
    expect(isZipCodes([])).toBeUndefined();
  });
});
