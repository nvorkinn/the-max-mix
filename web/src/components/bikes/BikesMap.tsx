// The Bikes tab's map: MapLibre drawing the kiosk's map extract in the toy-town style, still, under the pins. Loaded
// only while the tab shows (BikesView imports it lazily), so MapLibre costs the Dashboard nothing.
import { addProtocol, Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FetchSource, PMTiles, Protocol } from 'pmtiles';
import { useEffect, useRef } from 'react';
import { glyphsUrl, toyMapStyle } from '../../bikes/mapStyle';
import type { MapTiles } from '../../bikes/mapTiles';
import { MAP_WORKER_URL } from '../../bikes/mapWorker';
import type { LatLon } from '../../dashboard/props';
import { debugLog } from '../../utils/debugLog';
import { errorMessage } from '../../utils/errorMessage';

// One pmtiles protocol for the page, which each extract is added to (by its URL) before a map reads it, and MapLibre's
// worker, set once with it.
const protocol = new Protocol();
let registered = false;

/**
 * The map round `home` at `zoom`, with home in the middle of what `padding` (the tab bar) leaves, as the pins'
 * projection (bikes/camera.ts) puts it. It doesn't move: the tab is to look at, not to pan. Nor does it follow its
 * box's size: the screen's is fixed, and the box measures nothing while the tab is hidden, which would empty the map.
 * Once it has drawn every tile in view its box carries `data-drawn`, which a test waits for before it looks.
 */
export default function BikesMap({
  tiles,
  home,
  zoom,
  padding
}: Readonly<{ tiles: MapTiles; home: LatLon; zoom: number; padding: { left: number; top: number } }>) {
  const ref = useRef<HTMLDivElement>(null);
  const { latitude, longitude } = home;
  const { left, top } = padding;
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    if (!registered) {
      setWorkerUrl(MAP_WORKER_URL);
      addProtocol('pmtiles', protocol.tile);
      registered = true;
    }
    protocol.add(new PMTiles(new FetchSource(tiles.url, tiles.headers)));
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: toyMapStyle(tiles.url, glyphsUrl()),
        center: [longitude, latitude],
        zoom,
        interactive: false,
        trackResize: false,
        attributionControl: false,
        fadeDuration: 0
      });
    } catch (caught) {
      // No WebGL: the pins stand on the plain ground, where they would be on the map.
      debugLog('warn', 'bikes', `Could not draw the map: ${errorMessage(caught)}`);
      return;
    }
    map.once('idle', () => {
      container.dataset['drawn'] = '';
    });
    map.on('error', event => {
      debugLog('warn', 'bikes', `The map: ${errorMessage(event.error)}`);
    });
    map.jumpTo({ center: [longitude, latitude], zoom, padding: { left, top, right: 0, bottom: 0 } });
    return () => {
      delete container.dataset['drawn'];
      map.remove();
    };
  }, [tiles, latitude, longitude, zoom, left, top]);
  return <div ref={ref} className="bikes-map" aria-hidden="true" />;
}
