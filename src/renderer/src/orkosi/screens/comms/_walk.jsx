/**
 * _walk.jsx: a long form asked one step at a time. Each step is kept at the server before the next is shown, in the
 * way its caller says; a refusal stays on the step it is about. And the words for countries.
 */
import { useState } from 'react';
import { Btn, FormModal } from './_parts.jsx';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (code) => {
  try {
    return names.of(String(code).toUpperCase()) || code;
  } catch {
    return code || '';
  }
};
export const countryChoices = (codes) => codes.map((id) => ({ id, label: countryName(id) })).sort((a, b) => a.label.localeCompare(b.label));

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** `{ 'address.city': 'Porto' }` and `{ address: { city: 'Porto' } }`, one into the other. */
export function nested(values) {
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    const parts = key.split('.');
    const name = parts.pop();
    let at = out;
    for (const part of parts) at = at[part] ??= {};
    at[name] = value;
  }
  return out;
}
export function flat(value, before = '') {
  const out = {};
  for (const [key, v] of Object.entries(value || {})) {
    if (isPlain(v)) Object.assign(out, flat(v, `${before}${key}.`));
    else out[`${before}${key}`] = v;
  }
  return out;
}

/**
 * `steps`: `[{ id, title, hint, fields: list or (values) => list, more: (values, set) => node, yes }]`, or a function of
 * what was answered so far. `onStep(step, values, all)` keeps one step; after the last one the window closes.
 */
export function Walk({ title, steps, start = {}, from = 0, onStep, onClose }) {
  const [values, setValues] = useState(start);
  const list = typeof steps === 'function' ? steps(values) : steps;
  const [at, setAt] = useState(Math.min(from, list.length - 1));
  const step = list[Math.min(at, list.length - 1)];
  const last = at >= list.length - 1;
  return (
    <FormModal
      key={step.id}
      title={step.title}
      hint={step.hint}
      yes={step.yes || (last ? 'Send' : 'Continue')}
      wide={step.wide}
      start={values}
      fields={step.fields || []}
      onClose={onClose}
      onSave={async (v, raw) => {
        const all = { ...values, ...raw, ...v };
        await onStep(step, v, all);
        setValues(all);
        if (last) return true;
        setAt(at + 1);
        return false;
      }}
    >
      {(v, set) => (
        <>
          {step.more?.(v, set)}
          <div className="row between">
            <span className="muted">
              {title}, step {at + 1} of {list.length}
            </span>
            {at > 0 && <Btn onClick={() => setAt(at - 1)}>Back</Btn>}
          </div>
        </>
      )}
    </FormModal>
  );
}
