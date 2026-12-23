/**
 * _campaign-pickers.jsx — the two pickers of a campaign's targeting: countries chosen by their name (the value stays
 * the two-letter code the networks take), and Meta's interests found as they are typed. Both show what is chosen as
 * chips that can be taken away.
 *
 *   GET /api/marketing/ads/targeting/search?q&type=interests   `{ items: [{ id, name, path, audience_size_lower… }] }`
 */
import { useEffect, useRef, useState } from 'react';
import { api, listOf } from '../../api.js';
import { Icon, fmt } from '../../kit.jsx';
import { countryName, findCountries } from './_campaign-model.js';

/** The chosen ones, each with the cross that takes it away. */
function Chips({ items, label, onRemove }) {
  if (!items.length) return null;
  return (
    <span className="ada-chips" aria-label={label}>
      {items.map((item) => (
        <span key={item.id} className="ada-chip" data-chip={item.id}>
          {item.name}
          <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
    </span>
  );
}

/** A field whose choices appear under it as they are typed; closes on a click outside, Escape, or a choice. */
function Finder({ label, placeholder, words, onWords, choices, onPick, hint, busy }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  const shown = open && words.trim().length > 0;
  return (
    <span className="ada-pick" ref={box}>
      <input
        className="input"
        value={words}
        placeholder={placeholder}
        aria-label={label}
        aria-expanded={shown}
        aria-haspopup="listbox"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onWords(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (choices[0]) onPick(choices[0]);
          }
        }}
      />
      {shown && (
        <div className="ok-menu" role="listbox" aria-label={label}>
          {choices.map((c) => (
            <button key={c.id} type="button" role="option" aria-selected={false} className="ok-menu-row" onClick={() => onPick(c)}>
              <span className="nav-words">
                {c.name}
                {c.sub && <span className="muted"> {c.sub}</span>}
              </span>
            </button>
          ))}
          {!choices.length && <p className="ok-menu-note">{busy ? 'Looking…' : hint}</p>}
        </div>
      )}
    </span>
  );
}

/** The countries an ad is shown in, by name. `value`: two-letter codes, upper case. */
export function CountryPicker({ value = [], onChange, label = 'Countries' }) {
  const [words, setWords] = useState('');
  const chosen = value.map((c) => String(c).toUpperCase());
  const choices = findCountries(words, chosen, navigator.language).map((o) => ({ id: o.code, name: o.name, sub: o.code }));
  return (
    <span className="ok-stack">
      <Finder
        label={label}
        placeholder={chosen.length ? 'Add another country' : 'Type a country'}
        words={words}
        onWords={setWords}
        choices={choices}
        hint="No country by that name."
        onPick={(c) => {
          onChange([...chosen, c.id]);
          setWords('');
        }}
      />
      <Chips
        items={chosen.map((code) => ({ id: code, name: countryName(code, navigator.language) }))}
        label="Countries chosen"
        onRemove={(code) => onChange(chosen.filter((c) => c !== code))}
      />
    </span>
  );
}

/** Meta's interests, found as they are typed. `value`: `[{ id, name }]`, the id being Meta's. */
export function InterestsPicker({ value = [], onChange, label = 'Interests' }) {
  const [words, setWords] = useState('');
  const [found, setFound] = useState({ q: '', items: [], busy: false, error: '' });
  useEffect(() => {
    const q = words.trim();
    if (q.length < 2) {
      setFound({ q, items: [], busy: false, error: '' });
      return undefined;
    }
    let gone = false;
    setFound((was) => ({ ...was, busy: true, error: '' }));
    const timer = setTimeout(() => {
      api
        .get('/marketing/ads/targeting/search', { q, type: 'interests', limit: 10 })
        .then((body) => !gone && setFound({ q, items: listOf(body), busy: false, error: '' }))
        .catch((err) => !gone && setFound({ q, items: [], busy: false, error: err?.message || 'Meta did not answer.' }));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [words]);
  const chosen = value.map((i) => String(i.id));
  const choices = found.items
    .filter((i) => !chosen.includes(String(i.id)))
    .map((i) => ({
      id: String(i.id),
      name: i.name,
      sub: i.audience_size_lower ? `${fmt.num(i.audience_size_lower, true)} people` : (i.path || []).slice(-2, -1)[0] || '',
    }));
  const hint = found.error ? found.error : words.trim().length < 2 ? 'Type at least two letters.' : 'Meta knows no interest by that name.';
  return (
    <span className="ok-stack">
      <Finder
        label={label}
        placeholder={value.length ? 'Add another interest' : 'Coffee, brunch, books…'}
        words={words}
        onWords={setWords}
        choices={choices}
        hint={hint}
        busy={found.busy}
        onPick={(c) => {
          onChange([...value, { id: c.id, name: c.name }]);
          setWords('');
        }}
      />
      <Chips
        items={value.map((i) => ({ id: String(i.id), name: i.name }))}
        label="Interests chosen"
        onRemove={(id) => onChange(value.filter((i) => String(i.id) !== id))}
      />
    </span>
  );
}
