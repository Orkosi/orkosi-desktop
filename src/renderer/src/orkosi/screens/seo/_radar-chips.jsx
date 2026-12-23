/**
 * _radar-chips.jsx — a list of words typed into one field, one chip each: Enter or a comma adds what was typed,
 * Backspace on an empty field takes the last one back, each chip has its own remove button. A repeat (whatever its
 * case) is not added twice; `max` words at most. Named by `label`, so a test finds it by it.
 *
 *   <Chips label="Other words to look for" value={terms} onChange={setTerms} max={10} placeholder="A product name" hint="…" error="…" />
 */
import { useId, useState } from 'react';
import { Icon } from '../../kit.jsx';

export function Chips({ label, value = [], onChange, max, maxLength = 80, placeholder, hint, error }) {
  const id = useId();
  const [text, setText] = useState('');
  const full = Boolean(max) && value.length >= max;
  const add = (raw = text) => {
    const words = String(raw)
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean);
    if (!words.length) return setText('');
    const next = [...value];
    for (const w of words) {
      if (max && next.length >= max) break;
      if (!next.some((v) => v.toLowerCase() === w.toLowerCase())) next.push(w.slice(0, maxLength));
    }
    if (next.length !== value.length) onChange(next);
    return setText('');
  };
  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
  };
  // (not a <label> around the whole: a label's click would reach the first chip's remove button)
  return (
    <div className="ok-field">
      <span className="ok-field-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="rd-chips input" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
        {value.map((w) => (
          <span key={w} className="rd-chip">
            {w}
            <button type="button" aria-label={`Remove ${w}`} onClick={() => onChange(value.filter((v) => v !== w))}>
              <Icon name="x" size={10} />
            </button>
          </span>
        ))}
        <input
          aria-labelledby={`${id}-label`}
          value={text}
          placeholder={value.length ? '' : placeholder}
          maxLength={maxLength}
          disabled={full}
          onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={onKey}
          onBlur={() => text && add()}
        />
      </div>
      {error ? <span className="ok-field-error">{error}</span> : hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}
