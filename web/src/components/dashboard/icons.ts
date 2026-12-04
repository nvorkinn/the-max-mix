import {
  CalendarDays,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Construction,
  Moon,
  OctagonX,
  Package,
  Recycle,
  Sun,
  TrainFront,
  TriangleAlert
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { NoticeKind, Sky } from '../../dashboard/props';

/** The icon for each kind of weather, by day and by night. */
export const SKY_ICONS: Record<Sky, { day: LucideIcon; night: LucideIcon }> = {
  clear: { day: Sun, night: Moon },
  'partly-cloudy': { day: CloudSun, night: CloudMoon },
  cloudy: { day: Cloud, night: Cloud },
  fog: { day: CloudFog, night: CloudFog },
  drizzle: { day: CloudDrizzle, night: CloudDrizzle },
  rain: { day: CloudRain, night: CloudRain },
  snow: { day: CloudSnow, night: CloudSnow },
  thunder: { day: CloudLightning, night: CloudLightning }
};

/** The sun peeks out of these by day, so they are drawn in its yellow. */
export const sunny = (sky: Sky, isDay: boolean): boolean => isDay && (sky === 'clear' || sky === 'partly-cloudy');

export const NOTICE_ICONS: Record<NoticeKind, LucideIcon> = {
  'weather-warning': CloudRainWind,
  delays: TriangleAlert,
  closure: OctagonX,
  'planned-works': TrainFront,
  'road-works': Construction,
  'bank-holiday': CalendarDays,
  bins: Recycle,
  parcel: Package
};

/** The Overground's orange, which all six of its lines share. */
const OVERGROUND = ['#ee7c0e', '#fff'] as const;

/** TfL's line colours and the text that reads on each, by TfL's line id. */
export const LINE_COLOURS: Record<string, readonly [background: string, text: string]> = {
  bakerloo: ['#a45a2a', '#fff'],
  central: ['#e32017', '#fff'],
  circle: ['#ffd300', '#000'],
  district: ['#00782a', '#fff'],
  dlr: ['#00a4a7', '#fff'],
  elizabeth: ['#6950a1', '#fff'],
  'hammersmith-city': ['#f3a9bb', '#000'],
  jubilee: ['#a0a5a9', '#000'],
  liberty: OVERGROUND,
  lioness: OVERGROUND,
  metropolitan: ['#9b0056', '#fff'],
  mildmay: OVERGROUND,
  northern: ['#111', '#fff'],
  overground: OVERGROUND,
  piccadilly: ['#003688', '#fff'],
  suffragette: OVERGROUND,
  victoria: ['#0098d4', '#fff'],
  'waterloo-city': ['#95cdba', '#000'],
  weaver: OVERGROUND,
  windrush: OVERGROUND
};
export const FALLBACK_LINE_COLOURS: readonly [string, string] = ['#3a4252', '#fff'];

// cspell:ignore BDFM NQRW
/** The MTA's trunk line colours and the text that reads on each, as New York's subway signs them. */
const MTA_TRUNKS: readonly (readonly [lines: readonly string[], background: string, text: string])[] = [
  [['1', '2', '3'], '#EE352E', '#fff'],
  [['4', '5', '6'], '#00933C', '#fff'],
  [['7'], '#B933AD', '#fff'],
  [['A', 'C', 'E'], '#0039A6', '#fff'],
  [['B', 'D', 'F', 'M'], '#FF6319', '#fff'],
  [['G'], '#6CBE45', '#fff'],
  [['J', 'Z'], '#996633', '#fff'],
  [['L'], '#A7A9AC', '#fff'],
  [['N', 'Q', 'R', 'W'], '#FCCC0A', '#000'],
  [['S'], '#808183', '#fff']
];
/**
 * New York's subway lines' colours and the text that reads on each, by the line as its bullet writes it ("A", "6",
 * "S", "SIR"; mtaBullet): each line its trunk's, the shuttles grey and the Staten Island Railway blue.
 */
export const MTA_LINE_COLOURS: Readonly<Record<string, readonly [background: string, text: string]>> = {
  ...Object.fromEntries(
    MTA_TRUNKS.flatMap(([lines, background, text]) => lines.map(line => [line, [background, text] as const]))
  ),
  SIR: ['#0039A6', '#fff']
};

// GTFS's route ids that aren't their bullet's: the shuttles (42 St, Franklin Av and Rockaway Park) are all S, and the
// Staten Island Railway is SIR.
const MTA_ROUTE_BULLETS: Readonly<Record<string, string>> = { GS: 'S', FS: 'S', H: 'S', SI: 'SIR' };

/**
 * A GTFS route id as New York's subway signs it ("6X" is the 6's express, in a diamond; "GS" the shuttle, S): the
 * bullet's text, and whether it is an express's diamond rather than a circle.
 */
export function mtaBullet(route: string): { text: string; express: boolean } {
  const known = MTA_ROUTE_BULLETS[route];
  if (known) return { text: known, express: false };
  const express = /^[0-9A-Z]X$/.exec(route);
  return express ? { text: route.charAt(0), express: true } : { text: route, express: false };
}

/**
 * LA Metro's rail lines' colours and the text that reads on each, by the line's letter, as Metro's routes.txt has them:
 * black on the E's gold and the K's pink, white on the rest.
 */
export const LAMETRO_LINE_COLOURS: Readonly<Record<string, readonly [background: string, text: string]>> = {
  A: ['#0072BC', '#fff'],
  B: ['#EB131B', '#fff'],
  C: ['#58A738', '#fff'],
  D: ['#A05DA5', '#fff'],
  E: ['#FDB913', '#000'],
  K: ['#E56DB1', '#000']
};

/**
 * The lines whose first letter wouldn't name them, by TfL's line id: the DLR by its own name, the two "& City" lines by
 * TfL's short forms, and the Overground lines that share a letter (and its orange) by their first few.
 */
const LINE_MARKS: Record<string, string> = {
  dlr: 'DLR',
  'hammersmith-city': 'H&C',
  'waterloo-city': 'W&C',
  liberty: 'Lib',
  lioness: 'Lion',
  weaver: 'Wea',
  windrush: 'Win'
};

/**
 * A line as its departure's square writes it: its first letter ("C" for both Central and Circle, told apart by their
 * colours), or the DLR's or TfL's short form for the few a letter wouldn't name ("H&C").
 */
export const lineMark = (lineId: string, name: string): string => LINE_MARKS[lineId] ?? name.charAt(0).toUpperCase();

/** Whole minutes until `expectedAt`, none below zero: 0 reads "Due". */
export function minutesUntil(expectedAt: string, now: Date): number {
  return Math.max(0, Math.ceil((new Date(expectedAt).getTime() - now.getTime()) / 60_000));
}
