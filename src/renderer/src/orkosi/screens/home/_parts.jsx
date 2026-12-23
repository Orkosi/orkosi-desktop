/**
 * _parts.jsx — small pieces the pages of Home share that the kit does not have: a menu of actions under a button,
 * a list of rows with their own buttons, and a choice of one out of a few.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../kit.jsx';
import './home.css';

/** A button that opens a short list of actions: `[{ label, icon, do, danger }]`. */
export function Menu({ label, items, disabled, icon = 'ellipsis' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <span className="hm-menu" ref={box}>
      <button type="button" className="btn" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <Icon name={icon} /> {label}
      </button>
      {open && (
        <span className="hm-menu-list" role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={item.danger ? 'is-danger' : ''}
              onClick={() => {
                setOpen(false);
                item.do();
              }}
            >
              <Icon name={item.icon} size={14} /> {item.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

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
