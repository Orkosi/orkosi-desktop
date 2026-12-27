/**
 * _blog-toolbar.jsx — the writing toolbar over the article's text: headings, bold, italic, a link, lists, a quote
 * and a picture from the product's media, each an edit of the text in the box (Markdown, as the article is kept),
 * at the place the person is writing. The box keeps the focus and the words stay selected after a press.
 *
 * Native to this app: no editor dependency. The edits themselves are _blog-helpers.js markdownEdit (tested).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../kit.jsx';
import { markdownEdit } from './_blog-helpers.js';
import { LinkAsk } from './_blog-dialogs.jsx';
import PickPicture from './_picture.jsx';

const TOOLS = [
  { kind: 'h2', label: 'Heading', icon: 'heading-2' },
  { kind: 'h3', label: 'Smaller heading', icon: 'heading-3' },
  { kind: 'bold', label: 'Bold', icon: 'bold' },
  { kind: 'italic', label: 'Italic', icon: 'italic' },
  { kind: 'link', label: 'Link', icon: 'link' },
  { kind: 'bullets', label: 'Bulleted list', icon: 'list' },
  { kind: 'numbers', label: 'Numbered list', icon: 'list-ordered' },
  { kind: 'quote', label: 'Quote', icon: 'quote' },
  { kind: 'image', label: 'Picture', icon: 'image' },
];

/**
 * @param {{ box: { current: HTMLTextAreaElement|null }, value: string, onChange: (text: string) => void, disabled?: boolean }} props
 *   `box` is the ref of the textarea the toolbar writes in.
 */
export default function Toolbar({ box, value, onChange, disabled = false }) {
  const [ask, setAsk] = useState(null); // { kind: 'link'|'image', start, end }
  const selection = () => {
    const el = box.current;
    return el ? [el.selectionStart ?? 0, el.selectionEnd ?? 0] : [value.length, value.length];
  };
  // Restore the selection as soon as the edited value is in the textarea. A deferred
  // frame could replace a new selection the writer made for the next toolbar action.
  const pending = useRef(null);
  useLayoutEffect(() => {
    const out = pending.current;
    pending.current = null;
    const el = box.current;
    if (!el || !out || out.text !== value) return;
    el.focus();
    el.setSelectionRange(out.start, out.end);
  }, [box, value]);
  const apply = (kind, start, end, extra) => {
    const out = markdownEdit(value, start, end, kind, extra);
    pending.current = out;
    onChange(out.text);
  };
  const press = (kind) => {
    const [start, end] = selection();
    if (kind === 'link' || kind === 'image') return setAsk({ kind, start, end });
    return apply(kind, start, end);
  };
  return (
    <>
      <div className="bl-tools" role="toolbar" aria-label="Format the text" onMouseDown={(e) => e.preventDefault()}>
        {TOOLS.map((t) => (
          <button
            key={t.kind}
            type="button"
            className="btn btn-sm btn-ghost bl-tool"
            aria-label={t.label}
            title={t.label}
            disabled={disabled}
            onClick={() => press(t.kind)}
          >
            <Icon name={t.icon} />
          </button>
        ))}
      </div>
      {ask?.kind === 'link' && (
        <LinkAsk
          words={value.slice(ask.start, ask.end)}
          onClose={() => setAsk(null)}
          onPick={(url) => {
            apply('link', ask.start, ask.end, { url });
            setAsk(null);
          }}
        />
      )}
      {ask?.kind === 'image' && (
        <PickPicture
          onClose={() => setAsk(null)}
          onPick={(url, alt) => {
            apply('image', ask.start, ask.end, { url, alt });
            setAsk(null);
          }}
        />
      )}
    </>
  );
}
