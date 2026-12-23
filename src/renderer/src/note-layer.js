/**
 * note-layer.js — review notes inside the code editor (editor.js): a "+" beside the line the mouse is on, and room
 * under a line for a note or for the field one is written in. What stands in that room is drawn by React
 * (ReviewNotes.jsx); this only keeps it at its line while the text changes.
 */
import { RangeSet, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, ViewPlugin, WidgetType, gutter } from '@codemirror/view';
import { getSelectionEndLine, orderLineRange, remapDraft, toLineTarget } from './review-lines.js';

const setZones = StateEffect.define();
const setHovered = StateEffect.define();

class Zone extends WidgetType {
  constructor(key, host) {
    super();
    this.key = key;
    this.host = host;
  }
  eq(other) {
    return other.host === this.host;
  }
  toDOM() {
    return this.host;
  }
  ignoreEvent() {
    return true; // its buttons and its field are React's
  }
  get estimatedHeight() {
    return 64;
  }
}

/** The zones as they stand: which one is at which line now. */
const zoneField = StateField.define({
  create: () => Decoration.none,
  update(zones, tr) {
    let next = zones.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setZones)) continue;
      const doc = tr.newDoc;
      next = Decoration.set(
        effect.value.map(({ key, line, host }) =>
          Decoration.widget({ widget: new Zone(key, host), block: true, side: 1 }).range(
            doc.line(Math.min(Math.max(1, line), doc.lines)).to,
          ),
        ),
        true,
      );
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const plus = new (class extends GutterMarker {
  toDOM() {
    const mark = document.createElement('span');
    mark.className = 'note-plus';
    mark.title = 'Write a note on this line';
    return mark;
  }
})();

const hoverField = StateField.define({
  create: () => null, // where the line the mouse is on starts
  update(at, tr) {
    let next = at === null ? null : tr.changes.mapPos(at);
    for (const effect of tr.effects) if (effect.is(setHovered)) next = effect.value;
    return next;
  },
});

const hovering = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view;
      this.move = (event) => {
        if (event.target.closest?.('.note-zone')) return this.say(null);
        const block = view.lineBlockAtHeight(event.clientY - view.documentTop);
        return this.say(view.state.doc.lineAt(block.from).from);
      };
      this.leave = () => this.say(null);
      view.dom.addEventListener('mousemove', this.move);
      view.dom.addEventListener('mouseleave', this.leave);
      // a note that grows (its words are changed, a longer one is written) moves the lines under it
      this.sizes = new ResizeObserver(() => view.requestMeasure());
      this.watch();
    }
    say(at) {
      if (this.view.state.field(hoverField) !== at) this.view.dispatch({ effects: setHovered.of(at) });
    }
    watch() {
      this.sizes.disconnect();
      for (const { host } of zonesOf(this.view)) this.sizes.observe(host);
    }
    update(update) {
      if (update.startState.field(zoneField) !== update.state.field(zoneField)) this.watch();
    }
    destroy() {
      this.sizes.disconnect();
      this.view.dom.removeEventListener('mousemove', this.move);
      this.view.dom.removeEventListener('mouseleave', this.leave);
    }
  },
);

function zonesOf(view) {
  const found = [];
  const field = view.state.field(zoneField, false);
  if (!field) return found;
  for (let at = field.iter(); at.value; at.next()) {
    const { key, host } = at.value.spec.widget;
    found.push({ key, host, line: view.state.doc.lineAt(at.from).number });
  }
  return found;
}

/** The lines a note is about: the selected ones when the line is one of them, else that line. */
export function linesAt(view, line = null) {
  const { from, to, head } = view.state.selection.main;
  const first = view.state.doc.lineAt(from);
  const last = view.state.doc.lineAt(to);
  const end = getSelectionEndLine({
    startLineNumber: first.number,
    endLineNumber: last.number,
    endColumn: to - last.from + 1,
  });
  const at = line ?? view.state.doc.lineAt(head).number;
  if (from !== to && (line === null || (line >= first.number && line <= end))) return toLineTarget(orderLineRange(first.number, end));
  return toLineTarget(orderLineRange(at, at));
}

/** @param {{ onAdd: (lines: { lineNumber: number, startLine?: number }) => void }} opts */
export function noteLayer({ onAdd }) {
  return [
    zoneField,
    hoverField,
    hovering,
    gutter({
      class: 'cm-note-gutter',
      markers: (view) => {
        const at = view.state.field(hoverField);
        return at === null ? RangeSet.empty : RangeSet.of([plus.range(at)]);
      },
      initialSpacer: () => plus,
      domEventHandlers: {
        mousedown(view, block, event) {
          event.preventDefault();
          onAdd(linesAt(view, view.state.doc.lineAt(block.from).number));
          return true;
        },
      },
    }),
  ];
}

/**
 * Puts these zones into the editor. One that is `floating` (a note being written) and stands in it already stays
 * where the text carried it. @param {{ key: string, line: number, host: HTMLElement, floating?: boolean }[]} zones
 */
export function placeZones(view, zones) {
  const now = new Map(zonesOf(view).map((z) => [z.key, z.line]));
  view.dispatch({ effects: setZones.of(zones.map((z) => (z.floating && now.has(z.key) ? { ...z, line: now.get(z.key) } : z))) });
}

/** The line a zone is under now, or null. */
export const lineOfZone = (view, key) => zonesOf(view).find((z) => z.key === key)?.line ?? null;

/** For a text that is replaced as a whole: the zones put back at the lines they were under. */
export function carryZones(view, nextText) {
  const zones = zonesOf(view);
  if (!zones.length) return [];
  const before = view.state.doc.toString().split('\n');
  const after = nextText.split(/\r\n|\n/);
  return [setZones.of(zones.map((z) => ({ ...z, line: remapDraft({ lineNumber: z.line }, before, after).lineNumber })))];
}
