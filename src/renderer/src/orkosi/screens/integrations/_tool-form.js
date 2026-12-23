/**
 * _tool-form.js — a free tool's form as its registry entry describes it: what a field starts with, what is sent, what
 * is missing, the word on the button, and how a value of the result reads. The website's own rules (its toolForm.js).
 */

const blankOf = (f) =>
  f.default !== undefined ? (f.type === 'number' ? String(f.default) : f.default) : f.type === 'boolean' ? false : '';

export const initialValues = (inputs = []) => Object.fromEntries(inputs.map((f) => [f.name, blankOf(f)]));

/** The registry's own example, laid over the starting values. */
export function exampleValues({ inputs = [], example = {} }) {
  const out = initialValues(inputs);
  for (const f of inputs) if (example[f.name] !== undefined) out[f.name] = f.type === 'number' ? String(example[f.name]) : example[f.name];
  return out;
}

/** What is sent: numbers as numbers, blank fields left out (the server puts its default). */
export function buildInput(inputs = [], values = {}) {
  const out = {};
  for (const f of inputs) {
    if (f.type === 'boolean') {
      out[f.name] = values[f.name] === true;
      continue;
    }
    const text = String(values[f.name] ?? '');
    if (!text.trim()) continue;
    const n = Number(text.trim());
    out[f.name] = f.type === 'number' && Number.isFinite(n) ? n : f.type === 'textarea' ? text : text.trim();
  }
  return out;
}

export const missingOf = (inputs = [], values = {}) =>
  inputs.filter((f) => f.required && f.default === undefined && f.type !== 'boolean' && !String(values[f.name] ?? '').trim());

export const isOptional = (f) => !f.required && f.default === undefined && f.type !== 'boolean';

const ACTIONS = [
  [/-calculator$/, 'Calculate'],
  [/-(generator|builder)$/, 'Generate'],
  [/-(checker|tester|analyzer|lookup|verifier)$/, 'Check'],
  [/-(converter|encoder|formatter|cleaner|sorter)$|-to-/, 'Convert'],
  [/-decoder$/, 'Decode'],
  [/-parser$/, 'Parse'],
  [/-explainer$/, 'Explain'],
  [/-counter$/, 'Count'],
  [/-diff$/, 'Compare'],
];
export const actionOf = (tool) => tool.compute.action || ACTIONS.find(([re]) => re.test(tool.slug))?.[1] || 'Run';

const NOTHING = 'None';
const decimal = (n, most, least = 0) => n.toLocaleString(undefined, { maximumFractionDigits: most, minimumFractionDigits: least });

/** A value of the result as a person reads it. */
export function sayValue(value, format) {
  if (value === null || value === undefined || value === '') return NOTHING;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map((v) => sayValue(v)).join(', ') : NOTHING;
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value !== 'number') return String(value);
  if (!Number.isFinite(value)) return NOTHING;
  if (format === 'plain') return String(value);
  if (format === 'money') return decimal(value, 2, 2);
  if (format === 'percent') return `${decimal(value, 2)}%`;
  return decimal(value, format === 'number' ? 2 : 4);
}

export const asText = (value) =>
  value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);

const KINDS = { svg: 'image/svg+xml', json: 'application/json', csv: 'text/csv', html: 'text/html', xml: 'application/xml' };

/** Keeps what was made here as a file of this computer (the system asks where). */
export function keep(content, name) {
  const type = KINDS[name.split('.').pop().toLowerCase()] || 'text/plain';
  const blob = content instanceof Blob ? content : new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
