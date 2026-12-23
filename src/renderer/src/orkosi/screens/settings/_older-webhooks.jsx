/**
 * _older-webhooks.jsx — the ways to be notified from before developer webhooks, still working: one address for the
 * company, and endpoints for Slack, Discord, e-mail or an address.
 * Routes: GET, PATCH and DELETE /customer-webhooks, POST /customer-webhooks/test; GET and POST /webhook-notifications,
 * GET /webhook-notifications/meta/events, PATCH and DELETE /webhook-notifications/:id, POST …/:id/test, GET …/:id/logs,
 * POST …/:id/logs/:logId/redeliver.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Modal, Panel, Table, Toggle, fmt, toneOf, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pick, Setting } from './_parts.jsx';
import { Secret } from './_webhook.jsx';
import { durationWords } from './_webhooks.js';

const CHANNELS = [
  ['webhook', 'Webhook'],
  ['slack', 'Slack'],
  ['discord', 'Discord'],
  ['email', 'E-mail'],
];
const nameOf = (channel) => CHANNELS.find(([id]) => id === channel)?.[1] || fmt.words(channel);
const ADDRESS = {
  webhook: ['Address', 'https://example.com/webhook'],
  slack: ['Slack webhook address', 'https://hooks.slack.com/services/...'],
  discord: ['Discord webhook address', 'https://discord.com/api/webhooks/...'],
};

export function OlderWebhooks() {
  return (
    <>
      <OneAddress />
      <Endpoints />
    </>
  );
}

function OneAddress() {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [typed, setTyped] = useState(null); // null: as the server has it
  const [secret, setSecret] = useState(null);
  const state = useLoad(() => api.get('/customer-webhooks').then(itemOf), []);
  const saved = state.data?.webhook_url || '';
  const url = typed ?? saved;
  const read = () => {
    setTyped(null);
    state.reload(true);
  };
  const save = async () => {
    const out = itemOf(await run(() => api.patch('/customer-webhooks', { webhook_url: url.trim() }), 'The address is saved.'));
    if (!out) return;
    if (out.webhook_secret) setSecret(out.webhook_secret);
    read();
  };
  const test = async () => {
    const out = itemOf(await run(() => api.post('/customer-webhooks/test')));
    if (out)
      toast(
        out.result?.ok ? 'The test was delivered.' : `The test failed (HTTP ${out.result?.status || 0}).`,
        out.result?.ok ? 'ok' : 'error',
      );
  };
  const remove = async () => {
    const yes = await confirm({ title: 'Remove this address?', body: 'Orkosi stops sending events to it.', yes: 'Remove', danger: true });
    if (yes && (await run(() => api.del('/customer-webhooks').then(() => true), 'The address is removed.'))) read();
  };
  return (
    <Panel
      title="One address for the company"
      hint="An older way, still working: finished and failed tasks, releases and low credits are posted to one address."
    >
      {asking}
      <Load state={state}>
        {() => (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              className="input"
              value={url}
              placeholder="https://example.com/webhook"
              aria-label="Company address"
              onChange={(e) => setTyped(e.target.value)}
            />
            <button type="submit" className="btn" disabled={busy || !url.trim() || url.trim() === saved}>
              Save
            </button>
            {state.data?.configured && (
              <>
                <button type="button" className="btn" disabled={busy} onClick={test}>
                  Send a test
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
                  Remove
                </button>
              </>
            )}
          </form>
        )}
      </Load>
      {secret && <Secret title="Address saved" secret={secret} onClose={() => setSecret(null)} />}
    </Panel>
  );
}

const targetOf = (w) => (w.channel === 'email' ? [w.email_addresses].flat().filter(Boolean).join(', ') : w.url) || '';
const eventsOf = (w, labels) => {
  const list = Array.isArray(w.events) ? w.events : String(w.events || '*').split(',');
  const small = (words) => words.charAt(0).toLowerCase() + words.slice(1);
  return list.map((e) => (e.trim() === '*' ? 'all events' : small(labels[e.trim()] || e.trim()))).join(', ');
};

function Endpoints() {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState(null);
  const [log, setLog] = useState(null);
  const state = useLoad(() => api.get('/webhook-notifications'), []);
  const meta = useLoad(() => api.get('/webhook-notifications/meta/events').then(itemOf), []);
  const labels = Object.fromEntries((meta.data?.business || []).map((b) => [b.type, b.label]));
  const act = async (ask, words) => {
    if ((await run(() => ask().then(() => true), words)) !== undefined) state.reload(true);
  };
  const remove = async (w) => {
    const yes = await confirm({
      title: `Remove ${w.label || targetOf(w)}?`,
      body: 'It gets no more notifications.',
      yes: 'Remove',
      danger: true,
    });
    if (yes) act(() => api.del(`/webhook-notifications/${seg(w.id)}`), 'The endpoint is removed.');
  };
  return (
    <Panel
      title="Slack, Discord and e-mail"
      hint="Notifications sent to a channel or an address of your own."
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
          Add endpoint
        </button>
      }
    >
      {asking}
      <Load state={state}>
        {(body) =>
          listOf(body).length ? (
            listOf(body).map((w) => (
              <Setting
                key={w.id}
                label={w.label || targetOf(w)}
                hint={`${nameOf(w.channel)}${w.label ? `, ${targetOf(w)}` : ''}. Told about ${eventsOf(w, labels)}.`}
              >
                <Toggle
                  checked={w.active}
                  disabled={busy}
                  label="On"
                  onChange={(active) =>
                    act(() => api.patch(`/webhook-notifications/${seg(w.id)}`, { active }), active ? 'Switched on.' : 'Switched off.')
                  }
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy || !w.active}
                  onClick={() => act(() => api.post(`/webhook-notifications/${seg(w.id)}/test`), 'A test was sent.')}
                >
                  Test
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setLog(w)}>
                  Log
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => remove(w)}>
                  Remove
                </button>
              </Setting>
            ))
          ) : (
            <p className="muted">No endpoint yet.</p>
          )
        }
      </Load>
      {adding && (
        <NewEndpoint
          meta={meta.data}
          onClose={() => setAdding(false)}
          onSaved={(made) => {
            setAdding(false);
            if (made?.secret) setSecret(made.secret);
            state.reload(true);
          }}
        />
      )}
      {secret && <Secret title="Endpoint created" secret={secret} onClose={() => setSecret(null)} />}
      {log && <Log endpoint={log} onClose={() => setLog(null)} />}
    </Panel>
  );
}

function NewEndpoint({ meta, onSaved, onClose }) {
  const { run, busy } = useAct();
  const [channel, setChannel] = useState('webhook');
  const [label, setLabel] = useState('');
  const [to, setTo] = useState('');
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState([]);
  const business = meta?.business || [];
  // "all events" are the platform's own; what happens on the customer's site is always picked by name
  const own = business.map((b) => b.type);
  const operational = (meta?.events || []).filter((e) => !own.includes(e) && e !== 'webhook.test');
  const flip = (e) => setPicked(picked.includes(e) ? picked.filter((x) => x !== e) : [...picked, e]);
  const chosen = all ? ['*', ...picked.filter((e) => own.includes(e))] : picked;
  const save = async () => {
    const body = { channel, events: chosen.length === 1 && all ? '*' : chosen };
    if (label.trim()) body.label = label.trim();
    if (channel === 'email')
      body.email_addresses = to
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    else body.url = to.trim();
    const out = await run(() => api.post('/webhook-notifications', body), 'The endpoint is created.');
    if (out !== undefined) onSaved(itemOf(out));
  };
  const [addressLabel, example] = ADDRESS[channel] || ['E-mail addresses', 'alice@example.com, bob@example.com'];
  return (
    <Modal title="Add endpoint" yes="Create endpoint" busy={busy} disabled={!to.trim() || !chosen.length} onSubmit={save} onClose={onClose}>
      <Field label="Channel">
        <Pick value={channel} options={CHANNELS} label="Channel" onChange={setChannel} />
      </Field>
      <Field label="Label">
        <input className="input" value={label} placeholder="For example: Production alerts" onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label={addressLabel} hint={channel === 'email' ? 'Separate them with commas.' : undefined}>
        <input className="input" value={to} placeholder={example} spellCheck={false} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <Toggle checked={all} onChange={setAll} label="All events of the platform" hint="Tasks, releases, budgets, domains and credits." />
      <div className="st-events" role="group" aria-label="Events">
        {[...business.map((b) => [b.type, b.label]), ...(all ? [] : operational.map((e) => [e, e]))].map(([type, words]) => (
          <label key={type} className="st-check">
            <input type="checkbox" checked={picked.includes(type)} onChange={() => flip(type)} />
            <span>{words}</span>
          </label>
        ))}
      </div>
    </Modal>
  );
}

function Log({ endpoint, onClose }) {
  const { run, busy } = useAct();
  const path = `/webhook-notifications/${seg(endpoint.id)}/logs`;
  const state = useLoad(() => api.get(path, { limit: 10 }), [endpoint.id]);
  const again = async (row) => {
    if ((await run(() => api.post(`${path}/${seg(row.id)}/redeliver`).then(() => true), 'Sent again.')) !== undefined) state.reload(true);
  };
  const cols = [
    { key: 'when', label: 'When', render: (r) => fmt.time(r.created_at) },
    { key: 'event', label: 'Event', render: (r) => r.event_type },
    { key: 'status', label: 'Result', render: (r) => <Badge tone={toneOf(r.status)}>{fmt.words(r.status)}</Badge> },
    {
      key: 'answer',
      label: 'Answer',
      render: (r) => [r.response_status > 0 && `HTTP ${r.response_status}`, durationWords(r.duration_ms)].filter(Boolean).join(', '),
    },
    {
      key: 'again',
      label: '',
      render: (r) => (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => again(r)}>
          Send again
        </button>
      ),
    },
  ];
  return (
    <Modal
      title="Recent deliveries"
      hint={endpoint.label || targetOf(endpoint)}
      wide
      footer={
        <div className="row end">
          <button type="submit" className="btn btn-primary">
            Done
          </button>
        </div>
      }
      onSubmit={onClose}
      onClose={onClose}
    >
      <Load state={state}>{(body) => <Table label="Recent deliveries" cols={cols} rows={listOf(body)} empty="No deliveries yet." />}</Load>
    </Modal>
  );
}
