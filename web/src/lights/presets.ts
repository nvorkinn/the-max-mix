// The colours the Lights tab offers, which are the Tapo app's own presets for a colour bulb, in its order: what a new
// Tapo bulb keeps as its seven presets (its get_preset_rules). Only the colour is taken: a preset leaves the light as
// bright as it is.

import type { StringId } from '../i18n/strings';

/** A light's colour: a hue (0 to 360) and saturation (0 to 100), or a white by its temperature in kelvin. */
export type LightColour = { hue: number; saturation: number } | { kelvin: number };

export interface ColourPreset {
  name: StringId;
  colour: LightColour;
}

export const COLOUR_PRESETS: readonly ColourPreset[] = [
  { name: 'lights.colour.warm_white', colour: { kelvin: 2700 } },
  { name: 'lights.colour.blue', colour: { hue: 240, saturation: 100 } },
  { name: 'lights.colour.red', colour: { hue: 0, saturation: 100 } },
  { name: 'lights.colour.green', colour: { hue: 120, saturation: 100 } },
  { name: 'lights.colour.purple', colour: { hue: 277, saturation: 86 } },
  { name: 'lights.colour.yellow', colour: { hue: 60, saturation: 100 } },
  { name: 'lights.colour.magenta', colour: { hue: 300, saturation: 100 } }
];

/** How far a light's reported colour may be from a preset's and still be that preset: bulbs round what they're sent. */
const HUE_SLACK = 4;
const SATURATION_SLACK = 4;
const KELVIN_SLACK = 60;

/** Whether two colours are the same, as near as a bulb keeps one. */
export function isSameColour(one: LightColour | null, other: LightColour): boolean {
  if (one === null) return false;
  if ('kelvin' in one || 'kelvin' in other) {
    return 'kelvin' in one && 'kelvin' in other && Math.abs(one.kelvin - other.kelvin) <= KELVIN_SLACK;
  }
  const hueApart = Math.abs(one.hue - other.hue) % 360;
  return (
    Math.min(hueApart, 360 - hueApart) <= HUE_SLACK && Math.abs(one.saturation - other.saturation) <= SATURATION_SLACK
  );
}

const clamp = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

/** A white's colour on screen, from its temperature (Tanner Helland's fit of the black body's colour). */
function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = kelvin / 100;
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  let blue = 255;
  if (t < 66) blue = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(red), clamp(green), clamp(blue)];
}

/** A colour as CSS shows it: a hue at its saturation and half lightness, as a bulb looks lit. */
export function colourCss(colour: LightColour): string {
  return 'kelvin' in colour
    ? `rgb(${kelvinToRgb(colour.kelvin).join(' ')})`
    : `hsl(${colour.hue} ${colour.saturation}% 50%)`;
}
