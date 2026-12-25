/**
 * browser-view.js — the interface's side of the browser pane, without the drawing: where a page may be drawn (the
 * room its placeholder leaves, less what the app draws over that place), when nothing of it may show, and what the
 * tab and the lines of the pane say. BrowserPane.jsx draws; the page itself is the main process's view.
 */

/** What the app draws over the window and must stay in front of a page: a dialog, a menu, the notices. */
export const COVERS = '.overlay, .menu, .computers, .tree-menu, .side-menu';

/**
 * The part of a placeholder a page may fill: nothing when it is covered or has no size, else its rectangle with the
 * notices' corner cut off when they stand over it (a notice is read, a page is scrolled).
 * @param {{ x: number, y: number, width: number, height: number }|null} place the placeholder's rectangle
 * @param {{ covered: boolean, toasts?: { x: number, y: number, width: number, height: number }|null }} over
 * @returns {{ x: number, y: number, width: number, height: number }|null}
 */
export function roomFor(place, { covered, toasts = null }) {
  if (!place || covered || place.width < 8 || place.height < 8) return null;
  let bottom = place.y + place.height;
  const meets = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  if (toasts && toasts.width > 0 && toasts.height > 0 && meets(place, toasts))
    bottom = Math.max(place.y + 8, Math.min(bottom, toasts.y - 8));
  const height = bottom - place.y;
  if (height < 8) return null;
  return { x: Math.round(place.x), y: Math.round(place.y), width: Math.round(place.width), height: Math.round(height) };
}

/** Two rectangles that are the same place (nothing to say again). */
export const sameRoom = (a, b) =>
  (!a && !b) || Boolean(a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

/** What the tab of a page says: its title, else its address. */
export const tabWords = (page) => (page?.title || '').trim() || page?.shown || 'New page';

/** The line under the address: what is happening, or the title of the page. */
export function lineWords(page) {
  if (!page) return '';
  if (page.loading) return 'Loading…';
  if (page.waiting) return 'The server is not answering. The page loads again by itself when it is back.';
  if (page.said) return page.said;
  return (page.title || '').trim();
}

/** The zoom as the button says it. */
export const zoomWords = (zoom) => `${Math.round((Number(zoom) || 1) * 100)}%`;

/** What was kept of the pane for a folder: which page was in front and whether it stood beside the terminals. */
export function fromKept(saved) {
  return {
    front: typeof saved?.front === 'string' ? saved.front : null,
    beside: saved?.beside === true,
    shown: saved?.shown === true,
  };
}
