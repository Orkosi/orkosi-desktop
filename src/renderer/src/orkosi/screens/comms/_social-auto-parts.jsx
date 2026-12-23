/**
 * _social-auto-parts.jsx: what the Automations and Settings tabs of Social share beyond the kit: a list of things
 * with several lines of words and their buttons at the right, a choice among a few with the reason one is off, and
 * the names of accounts in a sentence.
 */
import { networkLabel } from '../../network-marks.js';
import { handleOf } from './_social-automation.js';
import './social-auto.css';

/** "Facebook Page @harborcafe, X @harborcafe": the names of the accounts with these ids; ids no longer connected are counted. */
export function accountsSummary(accounts, ids) {
  const byId = new Map((accounts || []).map((a) => [Number(a.id), a]));
  const known = (ids || []).map((id) => byId.get(Number(id))).filter(Boolean);
  const gone = (ids || []).length - known.length;
  const names = known.map((a) => `${networkLabel(a.platform)} ${handleOf(a.handle, a.display_name)}`);
  if (gone > 0) names.push(`${gone} no longer connected`);
  return names.join(', ');
}

/** The choices of a list of accounts: `[{ id, label }]`, the connected ones unless `all`. */
export const accountChoices = (accounts, { all = false, keep = [] } = {}) =>
  (accounts || [])
    .filter((a) => all || !a.status || a.status === 'active' || keep.map(Number).includes(Number(a.id)))
    .map((a) => ({ id: a.id, label: `${networkLabel(a.platform)} ${handleOf(a.handle, a.display_name)}` }));

/** A list of things with several lines each: `<List><Item title=… lines=[…] right=…/></List>`. */
export const List = ({ children, label }) => (
  <ul className="sa-list" aria-label={label}>
    {children}
  </ul>
);

/** One thing of a list: its title (with a badge, a mark), the lines under it, and what can be done with it. */
export function Item({ title, lines = [], right, children, ...rest }) {
  return (
    <li className="sa-item" {...rest}>
      <div className="sa-item-words">
        <div className="sa-item-title">{title}</div>
        {lines.filter(Boolean).map((line, i) => (
          <p key={i} className={line.bad ? 'is-bad' : 'muted'}>
            {line.bad ? line.text : line}
          </p>
        ))}
        {children}
      </div>
      {right && <span className="cm-actions">{right}</span>}
    </li>
  );
}

/**
 * One choice among a few, each with its words and a line under them; a choice that is off says why.
 * `options`: `[{ value, label, hint?, off?: 'the reason' }]`.
 */
export function Choices({ name, value, onChange, options, disabled }) {
  return (
    <div className="sa-choices" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <label key={o.value} className={`sa-choice ${o.off ? 'is-off' : ''}`}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            disabled={disabled || Boolean(o.off)}
            onChange={() => onChange(o.value)}
          />
          <span className="sa-choice-words">
            <span>{o.label}</span>
            {o.off ? <span className="muted">Not available: {o.off}</span> : o.hint ? <span className="muted">{o.hint}</span> : null}
          </span>
        </label>
      ))}
    </div>
  );
}
