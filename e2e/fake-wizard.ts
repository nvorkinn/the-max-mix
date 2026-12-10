// cspell:ignore GZZLUEAC GZZLUKNG
// What countdown-server answers the phone's half of the setup wizard (web/src/wizard/api.ts) at the location step, for
// the browser tests (fake-countdown.ts's fakeSetup) and the wizard's visual tests: the postcodes near a phone in
// Walworth, and the stops near a London postcode, a New York ZIP code and a Los Angeles one.

/** The touchscreen the wizard is opened for. */
export const WIZARD_DEVICE = '0a1b2c3d4e5f';

/** Where the phone is: Walworth, London. */
export const WALWORTH = { latitude: 51.4847, longitude: -0.0919, accuracy: 35 };

/** POST …/location/near there: the best guess first, the rest in order. */
export const POSTCODES_NEAR = {
  us: false,
  postcodes: ['SE17 2PU', 'SE17 1JE', 'SE17 2NA', 'SE17 2PT', 'SE17 2PX', 'SE17 2QA', 'SE17 3AB']
};

/** POST …/location/postcode for SE17 2PU: Tube stations in TfL's colours, and London's bus stops with their letters. */
export const LONDON_STOPS = {
  saved: null,
  us: false,
  place: { postcode: 'SE17 2PU', latitude: 51.4847, longitude: -0.0919 },
  subway: false,
  lametro: false,
  stations: [
    {
      id: '940GZZLUEAC',
      name: 'Elephant & Castle',
      distance: '650 m',
      bullets: false,
      lines: [
        { name: 'Bakerloo', background: '#a45a2a', text: '#fff' },
        { name: 'Northern', background: '#111', text: '#fff' }
      ]
    },
    {
      id: '940GZZLUKNG',
      name: 'Kennington',
      distance: '1.1 km',
      bullets: false,
      lines: [{ name: 'Northern', background: '#111', text: '#fff' }]
    }
  ],
  bus_stops: [
    {
      id: '490013767E',
      name: 'East Street',
      letter: 'E',
      plain: false,
      distance: '140 m',
      routes: ['12', '35', '40', '45', '68'],
      more_routes: 4
    },
    {
      id: '490008296W',
      name: 'Larcom Street',
      letter: 'W',
      plain: false,
      distance: '210 m',
      routes: ['136', '343'],
      more_routes: 0
    }
  ]
};

/** For 10036: New York's subway, its lines as bullets in the MTA's colours, and no bus stop. */
export const NEW_YORK_STOPS = {
  saved: null,
  us: true,
  place: { postcode: '10036', latitude: 40.7573, longitude: -73.986 },
  subway: true,
  lametro: false,
  stations: [
    {
      id: 'mta:127',
      name: 'Times Sq-42 St',
      distance: '120 m',
      bullets: true,
      lines: [
        { name: '1', background: '#ee352e', text: '#fff' },
        { name: '2', background: '#ee352e', text: '#fff' },
        { name: '3', background: '#ee352e', text: '#fff' },
        { name: '7', background: '#b933ad', text: '#fff' },
        { name: 'N', background: '#fccc0a', text: '#000' },
        { name: 'Q', background: '#fccc0a', text: '#000' }
      ]
    },
    {
      id: 'mta:D15',
      name: '47-50 Sts-Rockefeller Ctr',
      distance: '480 m',
      bullets: true,
      lines: [
        { name: 'B', background: '#ff6319', text: '#fff' },
        { name: 'D', background: '#ff6319', text: '#fff' }
      ]
    }
  ],
  bus_stops: []
};

/** For 90017: LA Metro's rail lines as letters in circles, and its bus lines plain, with the way the buses go. */
export const LOS_ANGELES_STOPS = {
  saved: null,
  us: true,
  place: { postcode: '90017', latitude: 34.0487, longitude: -118.2588 },
  subway: false,
  lametro: true,
  stations: [
    {
      id: 'lametro:80122',
      name: '7th Street / Metro Center',
      distance: '90 m',
      bullets: true,
      lines: [
        { name: 'A', background: '#0072bc', text: '#fff' },
        { name: 'B', background: '#eb131b', text: '#fff' },
        { name: 'D', background: '#a05da5', text: '#fff' },
        { name: 'E', background: '#fdb913', text: '#000' }
      ]
    }
  ],
  bus_stops: [
    {
      id: 'lametro:5377',
      name: '7th / Flower',
      letter: 'SB',
      plain: true,
      distance: '110 m',
      routes: ['20', '51', '60', '720'],
      more_routes: 0
    }
  ]
};

/** POST …/location/save's answer for the London postcode with `stopCount` stops ticked. */
export const savedLocation = (stopCount: number) => ({
  saved: { postcode: 'SE17 2PU', place: 'London', stop_count: stopCount }
});
