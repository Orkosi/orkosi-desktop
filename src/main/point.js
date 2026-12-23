'use strict';

/**
 * point.js — pointing at a part of a page in the preview window, for the coding tool that made it: "this button,
 * make it wider". The person presses "Point at something", the page shows what the mouse is over, a click chooses
 * it. The tool is then told which element it is (how to find it, what it reads, its HTML) with a picture of it and
 * the person's own words.
 *
 * The script below runs in the previewed page only for the time of one choice and leaves nothing behind. It reads
 * the element under the click and nothing else of the page.
 *
 * The idea (choose an element in the built-in browser and hand it to the agent) is Orca's "Design Mode"
 * (https://github.com/stablyai/orca, MIT License, Copyright (c) 2026 Lovecast Inc.); this code is Orkosi's own.
 */

const MAX_HTML = 1500;
const MAX_TEXT = 200;

/**
 * The program that lets one element be chosen: evaluated in the page, it answers the element's facts when one is
 * clicked and null when Escape is pressed (or `timeoutMs` passes).
 * @param {number} timeoutMs
 */
function pickScript(timeoutMs = 60000) {
  return `(() => new Promise((resolve) => {
    const frame = document.createElement('div');
    frame.setAttribute('data-orkosi-point', '');
    frame.style.cssText = 'position:fixed;box-sizing:border-box;z-index:2147483647;pointer-events:none;border:2px solid #0052ff;background:rgba(0,82,255,0.12);border-radius:2px;top:0;left:0;width:0;height:0;';
    document.documentElement.appendChild(frame);
    const before = document.documentElement.style.cursor;
    document.documentElement.style.cursor = 'crosshair';
    const short = (s, n) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
    const step = (el) => {
      if (el.id && /^[A-Za-z][\\w-]*$/.test(el.id)) return '#' + el.id;
      let words = el.tagName.toLowerCase();
      const names = [...el.classList].filter((c) => /^[A-Za-z_-][\\w-]*$/.test(c)).slice(0, 2);
      if (names.length) words += '.' + names.join('.');
      const same = el.parentElement ? [...el.parentElement.children].filter((c) => c.tagName === el.tagName) : [];
      if (same.length > 1) words += ':nth-of-type(' + (same.indexOf(el) + 1) + ')';
      return words;
    };
    const pathOf = (el) => {
      const parts = [];
      for (let at = el; at && at.nodeType === 1 && at !== document.documentElement && at !== document.body && parts.length < 5; at = at.parentElement) {
        parts.unshift(step(at));
        if (parts[0].startsWith('#')) break;
      }
      return parts.join(' > ') || el.tagName.toLowerCase();
    };
    const under = (event) => {
      const el = document.elementFromPoint(event.clientX, event.clientY);
      return el && el !== frame && el !== document.documentElement ? el : null;
    };
    const move = (event) => {
      const el = under(event);
      if (!el) return;
      const r = el.getBoundingClientRect();
      frame.style.top = r.top + 'px';
      frame.style.left = r.left + 'px';
      frame.style.width = r.width + 'px';
      frame.style.height = r.height + 'px';
    };
    let timer = null;
    const end = (answer) => {
      clearTimeout(timer);
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('click', choose, true);
      document.removeEventListener('keydown', key, true);
      document.documentElement.style.cursor = before;
      frame.remove();
      // the frame is off the page before its picture is taken: two frames drawn, or a moment when the window is
      // covered and draws none
      if (!answer) return resolve(null);
      let said = false;
      const say = () => {
        if (said) return;
        said = true;
        resolve(answer);
      };
      requestAnimationFrame(() => requestAnimationFrame(say));
      setTimeout(say, 150);
    };
    function choose(event) {
      event.preventDefault();
      event.stopPropagation();
      const el = under(event);
      if (!el) return end(null);
      const r = el.getBoundingClientRect();
      end({
        url: location.href,
        title: short(document.title, 120),
        tag: el.tagName.toLowerCase(),
        selector: pathOf(el),
        text: short(el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt') || el.value, ${MAX_TEXT}),
        html: String(el.outerHTML || '').slice(0, ${MAX_HTML}),
        rect: { x: r.left, y: r.top, width: r.width, height: r.height },
      });
    }
    function key(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      end(null);
    }
    document.addEventListener('mousemove', move, true);
    document.addEventListener('click', choose, true);
    document.addEventListener('keydown', key, true);
    timer = setTimeout(() => end(null), ${Number(timeoutMs) || 60000});
  }))()`;
}

const plain = (s, n) =>
  String(s || '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, n);

/** What the page answered, kept only as the facts the app uses. @param {any} raw @returns {any|null} */
function factsOf(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.selector !== 'string' || !raw.selector) return null;
  const n = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
  return {
    url: plain(raw.url, 500),
    title: plain(raw.title, 120),
    tag: plain(raw.tag, 30).toLowerCase(),
    selector: plain(raw.selector, 400),
    text: plain(raw.text, MAX_TEXT),
    // the HTML keeps its line breaks, and nothing a terminal would read as a command of its own
    html: String(raw.html || '')
      .replace(/[^\P{C}\n\t]/gu, '')
      .slice(0, MAX_HTML),
    rect: { x: n(raw.rect?.x), y: n(raw.rect?.y), width: n(raw.rect?.width), height: n(raw.rect?.height) },
  };
}

/**
 * The part of the window a picture of the element is taken of: the element with a little room around it, inside
 * the window, and null when nothing of it shows.
 * @param {{ x: number, y: number, width: number, height: number }} rect @param {{ width: number, height: number }} view
 */
function clipOf(rect, view, room = 12) {
  const x = Math.max(0, rect.x - room);
  const y = Math.max(0, rect.y - room);
  const right = Math.min(view.width, rect.x + rect.width + room);
  const bottom = Math.min(view.height, rect.y + rect.height + room);
  if (right - x < 4 || bottom - y < 4) return null;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(right - x), height: Math.round(bottom - y) };
}

/**
 * What the tool is told. @param {any} facts @param {string} note the person's own words
 * @param {string|null} picture the file a picture of the element was kept in
 */
function messageOf(facts, note, picture) {
  const said = String(note || '').trim();
  const reads = facts.text ? `, which reads "${facts.text}"` : '';
  return [
    `About one part of the page ${facts.url}: the <${facts.tag}> at ${facts.selector}${reads}.`,
    said || 'Look at it and say what you would change.',
    picture ? `A picture of it as it is drawn now: ${picture}` : null,
    facts.html ? `Its HTML in the page:\n${facts.html}` : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

module.exports = { pickScript, factsOf, clipOf, messageOf };
