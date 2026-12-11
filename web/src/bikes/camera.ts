// Where the Bikes tab looks: its map centred on home in the space the panel and the tab bar leave, zoomed to show a few
// minutes' walk round it, and where any place falls on screen. The projection is Web Mercator as MapLibre draws it (the
// world 512 pixels wide at zoom 0), so the pins drawn over the map land where its streets are, and they need no map to
// be drawn: with none, or none yet, they stand on the cream ground in the same places.

import type { LatLon } from '../dashboard/props';

/** How far the map shows above and below home, in metres: a 6-minute walk. */
export const SHOWN_METRES = 500;
/** The zooms the map's extract has (12 to 16), less what would show past its edge, and a little over-zoom. */
export const MIN_ZOOM = 14.5;
export const MAX_ZOOM = 17;

const WORLD_PX = 512;
const EARTH_CIRCUMFERENCE_METRES = 40_075_016.686;

/** The space the map shows home in: the screen's, less the panel on the left and the tab bar on top. */
export interface MapView {
  width: number;
  height: number;
  left: number;
  top: number;
}

/** The zoom at which SHOWN_METRES north of `latitude` are `halfHeight` pixels, within MIN_ZOOM and MAX_ZOOM. */
export function bikesZoom(latitude: number, halfHeight: number): number {
  const metresPerPixel = SHOWN_METRES / halfHeight;
  const zoom = Math.log2(
    (EARTH_CIRCUMFERENCE_METRES * Math.cos((latitude * Math.PI) / 180)) / (WORLD_PX * metresPerPixel)
  );
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

const worldX = (longitude: number) => (longitude + 180) / 360;
const worldY = (latitude: number) => {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
};

/** Where a place falls on screen, in pixels from the view's top left, with `home` in the middle of what `view` leaves. */
export function projector(home: LatLon, zoom: number, view: MapView): (place: LatLon) => { x: number; y: number } {
  const scale = WORLD_PX * 2 ** zoom;
  const middleX = view.left + (view.width - view.left) / 2;
  const middleY = view.top + (view.height - view.top) / 2;
  return place => ({
    x: middleX + (worldX(place.longitude) - worldX(home.longitude)) * scale,
    y: middleY + (worldY(place.latitude) - worldY(home.latitude)) * scale
  });
}
