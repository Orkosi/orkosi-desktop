/**
 * _parts.jsx — what the Analytics pages share: the app of the product in front (whose numbers they are), the choice
 * of a period, a change against the period before, a ranked list with its bars, the pages of a long list, and a CSV
 * kept on this computer.
 *
 *   GET /api/apps        which app is the product's (its numbers are kept under the app's own id, not the product's)
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Page, Panel, fmt, useAct, useLoad } from '../../kit.jsx';
import { RANGES, has, plural, short } from './_words.js';
import './analytics.css';

/** A page about the product's app: `app` and `base` (its insights) are given to it once they are known. */
export function withApp(Screen) {
  return function OfApp() {
    const { product } = useOrkosi();
    const apps = useLoad(() => api.get('/apps', { limit: 200 }), [product.slug]);
    const app = listOf(apps.data).find((a) => a.slug === product.slug);
    if (app) return <Screen key={app.id} app={app} base={`/customer-apps/${app.id}/insights`} />;
    return (
      <Page>
        <Panel>
          <Load state={apps}>
            {() => (
              <Empty icon="chart-column" title="No numbers yet">
                {product.name} has no app of its own yet. Its numbers show here once Orkosi has built it.
              </Empty>
            )}
          </Load>
        </Panel>
      </Page>
    );
  };
}

/** A choice of a few, as the app's own menu: `options` is `[[id, words]]`. */
export function Choose({ label, value, options, onChange, disabled }) {
  return (
    <select
      className="input select select-sm"
      aria-label={label}
      value={value}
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
}
export const RangeSelect = ({ value, onChange }) => (
  <Choose label="Period" value={value} onChange={onChange} options={RANGES.map((r) => [r.id, r.label])} />
);

/** How a number moved since the period before, in percent. `bad`: for this number a rise is not good news. */
export function Change({ delta, bad = false, words = '' }) {
  if (!has(delta)) return null;
  const n = Number(delta);
  const tone = n === 0 ? '' : n > 0 !== bad ? 'is-ok' : 'is-bad';
  return (
    <span className={`an-change ${tone}`}>
      {n !== 0 && <Icon name={n > 0 ? 'arrow-up' : 'arrow-down'} size={11} />}
      {Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 1 })}%{words && <span className="muted"> {words}</span>}
    </span>
  );
}

/**
 * The first of something, longest bar first: `[{ key, label, value, sub?, words? }]`. `onPick` makes a row something
 * to press; `words` replaces the number at the right.
 */
export function Ranked({ items, onPick, empty = 'Nothing in this period.', label, write = short, pickHint }) {
  if (!items.length) return <p className="ok-none muted">{empty}</p>;
  const top = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  return (
    <ul className="an-ranked" aria-label={label}>
      {items.map((item) => {
        const inside = (
          <>
            <span className="an-ranked-bar" style={{ width: `${((Number(item.value) || 0) / top) * 100}%` }} aria-hidden="true" />
            <span className="an-ranked-words" title={typeof item.label === 'string' ? item.label : undefined}>
              {item.label}
              {item.sub && <span className="muted"> {item.sub}</span>}
            </span>
            <span className="an-ranked-value">{item.words ?? write(item.value)}</span>
          </>
        );
        return (
          <li key={item.key}>
            {onPick ? (
              <button type="button" className="an-ranked-row" onClick={() => onPick(item)} title={pickHint}>
                {inside}
              </button>
            ) : (
              <div className="an-ranked-row">{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The pages of a long list. `total` may be unknown (`more` then says whether another page follows). */
export function Pager({ offset, limit, total = null, more, shown, onOffset, thing = 'row' }) {
  const next = total === null ? more : offset + limit < total;
  if (!offset && !next) return total ? <p className="an-pager muted">{plural(total, thing)}</p> : null;
  return (
    <div className="an-pager muted">
      <span>
        {fmt.num(offset + 1)} to {fmt.num(offset + shown)}
        {total !== null && ` of ${fmt.num(total)}`}
      </span>
      <button type="button" className="btn btn-sm" disabled={!offset} onClick={() => onOffset(Math.max(0, offset - limit))}>
        Previous
      </button>
      <button type="button" className="btn btn-sm" disabled={!next} onClick={() => onOffset(offset + limit)}>
        Next
      </button>
    </div>
  );
}

/** Keeps an export of the page on this computer (the person chooses where). */
export function SaveCsv({ path, query, name, label = 'CSV', ghost = false }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const save = async () => {
    const out = await run(() => api.save(path, query, name));
    if (out?.saved) toast('Saved on this computer.', 'ok');
  };
  return (
    <button type="button" className={`btn btn-sm ${ghost ? 'btn-ghost' : ''}`} disabled={busy} onClick={save}>
      <Icon name={busy ? 'loader-circle' : 'download'} className={busy ? 'spin' : ''} /> {label}
    </button>
  );
}

/** A quiet sentence under or over a block. */
export const Note = ({ children, icon = 'info' }) => (
  <p className="an-note muted">
    <Icon name={icon} size={13} /> <span>{children}</span>
  </p>
);
