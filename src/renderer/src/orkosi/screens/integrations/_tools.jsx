/**
 * _tools.jsx — one tool of the catalogue: its card (state, what it unlocks, connect or disconnect) and the form its
 * key is typed in. The set-up words come from whoever packaged the tool; `setupText` says them for this product.
 */
import { useState } from 'react';
import { Badge, Facts, Field, Icon, Modal, Picture, Prose, fmt } from '../../kit.jsx';

export const isSoon = (c) =>
  c.state ? c.state === 'coming_soon' : c.auth_kind === 'oauth2' && !c.app_registered && !c.connected && c.status !== 'expired';

/** Connected first, then what has to be connected again, what can be connected, and what comes later. */
export const rankOf = (c) => (c.connected ? 0 : c.state === 'expired' ? 1 : isSoon(c) ? 3 : 2);

const STATES = {
  connected: ['Connected', 'ok'],
  saved_unverified: ['Saved, not checked', 'info'],
  expired: ['Reconnect needed', 'warn'],
  coming_soon: ['Coming soon', 'muted'],
};
const stateOf = (c) => STATES[c.state || (c.connected ? 'connected' : isSoon(c) ? 'coming_soon' : '')] || ['Not connected', 'muted'];

const ENGINE = /\bactive[\s-]?pieces\b/gi;
const isEngine = (text) => /\bactive[\s-]?pieces/i.test(text);
const plainUrl = (url) => url.replace(/([?&])utm_[^&#]*/gi, '$1').replace(/[?&]+(?=#|$)/, '');

/**
 * The set-up text as a customer reads it: the engine the tools run on is Orkosi's own plumbing, so its name reads
 * "Orkosi" and its own addresses go; `own` is the tool's name (the one tool that is that engine keeps its text).
 */
export function setupText(text, own = '') {
  const raw = String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
  if (!raw || isEngine(own)) return raw;
  return raw
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_all, label, url) => (isEngine(url) ? label : `[${label}](${plainUrl(url)})`))
    .replace(/(?<!\]\()https?:\/\/[^\s)\]>]+/g, (url) => (isEngine(url) ? '' : plainUrl(url)))
    .replace(ENGINE, 'Orkosi')
    .replace(/\(\s*\)/g, '')
    .trim();
}

/** The first of a list of names, and how many more there are. */
const some = (names, n) =>
  names.length ? `${names.slice(0, n).join(', ')}${names.length > n ? ` and ${names.length - n} more` : ''}` : null;
const plain = (name) =>
  String(name)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();

function unlocks(c) {
  const soon = isSoon(c);
  const can = some((c.unlocks?.actions || (c.actions || []).map((a) => a.name)).map(plain), 5);
  const hears = some(c.unlocks?.triggers || (c.events || []).map((e) => e.description), 3);
  const { calls_month: calls, cost_cents_month: cost, last_call_at: last, last_event_at: event } = c.usage || {};
  return [
    can && [soon ? 'Planned actions' : 'Can', !soon && c.unlocks?.tasks === false ? `${can} (in chat; off for tasks)` : can],
    hears && [soon ? 'Planned events' : 'Opens a task on', hears],
    (c.connected || calls > 0) &&
      calls !== undefined && [
        'This month',
        [`${fmt.num(calls)} ${calls === 1 ? 'call' : 'calls'}`, cost > 0 && fmt.money(cost, 'USD'), last && fmt.date(last)]
          .filter(Boolean)
          .join(', '),
      ],
    event && ['Last event', fmt.date(event)],
    c.connected && c.account_name && ['Account', [c.account_name, c.connected_at && fmt.date(c.connected_at)].filter(Boolean).join(', ')],
  ].filter(Boolean);
}

export function ToolCard({ tool: c, busy, onConnect, onDisconnect }) {
  const [words, tone] = stateOf(c);
  const soon = isSoon(c);
  const builtIn = (c.built_in?.tools || []).map((t) => t.label).filter(Boolean);
  const again = c.state === 'expired' && (c.auth_kind !== 'oauth2' || c.app_registered);
  const stored = c.connected || c.state === 'expired' || c.state === 'saved_unverified';
  return (
    <li className="in-card" data-tool={c.slug}>
      <div className="in-card-head">
        <Picture src={c.logo} size={22} fit="contain" fallback={String(c.name || '?').charAt(0)} />
        <strong>{c.name}</strong>
        {c.test && <Badge>Test</Badge>}
        <Badge tone={tone}>{words}</Badge>
      </div>
      <p className="muted">{setupText(c.line, c.name)}</p>
      {builtIn.length > 0 && (
        <p>
          Orkosi already has this built in, with no key: {builtIn.join(', ')}. Connect {c.name} only to use an account of your own.
        </p>
      )}
      {soon && c.soon_reason && <p>{c.soon_reason}</p>}
      {c.state === 'saved_unverified' && (
        <p>The key is stored, but Orkosi could not confirm it with {c.name}. The first use will tell whether it works.</p>
      )}
      <Facts items={unlocks(c)} />
      {!soon && (
        <div className="row">
          {(!stored || again) && (
            <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Connect ${c.name}`} onClick={onConnect}>
              {c.auth_kind === 'oauth2' ? 'Connect in the browser' : 'Connect'}
              {c.auth_kind === 'oauth2' && <Icon name="external-link" size={12} />}
            </button>
          )}
          {stored && (
            <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Disconnect ${c.name}`} onClick={onDisconnect}>
              Disconnect
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** What a tool needs to be reached with a key: typed here, sent once, never shown back. */
export function KeyForm({ tool, busy, onClose, onSubmit }) {
  const [values, setValues] = useState({});
  const fields = tool.key_fields || [];
  const filled = (name) => Boolean(String(values[name] || '').trim());
  const ways = tool.key_any_of || [];
  const complete = fields.every((f) => !f.required || filled(f.name)) && (!ways.length || ways.some((names) => names.every(filled)));
  const notes = setupText(tool.key_notes, tool.name);
  return (
    <Modal
      wide
      title={`Connect ${tool.name}`}
      hint="What you type is stored encrypted and never shown again."
      yes="Save and connect"
      busy={busy}
      disabled={!complete}
      onClose={onClose}
      onSubmit={() => onSubmit(values)}
    >
      {notes && <Prose text={notes} />}
      {fields.map((f) => {
        const about = setupText(f.description, tool.name);
        return (
          <div key={f.name} className="ok-stack">
            <Field label={f.required ? f.title : `${f.title} (optional)`}>
              <input
                className="input"
                name={f.name}
                type={f.secret ? 'password' : 'text'}
                autoComplete="off"
                value={values[f.name] || ''}
                onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
              />
            </Field>
            {about && about !== notes && <Prose text={about} />}
          </div>
        );
      })}
    </Modal>
  );
}
