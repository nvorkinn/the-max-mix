import { useLayoutEffect, useRef, useState } from 'react';

/** A computed length in pixels, 0 for none ('normal', or nothing outside a browser). */
const px = (value: string) => Number(value.replace(/px$/u, '')) || 0;

/**
 * Whether the tabs fit in the bar with their names, measured rather than guessed from the screen's width, since the
 * names' length depends on the language and on which tabs the kiosk has. The bar is three columns, the outer two equal
 * so the tabs sit in the middle of the screen: they fit when, with the wider of the logo and the bar's end on both
 * sides, the room left holds the tabs as `measureRef` draws them, every one with its name.
 *
 * `barRef` is the bar, `brandRef` and `endRef` its outer columns' content, each as wide as it draws, and `measureRef` a
 * copy of the tabs with their names, drawn nowhere.
 */
export function useTabsFit() {
  const barRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const brand = brandRef.current;
    const end = endRef.current;
    const measure = measureRef.current;
    if (!bar || !brand || !end || !measure) return;
    const fit = () => {
      const style = getComputedStyle(bar);
      const room =
        bar.clientWidth -
        px(style.paddingLeft) -
        px(style.paddingRight) -
        2 * px(style.columnGap) -
        2 * Math.max(brand.offsetWidth, end.offsetWidth);
      setFits(measure.offsetWidth <= room);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    for (const part of [bar, brand, end, measure]) observer.observe(part);
    return () => observer.disconnect();
  }, []);

  return { fits, barRef, brandRef, endRef, measureRef };
}
