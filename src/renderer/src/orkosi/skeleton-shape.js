/**
 * skeleton-shape.js — what a `Skeleton` (kit.jsx) is made of, from its props: lines of text, the rows of a table,
 * stat tiles, or one block. The plan is pure so a test can read it with plain Node; kit.jsx draws the pieces.
 *
 *   skeletonPlan({ lines: 3 })           → { kind: 'lines', lines: [{ width: '92%' }, …] }
 *   skeletonPlan({ rows: 5, cols: 4 })   → { kind: 'rows', rows: [[{ width }, …], …] }
 *   skeletonPlan({ tiles: 4 })           → { kind: 'tiles', tiles: 4 }
 *   skeletonPlan({ card: true })         → { kind: 'block', height: 140, card: true }
 *   skeletonPlan({ height: 120 })        → { kind: 'block', height: 120, card: false }
 */

/** The widths lines of text take, in turn: the last line of a paragraph is the short one. */
const LINE_WIDTHS = ['92%', '100%', '84%', '96%', '72%'];
/** The widths the cells of a row take, in turn: a name, then shorter figures. */
const CELL_WIDTHS = ['70%', '45%', '55%', '35%', '60%'];
/** A block's height when only `card` is asked for. */
export const CARD_HEIGHT = 140;

const count = (n, least = 1) => Math.max(least, Math.floor(Number(n) || 0));

/**
 * @param {{ lines?: number, rows?: number, cols?: number, tiles?: number, card?: boolean, height?: number }} props
 * @returns {{ kind: 'lines', lines: { width: string }[] }
 *   | { kind: 'rows', rows: { width: string }[][] }
 *   | { kind: 'tiles', tiles: number }
 *   | { kind: 'block', height: number, card: boolean }}
 */
export function skeletonPlan({ lines, rows, cols, tiles, card, height } = {}) {
  if (lines !== undefined) {
    const n = count(lines);
    // (one line alone is a short one, a paragraph ends on its short line)
    return {
      kind: 'lines',
      lines: Array.from({ length: n }, (_, i) => ({ width: n === 1 ? '60%' : i === n - 1 ? '58%' : LINE_WIDTHS[i % LINE_WIDTHS.length] })),
    };
  }
  if (rows !== undefined) {
    const across = count(cols ?? 3);
    return {
      kind: 'rows',
      rows: Array.from({ length: count(rows) }, () =>
        Array.from({ length: across }, (_, c) => ({ width: CELL_WIDTHS[c % CELL_WIDTHS.length] })),
      ),
    };
  }
  if (tiles !== undefined) return { kind: 'tiles', tiles: count(tiles) };
  const tall = height !== undefined ? count(height, 8) : CARD_HEIGHT;
  return { kind: 'block', height: tall, card: Boolean(card) || height === undefined };
}
