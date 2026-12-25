/**
 * editor.js — the code editor of the Build place (CodeMirror 6): a file of a workspace, coloured by its language,
 * and when it changed, the change drawn in the same view (removed lines above the new ones) while it stays editable.
 * The colours are the app's own tokens (styles.css), so it follows the light and the dark look.
 */
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { unifiedMergeView } from '@codemirror/merge';
import { tags as t } from '@lezer/highlight';
import { carryZones, lineOfZone, linesAt, placeZones } from './note-layer.js';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { yaml } from '@codemirror/lang-yaml';

const LANGUAGES = {
  js: () => javascript({ jsx: true }),
  jsx: () => javascript({ jsx: true }),
  mjs: () => javascript(),
  cjs: () => javascript(),
  ts: () => javascript({ typescript: true }),
  tsx: () => javascript({ typescript: true, jsx: true }),
  json: json,
  css: css,
  scss: css,
  html: html,
  htm: html,
  vue: html,
  svelte: html,
  md: markdown,
  mdx: markdown,
  py: python,
  yml: yaml,
  yaml: yaml,
};

/** The language of a file by the end of its name (none: plain text). */
export function languageOf(file) {
  const made = LANGUAGES[String(file).split('.').pop().toLowerCase()];
  return made ? made() : [];
}

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '12.5px', color: 'var(--term-fg)', backgroundColor: 'var(--term-bg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--primary)' },
  '.cm-cursor': { borderLeftColor: 'var(--primary)' },
  '.cm-gutters': { backgroundColor: 'var(--term-bg)', color: 'var(--muted)', border: '0' },
  '.cm-activeLine': { backgroundColor: 'var(--hover)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--hover)', color: 'var(--text)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--term-selection)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--active)' },
  '.cm-panels': { backgroundColor: 'var(--card)', color: 'var(--text)' },
  '.cm-tooltip': { backgroundColor: 'var(--card)', color: 'var(--text)', border: '1px solid var(--border)' },
  // the change: new lines tinted, the lines they replaced shown above them
  '&.cm-merge-b .cm-changedLine, .cm-changedLine': { backgroundColor: 'var(--code-added)' },
  '&.cm-merge-b .cm-changedText, .cm-changedText': { background: 'var(--code-added-strong)' },
  '.cm-deletedChunk': { backgroundColor: 'var(--code-removed)', paddingLeft: '6px' },
  '.cm-deletedChunk .cm-deletedText, .cm-deletedText': { background: 'var(--code-removed-strong)' },
  '.cm-changeGutter': { width: '3px', paddingLeft: '0' },
  '&.cm-merge-b .cm-changedLineGutter, .cm-changedLineGutter': { background: 'var(--accent)' },
  '.cm-deletedLineGutter': { background: 'var(--danger)' },
  '.cm-collapsedLines': { color: 'var(--muted)', background: 'var(--bg)' },
});

const colours = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword], color: 'var(--code-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--code-number)' },
  { tag: [t.comment, t.meta], color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.className, t.typeName], color: 'var(--code-name)' },
  { tag: [t.tagName, t.attributeName, t.propertyName], color: 'var(--code-tag)' },
  { tag: [t.heading, t.strong], fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: [t.link, t.url], color: 'var(--primary)', textDecoration: 'underline' },
  { tag: t.invalid, color: 'var(--danger)' },
]);

/**
 * Draws an editor into `parent`.
 * @param {{ parent: HTMLElement, path: string, text: string, base?: string|null, readOnly?: boolean,
 *   onChange?: (dirty: boolean) => void, onSave?: () => void, extensions?: any[], collapse?: boolean }} opts
 *   `base`: the text the change is drawn against; `collapse`: long stretches without a change are drawn as one line
 * @returns {{ text: () => string, setText: (text: string) => void, setBase: (base: string|null) => void,
 *   goTo: (line: number) => void, focus: () => void, destroy: () => void }}
 */
export function createEditor({
  parent,
  path,
  text,
  base = null,
  readOnly = false,
  onChange = () => {},
  onSave = () => {},
  extensions = [],
  collapse = false,
}) {
  const change = new Compartment();
  const changeOf = (was) =>
    typeof was === 'string'
      ? unifiedMergeView({
          original: was,
          mergeControls: false,
          gutter: true,
          syntaxHighlightDeletions: false,
          ...(collapse ? { collapseUnchanged: { margin: 3, minSize: 4 } } : {}),
        })
      : [];
  // a file that came with Windows line ends keeps them
  const lineEnd = text.includes('\r\n') ? '\r\n' : '\n';
  let saved = text;
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        extensions,
        basicSetup,
        keymap.of([
          indentWithTab,
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              onSave();
              return true;
            },
          },
        ]),
        EditorState.lineSeparator.of(lineEnd),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        languageOf(path),
        syntaxHighlighting(colours),
        theme,
        change.of(changeOf(base)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.sliceDoc() !== saved);
        }),
      ],
    }),
  });
  return {
    text: () => view.state.sliceDoc(),
    /** The file changed on the disk (the coding tool wrote it): shown, with the place in the file kept. */
    setText(next) {
      saved = next;
      if (next === view.state.sliceDoc()) return onChange(false);
      const top = view.scrollDOM.scrollTop;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, effects: carryZones(view, next) });
      view.scrollDOM.scrollTop = top;
      return onChange(false);
    },
    /** A slow save acknowledges only the text sent. Keep later edits dirty. */
    markSaved(written) {
      saved = written;
      onChange(view.state.sliceDoc() !== saved);
    },
    setBase: (was) => view.dispatch({ effects: change.reconfigure(changeOf(was)) }),
    /** Shows a line of the file (the first is 1) with the cursor at its start. */
    goTo(line, column = 1) {
      const row = view.state.doc.line(Math.min(Math.max(1, line | 0), view.state.doc.lines));
      const at = Math.min(row.to, row.from + Math.max(0, (column | 0) - 1));
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
    },
    /** The lines the cursor or the selection is on (the first line of the file is 1). */
    where() {
      const range = view.state.selection.main;
      return { from: view.state.doc.lineAt(range.from).number, to: view.state.doc.lineAt(range.to).number };
    },
    /** The review notes shown under their lines (note-layer.js), and the lines one is written about. */
    setZones: (zones) => placeZones(view, zones),
    lineOfZone: (key) => lineOfZone(view, key),
    noteLines: () => linesAt(view),
    linesText: (from, to) => {
      const { doc } = view.state;
      return doc.sliceString(doc.line(Math.min(from, doc.lines)).from, doc.line(Math.min(to, doc.lines)).to, '\n');
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
