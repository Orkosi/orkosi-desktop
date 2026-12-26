/**
 * _parts.jsx — small pieces the pages of Home share that the kit does not have: a list of rows with their own
 * buttons, and a choice of one out of a few. (The menu of actions under a button is the kit's.)
 */
import { Icon, Menu } from '../../kit.jsx';
import './home.css';

/** The kit's one menu of actions (kit.jsx Menu), kept under its old name for the pages of Home. */
export { Menu };

/**
 * A list whose rows carry their own buttons (the kit's Rows is one button per row): a title that may open
 * something, a line under it, a state, and what can be done.
 */
export function Lines({ items, empty = 'Nothing here yet.' }) {
  if (!items.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <ul className="hm-lines">
      {items.map((item) => (
        <li key={item.id}>
          {item.icon && <Icon name={item.icon} size={15} />}
          <div className="hm-line-words">
            {item.onOpen ? (
              <button type="button" className="hm-title" onClick={item.onOpen}>
                {item.title}
              </button>
            ) : (
              <strong>{item.title}</strong>
            )}
            {item.sub && <span className="muted">{item.sub}</span>}
          </div>
          {item.right && <div className="hm-line-right">{item.right}</div>}
        </li>
      ))}
    </ul>
  );
}

/** One out of a few, as cards to press: `options`: `[{ id, label, hint? }]`. */
export function Choice({ label, options, value, onChange, disabled }) {
  return (
    <div className="hm-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'is-on' : ''}
          disabled={disabled}
          onClick={() => onChange(o.id)}
        >
          <span>{o.label}</span>
          {o.hint && <span className="muted">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}
