/**
 * chart-size.js — a chart is drawn as wide as its box, in real pixels, so its letters keep their size: an SVG
 * scaled from a fixed width shrinks its ticks with the panel (5 px in a half column). Every chart of the screens
 * measures itself with this.
 *
 *   const [box, width] = useChartWidth(ready);
 *   <figure ref={box}><svg viewBox={`0 0 ${width} ${H}`} …
 */
import { useLayoutEffect, useRef, useState } from 'react';

/**
 * @param {any} [ready] something that changes when the box appears (a chart that first says "nothing yet" has no box)
 * @param {number} [fallback] the width before the box is measured
 * @returns {[import('react').MutableRefObject<any>, number]}
 */
export function useChartWidth(ready = true, fallback = 720) {
  const box = useRef(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setWidth(Math.max(200, Math.round(el.clientWidth)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ready]);
  return [box, width];
}
