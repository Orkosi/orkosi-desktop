/**
 * _parts.jsx: what the Communications screens share beyond the kit: the id of the product's own app (the routes of
 * chats, leads, CRM, bookings and help want it), lists read page by page, a form written as a list of its
 * fields, a conversation, and files sent and received.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../../../desktop.js';
import { api, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Modal, Page, Picture, Toggle, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import './comms.css';

/** Wraps a screen that is about the product's own app: it is drawn once that app exists. */
export function withApp(Screen) {
  return function AppScreen() {
    const { product } = useOrkosi();
    if (product?.appId) return <Screen key={product.appId} app={product.appId} />;
    return (
      <Page>
        <Empty icon="package-open" title="This product has no app of its own yet">
          Once it is built, what its visitors send you is here.
        </Empty>
      </Page>
    );
  };
}

/**
 * A long list, one page after another: `more()` reads the next one, a reload reads again all that is shown.
 * @param {(page: { limit: number, offset: number }) => Promise<any>} read
 */
export function usePages(read, deps, { size = 50, every = 0, names = [], live = null } = {}) {
  const [count, setCount] = useState(1);
  const key = JSON.stringify(deps);
  const last = useRef(key);
  // (another filter starts again from the first page)
  const pages = last.current === key ? count : 1;
  useEffect(() => {
    if (last.current !== key) {
      last.current = key;
      setCount(1);
    }
  }, [key]);
  const state = useLoad(() => Promise.all(Array.from({ length: pages }, (_, n) => read({ limit: size, offset: n * size }))), [key, pages], {
    every,
    live,
  });
  const seen = new Set();
  const rows = (state.data || [])
    .flatMap((b) => listOf(b, ...names))
    .filter((r) => r.id === undefined || (!seen.has(r.id) && seen.add(r.id)));
  const total = totalOf(state.data?.[0]) ?? rows.length;
  return { ...state, rows, total, meta: state.data?.[0]?.meta || {}, first: state.data?.[0], more: () => setCount(pages + 1) };
}

export const More = ({ list }) =>
  list.rows.length > 0 && list.total > list.rows.length ? (
    <div className="cm-more">
      <button type="button" className="btn btn-sm" disabled={list.loading} onClick={list.more}>
        Show more ({fmt.num(list.total - list.rows.length)} left)
      </button>
    </div>
  ) : null;

// ── forms ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const two = (n) => String(n).padStart(2, '0');
/** A moment as the box of a date and a time wants it, in this computer's time. */
export const localInput = (value) => {
  const d = value ? new Date(value) : new Date();
  return Number.isNaN(d.getTime())
    ? ''
    : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};
export const dayOf = (value = new Date()) => localInput(value).slice(0, 10);
export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayOf(d);
};
/** A list written in one box, separated by commas or lines. */
export const wordsOf = (text) =>
  String(text || '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
/** A key that makes a repeated press one request at the server. */
export const pressKey = () => crypto.randomUUID();

function Control({ f, value, set }) {
  const common = { required: f.required, placeholder: f.placeholder, disabled: f.disabled };
  if (f.type === 'area')
    return (
      <textarea
        className="textarea input"
        rows={f.rows || 4}
        maxLength={f.max}
        value={value ?? ''}
        {...common}
        onChange={(e) => set(e.target.value)}
      />
    );
  if (f.type === 'select')
    return (
      <select className="select" value={value ?? ''} disabled={f.disabled} required={f.required} onChange={(e) => set(e.target.value)}>
        {f.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    );
  const type = { number: 'number', money: 'number', date: 'date', datetime: 'datetime-local', time: 'time' }[f.type] || f.type || 'text';
  return (
    <input
      className="input"
      type={type}
      step={f.type === 'money' ? '0.01' : f.step}
      min={f.min}
      max={type === 'number' ? f.max : undefined}
      maxLength={type === 'text' ? f.max : undefined}
      value={value ?? ''}
      {...common}
      onChange={(e) => set(e.target.value)}
    />
  );
}

/** The choices of a list as boxes to tick: `value` is the ids ticked. */
export const Checks = ({ options, value = [], onChange }) => (
  <div className="cm-checks">
    {options.map((o) => (
      <label key={o.id}>
        <input
          type="checkbox"
          checked={value.includes(o.id)}
          disabled={o.disabled}
          onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((v) => v !== o.id))}
        />
        {o.label}
      </label>
    ))}
  </div>
);

/** The fields of a form, one under the other: `[{ key, label, type, hint, options, required }]`. */
export function Fields({ fields, values, set }) {
  return fields.filter(Boolean).map((f) =>
    f.type === 'toggle' ? (
      <Toggle key={f.key} checked={values[f.key]} label={f.label} hint={f.hint} disabled={f.disabled} onChange={(v) => set(f.key, v)} />
    ) : f.type === 'checks' ? (
      <fieldset key={f.key} className="ok-field" aria-label={f.label}>
        <span className="ok-field-label">{f.label}</span>
        {f.options.length ? (
          <Checks options={f.options} value={values[f.key] || []} onChange={(v) => set(f.key, v)} />
        ) : (
          <span className="muted">{f.none || 'Nothing to choose from yet.'}</span>
        )}
        {f.hint && <span className="muted">{f.hint}</span>}
      </fieldset>
    ) : (
      <Field key={f.key} label={f.label} hint={f.hint}>
        <Control f={f} value={values[f.key]} set={(v) => set(f.key, v)} />
      </Field>
    ),
  );
}

/** What was written, as the server takes it: a number is a number, an amount is in cents, an empty box is null. */
export function valuesOf(fields, values) {
  const out = {};
  for (const f of fields.filter(Boolean)) {
    const v = values[f.key];
    if (f.type === 'toggle') out[f.key] = Boolean(v);
    else if (f.type === 'checks') out[f.key] = v || [];
    else if (v === '' || v === undefined || v === null) out[f.key] = f.empty === undefined ? null : f.empty;
    else if (f.type === 'number' || f.number) out[f.key] = Number(v);
    else if (f.type === 'money') out[f.key] = Math.round(Number(v) * 100);
    else if (f.type === 'datetime') out[f.key] = new Date(v).toISOString();
    else out[f.key] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

const startOf = (fields, start) => {
  const out = { ...start };
  for (const f of fields.filter(Boolean)) {
    if (f.type === 'money' && typeof out[f.key] === 'number') out[f.key] = (out[f.key] / 100).toFixed(2);
    if (f.type === 'datetime' && out[f.key]) out[f.key] = localInput(out[f.key]);
    if (f.type === 'date' && out[f.key]) out[f.key] = String(out[f.key]).slice(0, 10);
    if (f.type === 'select' && (out[f.key] === undefined || out[f.key] === null)) out[f.key] = f.options[0]?.id ?? '';
  }
  return out;
};

/**
 * A window with a form. `fields` is the list, or a function of what is written so far. `onSave(values)` does it; a
 * refusal stays in the window, in the server's own words, with everything that was written.
 */
export function FormModal({ title, hint, fields, start = {}, yes = 'Save', wide, danger, onSave, onClose, children }) {
  const listFor = useCallback((v) => (typeof fields === 'function' ? fields(v) : fields), [fields]);
  const [values, setValues] = useState(() => startOf(listFor(start), start));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = listFor(values);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await onSave(valuesOf(shown, values), values);
      if (out !== false) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} hint={hint} yes={yes} wide={wide} danger={danger} busy={busy} onClose={onClose} onSubmit={save}>
      <Fields fields={shown} values={values} set={(key, v) => setValues((old) => ({ ...old, [key]: v }))} />
      {typeof children === 'function' ? children(values, setValues) : children}
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/** A choice in a strip of filters. */
export const Pick = ({ label, value, onChange, options, disabled }) => (
  <select
    className="select select-sm"
    aria-label={label}
    value={value ?? ''}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value)}
  >
    {options.map((o) => (
      <option key={o.id} value={o.id}>
        {o.label}
      </option>
    ))}
  </select>
);

/** Who is writing: their name, else the start of their address, else a plain word. */
export const visitorName = (c) => c?.visitor_name || String(c?.visitor_email || '').split('@')[0] || 'Visitor';

// ── a conversation ────────────────────────────────────────────────────────────────────────────────────────────────

/** What was said, the newest at the end and in view: `[{ id, side: 'in'|'out'|'note', body, foot, hidden }]`. */
export function Said({ items, before, empty = 'Nothing was written here yet.' }) {
  const box = useRef(null);
  const newest = items.at(-1)?.id;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);
  return (
    <div className="cm-said" ref={box} aria-label="Messages">
      {before}
      {!items.length && <p className="muted">{empty}</p>}
      {items.map((m) => (
        <div key={m.id} className={`cm-msg is-${m.side} ${m.hidden ? 'is-hidden' : ''}`}>
          {m.body && <div className="cm-msg-body">{m.body}</div>}
          {m.more}
          <div className="cm-msg-foot">{m.foot}</div>
        </div>
      ))}
    </div>
  );
}

/** The reply box. Sent with its button, or with Command or Control and Enter; what was not sent stays written. */
export function Write({
  value,
  onChange,
  onSend,
  busy,
  disabled,
  label = 'Your reply',
  yes = 'Send',
  placeholder,
  tools,
  children,
  ready,
}) {
  const can = !busy && !disabled && (ready ?? Boolean(value.trim()));
  return (
    <form
      className="cm-write"
      onSubmit={(e) => {
        e.preventDefault();
        if (can) onSend();
      }}
    >
      {children}
      <textarea
        className="textarea input"
        aria-label={label}
        placeholder={placeholder || 'Write a reply'}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            if (can) onSend();
          }
        }}
      />
      <div className="row between">
        <div className="cm-filters">{tools}</div>
        <button type="submit" className="btn btn-sm btn-primary" disabled={!can}>
          {busy ? <Icon name="loader-circle" className="spin" /> : <Icon name="send" />} {yes}
        </button>
      </div>
    </form>
  );
}

// ── files and other services ──────────────────────────────────────────────────────────────────────────────────────

/** Keeps a file of Orkosi on this computer, where the person chooses, and says so. */
export function useSave() {
  const { toast } = useOrkosi();
  return useCallback(
    async (path, query, name) => {
      try {
        const out = await api.save(path, query, name);
        if (out?.saved) toast('Saved on this computer.', 'ok');
      } catch (err) {
        toast(err.message);
      }
    },
    [toast],
  );
}

/** A file somebody sent: a picture is shown, anything else is kept on this computer with a press. */
export function SentFile({ path, name, type, size }) {
  const save = useSave();
  return (
    <span className="cm-file">
      {/^image\//.test(type || '') && <Picture src={`/api${path}`} size={180} alt={name || 'A picture'} />}
      <button type="button" className="chip" title="Save it on this computer" onClick={() => save(path, undefined, name)}>
        <Icon name="paperclip" size={12} /> {name || 'A file'}
        {size ? ` (${fmt.bytes(size)})` : ''}
      </button>
    </span>
  );
}

/** A recording behind the session, played here once it was asked for. */
export function Recording({ path, query, label = 'Listen' }) {
  const [src, setSrc] = useState('');
  const { run, busy } = useAct();
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);
  if (src) return <audio controls autoPlay src={src} className="cm-audio" />;
  return (
    <button
      type="button"
      className="btn btn-sm"
      disabled={busy}
      onClick={async () => {
        const got = await run(() => api.file(path, query));
        if (got) setSrc(URL.createObjectURL(new Blob([got.data], { type: got.type })));
      }}
    >
      <Icon name="play" /> {label}
    </button>
  );
}

/** A button that chooses files of this computer. */
export function FileButton({ label, accept, multiple = false, disabled, onFiles, icon = 'upload' }) {
  const box = useRef(null);
  return (
    <>
      <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => box.current.click()}>
        <Icon name={icon} /> {label}
      </button>
      <input
        ref={box}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        aria-label={label}
        onChange={(e) => {
          const files = [...e.target.files];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

/** A step done on another service's own page: opened in the browser, then "I am done, look again". */
export function BrowserStep({ label, url, onAgain, primary = false }) {
  const { toast } = useOrkosi();
  const [out, setOut] = useState(false);
  const open = async () => {
    try {
      const address = typeof url === 'function' ? await url() : url;
      if (!address) return;
      await call('open:external', address);
      setOut(true);
    } catch (err) {
      toast(err.message);
    }
  };
  return (
    <span className="cm-actions">
      <button type="button" className={`btn btn-sm ${primary && !out ? 'btn-primary' : ''}`} onClick={open}>
        {label} <Icon name="external-link" size={12} />
      </button>
      {out && (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => onAgain()}>
          <Icon name="refresh-cw" /> I am done, look again
        </button>
      )}
    </span>
  );
}

/**
 * Doing something and reading again after it, with a question first where one is given: `act(work, doneText, question)`
 * answers what the server answered, or undefined when it was refused or not confirmed.
 */
export function useDo(after) {
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (work, done, question) => {
    if (question && !(await confirm(question))) return undefined;
    const out = await run(async () => (await work()) ?? true, done);
    if (out !== undefined) after?.(out);
    return out;
  };
  return { act, asking, busy };
}

/** A small button of a row or a toolbar. */
export const Btn = ({ children, icon, primary, danger, ...rest }) => (
  <button type="button" className={`btn btn-sm ${primary ? 'btn-primary' : ''} ${danger ? 'btn-danger' : ''}`} {...rest}>
    {icon && <Icon name={icon} />} {children}
  </button>
);
export const Bin = ({ label, ...rest }) => (
  <button type="button" className="icon-btn" aria-label={label} title={label} {...rest}>
    <Icon name="trash-2" />
  </button>
);

/** Two lines of a table's cell. */
export const Two = ({ title, sub }) => (
  <span className="ok-row-words">
    <strong>{title}</strong>
    {sub && <span className="muted">{sub}</span>}
  </span>
);
