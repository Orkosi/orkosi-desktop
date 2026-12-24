/**
 * chart-scale.js — the scale of a chart, the same on every screen: a round top, the ticks under it (whole numbers
 * for things that are counted), how many fit the height, and the labels of the x axis that fit the width. Pure
 * numbers, so a test can hold the rules without a browser.
 */

/** The size of a tick's letters, in px: the floor; a chart is drawn at its real width so this is never scaled down. */
export const AXIS_FONT_PX = 11;

const STEPS = [1, 2, 2.5, 5];

/**
 * The ticks of a value axis from 0 to a round number at or over `top`: at most `count` intervals, each a round
 * step (1, 2, 2.5, 5 times a power of ten). `whole`: things that are counted, so every tick is a whole number.
 * @param {number} top
 * @param {{ whole?: boolean, count?: number }} [opts]
 * @returns {number[]}
 */
export function ticksOf(top, { whole = false, count = 4 } = {}) {
  const most = Number(top) > 0 && Number.isFinite(Number(top)) ? Number(top) : 1;
  const intervals = Math.max(1, Math.floor(count));
  for (let k = Math.floor(Math.log10(most)) - 1; k < 20; k += 1) {
    for (const m of STEPS) {
      const step = round(m * 10 ** k);
      if (whole && !Number.isInteger(step)) continue;
      const n = Math.ceil(most / step - 1e-9);
      if (n <= intervals) return Array.from({ length: n + 1 }, (_, i) => round(i * step));
    }
  }
  return [0, most];
}

/** How many intervals a value axis of `height` px can label without the ticks touching. */
export const tickCountFor = (height) => Math.max(2, Math.floor(height / 36));

/** Every how many points a label is written under the x axis, so the words never run into each other. */
export const labelEvery = (points, width, wordWidth = 64) => Math.max(1, Math.ceil(points / Math.max(2, Math.floor(width / wordWidth))));

/** Whether every value of the series is a whole number (then the ticks are too). */
export const allWhole = (values) => values.every((v) => v === null || v === undefined || v === '' || Number.isInteger(Number(v)));

const round = (v) => Number(v.toPrecision(12));
