/**
 * _parts.jsx: what the e-mail screens share. An e-mail's HTML is read as text here and is never put into the page
 * as markup: a message comes from anyone, and the app's window is not the place to run what a stranger wrote.
 */
import { useMemo } from 'react';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Failed, Field, Icon, Loading, Out, Table } from '../../kit.jsx';
import './email.css';

/** The id the hub's own routes know the product by (`/apps/:id/mailbox`, `/customer-apps/:id/email`), or null. */
export function useHub() {
  const { product, reloadProducts } = useOrkosi();
  return { hub: product?.appId ?? null, reload: reloadProducts };
}

/** What is said of a product that has no hub address. */
export function HubState({ state: { reload } }) {
  return <Failed error={{ message: 'This product has no e-mail of its own yet.' }} onRetry={reload} />;
}

/** Draws its children once the product's hub address is known: `<WithHub>{(hub) => …}</WithHub>`. */
export function WithHub({ children }) {
  const state = useHub();
  return state.hub ? children(state.hub) : <HubState state={state} />;
}

const SKIP = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG']);
const BLOCK = new Set([
  'P',
  'DIV',
  'TR',
  'TABLE',
  'UL',
  'OL',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'HR',
  'PRE',
  'SECTION',
]);

/** The words of an HTML body, with its line breaks and the address of each link. Nothing in it is run or fetched. */
export function htmlToText(html) {
  const source = String(html || '');
  if (!source.trim()) return '';
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const walk = (node) => {
    if (node.nodeType === 3) return node.nodeValue.replace(/\s+/g, ' ');
    if (node.nodeType !== 1 || SKIP.has(node.tagName.toUpperCase())) return '';
    if (/display\s*:\s*none/i.test(node.getAttribute('style') || '')) return '';
    const tag = node.tagName.toUpperCase();
    if (tag === 'BR') return '\n';
    if (tag === 'IMG') return node.getAttribute('alt') ? `[${node.getAttribute('alt')}]` : '';
    let inside = [...node.childNodes].map(walk).join('');
    const href = tag === 'A' ? node.getAttribute('href') || '' : '';
    if (/^(https?:|mailto:|\{\{)/i.test(href) && !inside.includes(href)) inside = `${inside.trim()} (${href})`;
    if (tag === 'LI') inside = `- ${inside.trim()}`;
    if (tag === 'TD' || tag === 'TH') return `${inside} `;
    return BLOCK.has(tag) ? `\n${inside}\n` : inside;
  };
  return walk(doc.body)
    .replace(/[ \t\u00a0\u200c\u200b\ufeff]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Text with its web addresses made pressable: the whole address is shown, and it opens in the browser. */
export function PlainText({ text }) {
  const parts = useMemo(() => String(text || '').split(/(https?:\/\/[^\s<>"')\]]+)/g), [text]);
  return (
    <div className="em-text">
      {parts.map((part, n) =>
        n % 2 ? (
          <Out key={n} href={part}>
            {part}
          </Out>
        ) : (
          part
        ),
      )}
    </div>
  );
}

/** An e-mail as it reads: from, subject and its words. `text` wins; an HTML body is read as text. */
export function MailText({ from, to, subject, text, html, label = 'The e-mail' }) {
  const words = useMemo(() => (String(text || '').trim() ? String(text) : htmlToText(html)), [text, html]);
  return (
    <article className="em-mail" aria-label={label}>
      {(from || to || subject) && (
        <header>
          {from && <span className="muted">From {from}</span>}
          {to && <span className="muted">To {to}</span>}
          {subject && <strong>{subject}</strong>}
        </header>
      )}
      {words ? <PlainText text={words} /> : <p className="muted">This e-mail has no words in it.</p>}
    </article>
  );
}

/** "1 to 50 of 230" and the way to the next page; nothing when everything is on the page. */
export function Pager({ offset, limit, shown, total, more, onOffset }) {
  const next = more ?? (total !== null && total !== undefined && offset + shown < total);
  if (!offset && !next) return null;
  return (
    <div className="em-pager">
      <span className="muted">
        {shown ? `${offset + 1} to ${offset + shown}` : 'Nothing more'}
        {total ? ` of ${Number(total).toLocaleString()}` : ''}
      </span>
      <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => onOffset(Math.max(0, offset - limit))}>
        <Icon name="arrow-left" /> Before
      </button>
      <button type="button" className="btn btn-sm" disabled={!next} onClick={() => onOffset(offset + limit)}>
        Next <Icon name="arrow-right" />
      </button>
    </div>
  );
}

/** A choice from a list: `options` are `[value, words]`. With `label` it is a labelled field, else its name is said. */
export function Pick({ label, name, hint, value, onChange, options, disabled }) {
  const select = (
    <select
      className="input select"
      aria-label={label ? undefined : name}
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map(([id, words]) => (
        <option key={id} value={id}>
          {words}
        </option>
      ))}
    </select>
  );
  return label ? (
    <Field label={label} hint={hint}>
      {select}
    </Field>
  ) : (
    select
  );
}

/** A labelled line of text (or several with `rows`). */
export function Text({ label, hint, error, value, onChange, rows, mono, ...rest }) {
  const Tag = rows ? 'textarea' : 'input';
  return (
    <Field label={label} hint={hint} error={error}>
      <Tag
        className={`input ${rows ? 'em-area' : ''} ${mono ? 'mono' : ''}`}
        value={value ?? ''}
        rows={rows}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </Field>
  );
}

/** A box that says something about what is under it. */
export function Note({ tone = 'info', title, children, action }) {
  return (
    <div className={`em-note is-${tone}`} role={tone === 'bad' ? 'alert' : 'note'}>
      <Icon name={tone === 'ok' ? 'circle-check' : tone === 'info' ? 'info' : 'circle-alert'} />
      <div>
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** A tick with its words. */
export const Tick = ({ checked, onChange, children, label, disabled }) => (
  <label className="em-tick">
    <input type="checkbox" aria-label={label} checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    {children && <span>{children}</span>}
  </label>
);

/** Words typed with commas between them, as a list. */
export const wordsToList = (text) => [
  ...new Set(
    String(text || '')
      .split(/[,\n]/)
      .map((w) => w.trim())
      .filter(Boolean),
  ),
];

/** "1 person", "12 people". */
export const count = (n, one, many) => `${Number(n || 0).toLocaleString()} ${Number(n) === 1 ? one : many}`;

/** Asks the person for a file of their computer: `onFile(file)`. */
export function FileButton({ children, accept = '.csv,.txt', onFile, disabled }) {
  return (
    <label className={`btn btn-sm em-file ${disabled ? 'is-off' : ''}`}>
      <Icon name="upload" /> {children}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // (the same file can be chosen again)
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

const FOUND = { true: ['Found', 'ok'], false: ['Not found yet', 'warn'], null: ['Not checked', 'muted'] };
/** DNS records to publish, each with its state and a way to copy it. */
export function DnsTable({ records }) {
  return (
    <Table
      label="DNS records"
      rows={records}
      keyOf={(r, n) => `${r.type}-${r.name}-${n}`}
      empty="No record to show."
      cols={[
        {
          key: 'type',
          label: 'Type',
          render: (r) => `${r.type}${r.priority !== null && r.priority !== undefined ? ` (${r.priority})` : ''}`,
        },
        { key: 'name', label: 'Name', mono: true, render: (r) => <span className="em-cell">{r.name}</span> },
        { key: 'value', label: 'Value', mono: true, render: (r) => <span className="em-cell">{r.value}</span> },
        {
          key: 'found',
          label: 'State',
          render: (r) => {
            const [words, tone] = FOUND[String(r.found ?? null)] || FOUND.null;
            return <Badge tone={tone}>{words}</Badge>;
          },
        },
        { key: 'copy', label: '', render: (r) => <Copy text={r.value} label="Copy value" /> },
      ]}
    />
  );
}
