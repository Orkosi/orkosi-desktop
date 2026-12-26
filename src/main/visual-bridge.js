'use strict';

/**
 * visual-bridge.js — the script the page editor puts into the person's own product page, shown in the browser pane
 * (visual-editor.js). It follows the website's editor bridge (frontend/src/pages/Editor/visual/bridge.js): the
 * element under the pointer is outlined, a click chooses it, and with the text tool a click on a text makes it
 * editable in place; Enter or a click elsewhere keeps the new words, Escape puts the old ones back.
 *
 * The page has no way to reach the app (no preload, no Node), so the bridge speaks through the page's own console:
 * one line per event, `orkosi:visual {"type":…}`, read by the main process from the page's console messages.
 *   ready  { page, url, title }                     the bridge is in place (also after every load of the page)
 *   select { element }                              a click chose an element: { locator, tag, text, rect }
 *   text   { locator, old, new }                    an edit was kept; locator = { src, path, text, tag } as the
 *                                                   website's editor sends it (`src` is the template's stamp, when
 *                                                   the build carries one; `path` a CSS path from body)
 *   escape                                          Escape pressed with no edit open: the person wants the tool off
 *
 * A PLAIN script, no module syntax: it is evaluated in the page as it is. It leaves one style element and
 * `window.__orkosiVisual` ({ setTool, apply, selected }) behind, nothing else, and reads only what the person clicks.
 */

const MARK = 'orkosi:visual ';
const TOOLS = ['off', 'select', 'text'];
const EDIT_MAX = 2000;

function bridgeScript() {
  return `(function () {
  if (window.__orkosiVisual) { window.__orkosiVisual.ready(); return; }
  var MARK = ${JSON.stringify(MARK)};
  var EDIT_MAX = ${EDIT_MAX};
  var root = document.documentElement;
  var state = { tool: 'off', hovered: null, selected: null, edit: null };
  root.setAttribute('data-orkosi-tool', 'off');
  var style = document.createElement('style');
  style.id = 'orkosi-visual-style';
  style.textContent = [
    '[data-orkosi-hl="hover"]{outline:2px dashed #0052ff !important;outline-offset:2px !important;cursor:default !important}',
    '[data-orkosi-hl="selected"]{outline:2px solid #0052ff !important;outline-offset:2px !important}',
    '[contenteditable="true"][data-orkosi-hl]{outline-style:solid !important;cursor:text !important;background:rgba(0,82,255,0.06) !important}',
    'html[data-orkosi-tool]:not([data-orkosi-tool="off"]) a,html[data-orkosi-tool]:not([data-orkosi-tool="off"]) button{cursor:default !important}'
  ].join('\\n');
  (document.head || root).appendChild(style);

  function say(type, payload) {
    var event = Object.assign({ type: type }, payload || {});
    console.log(MARK + JSON.stringify(event));
  }
  function cssEscape(s) {
    return window.CSS && window.CSS.escape ? window.CSS.escape(s) : String(s).replace(/([^\\w-])/g, '\\\\$1');
  }
  /** '#id' for an element with an id, else a path from body with :nth-of-type where the tag repeats. */
  function pathOf(el) {
    if (el.id) return '#' + cssEscape(el.id);
    var parts = [];
    for (var e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      var name = e.tagName.toLowerCase();
      if (e.id) { parts.unshift('#' + cssEscape(e.id)); return parts.join(' > '); }
      var same = 0, index = 0;
      var kids = e.parentElement ? e.parentElement.children : [];
      for (var i = 0; i < kids.length; i += 1) {
        if (kids[i].tagName === e.tagName) { same += 1; if (kids[i] === e) index = same; }
      }
      parts.unshift(same > 1 ? name + ':nth-of-type(' + index + ')' : name);
    }
    parts.unshift('body');
    return parts.join(' > ');
  }
  function textOf(el, max) {
    var copy = el.cloneNode(true);
    var brs = copy.querySelectorAll('br');
    for (var i = 0; i < brs.length; i += 1) brs[i].replaceWith(' ');
    return String(copy.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, max || 200);
  }
  function locatorOf(el) {
    return { src: el.getAttribute('data-orkosi-src') || null, path: pathOf(el), text: textOf(el), tag: el.tagName.toLowerCase() };
  }
  function describe(el) {
    var r = el.getBoundingClientRect();
    var l = locatorOf(el);
    return { locator: l, tag: l.tag, text: l.text, rect: { x: r.left, y: r.top, width: r.width, height: r.height } };
  }
  function find(locator) {
    if (!locator) return null;
    if (locator.src) {
      var stamped = document.querySelector('[data-orkosi-src="' + String(locator.src).replace(/"/g, '\\\\"') + '"]');
      if (stamped) return stamped;
    }
    try { return locator.path ? document.querySelector(locator.path) : null; } catch (e) { return null; }
  }
  /** Whether the element holds words of its own (not only through its children): the text tool edits these. */
  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    return false;
  }
  function target(ev) {
    var el = ev.target;
    if (!el || el.nodeType !== 1) el = el && el.parentElement;
    if (!el || el === document.body || el === root) return null;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.id === 'orkosi-visual-style') return null;
    if (el.closest('[data-orkosi-messenger],[data-orkosi-kit-messenger]')) return null;
    return el;
  }
  function unhighlight(kind) {
    var marked = document.querySelectorAll('[data-orkosi-hl="' + kind + '"]');
    for (var i = 0; i < marked.length; i += 1) marked[i].removeAttribute('data-orkosi-hl');
  }
  function select(el) {
    unhighlight('selected');
    state.selected = el;
    if (el) { el.setAttribute('data-orkosi-hl', 'selected'); say('select', { element: describe(el) }); }
    else say('select', { element: null });
  }
  function caretToEnd(host) {
    var sel = window.getSelection ? window.getSelection() : null;
    if (!sel) return;
    var range = document.createRange();
    range.selectNodeContents(host);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  function startEdit(el) {
    if (state.edit && state.edit.el === el) return;
    finishEdit(true);
    select(el);
    state.edit = { el: el, old: textOf(el, EDIT_MAX), locator: locatorOf(el) };
    el.setAttribute('contenteditable', 'true');
    if (typeof el.focus === 'function') el.focus();
    caretToEnd(el);
  }
  function finishEdit(keep) {
    var ed = state.edit;
    if (!ed) return;
    state.edit = null;
    ed.el.removeAttribute('contenteditable');
    var now = textOf(ed.el, EDIT_MAX);
    if (!keep) ed.el.textContent = ed.old;
    else if (now !== ed.old) say('text', { locator: ed.locator, old: ed.old, new: now });
  }
  function setTool(tool) {
    var next = ${JSON.stringify(TOOLS)}.indexOf(tool) >= 0 ? tool : 'off';
    if (next !== 'text') finishEdit(true);
    state.tool = next;
    root.setAttribute('data-orkosi-tool', next);
    if (next === 'off') { unhighlight('hover'); unhighlight('selected'); state.hovered = state.selected = null; }
  }
  function onMove(ev) {
    if (state.tool === 'off' || state.edit) return;
    var el = target(ev);
    if (el === state.hovered) return;
    unhighlight('hover');
    state.hovered = el;
    if (el && el !== state.selected) el.setAttribute('data-orkosi-hl', 'hover');
  }
  function onClick(ev) {
    if (state.tool === 'off') return;
    var el = target(ev);
    if (state.edit && el && state.edit.el.contains(el)) return; // a click inside the words being edited
    ev.preventDefault();
    ev.stopPropagation();
    if (!el) { finishEdit(true); return; }
    if (state.tool === 'text' && hasOwnText(el)) startEdit(el);
    else { finishEdit(true); select(el); }
  }
  function onKeyDown(ev) {
    if (state.edit) {
      if (ev.key === 'Escape') { ev.preventDefault(); finishEdit(false); return; }
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finishEdit(true); return; }
      return;
    }
    if (ev.key === 'Escape' && state.tool !== 'off') say('escape');
  }
  function onBlur(ev) {
    if (state.edit && ev.target === state.edit.el) finishEdit(true);
  }
  function onSubmit(ev) {
    if (state.tool !== 'off') ev.preventDefault();
  }
  function onPaste(ev) {
    if (!state.edit || !ev.clipboardData) return;
    ev.preventDefault();
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    var range = sel.getRangeAt(0);
    range.deleteContents();
    var node = document.createTextNode(ev.clipboardData.getData('text/plain'));
    range.insertNode(node);
    sel.collapse(node, node.length);
  }
  document.addEventListener('mouseover', onMove, true);
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('blur', onBlur, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('paste', onPaste, true);

  window.__orkosiVisual = {
    setTool: setTool,
    /** Puts a kept edit on the page again (after a reload), or takes it back: true when the element was found. */
    apply: function (change, revert) {
      var el = find(change && change.locator);
      if (!el || change.kind !== 'text') return false;
      el.textContent = revert ? change.old : change.new;
      return true;
    },
    selected: function () { return state.selected ? describe(state.selected) : null; },
    ready: function () { say('ready', { page: window.location.pathname, url: window.location.href, title: document.title || '' }); }
  };
  window.__orkosiVisual.ready();
})();`;
}

/**
 * The event a console line of the page carries, or null for any other line (the page's own logging).
 * @param {unknown} message
 * @returns {{ type: string, [k: string]: any }|null}
 */
function eventOf(message) {
  if (typeof message !== 'string' || !message.startsWith(MARK)) return null;
  try {
    const event = JSON.parse(message.slice(MARK.length));
    return event && typeof event === 'object' && typeof event.type === 'string' ? event : null;
  } catch {
    return null;
  }
}

/** A text change as the page reported it, or null when the shape is not one the bridge sends. */
function textChangeOf(event) {
  if (!event || event.type !== 'text' || !event.locator || typeof event.locator !== 'object') return null;
  const { locator } = event;
  if (typeof event.old !== 'string' || typeof event.new !== 'string' || event.old === event.new) return null;
  return {
    kind: 'text',
    locator: {
      src: typeof locator.src === 'string' ? locator.src.slice(0, 300) : null,
      path: typeof locator.path === 'string' ? locator.path.slice(0, 2000) : '',
      text: typeof locator.text === 'string' ? locator.text.slice(0, 200) : '',
      tag: typeof locator.tag === 'string' ? locator.tag.slice(0, 40).toLowerCase() : 'element',
    },
    old: event.old.slice(0, EDIT_MAX),
    new: event.new.slice(0, EDIT_MAX),
  };
}

module.exports = { bridgeScript, eventOf, textChangeOf, MARK, TOOLS, EDIT_MAX };
