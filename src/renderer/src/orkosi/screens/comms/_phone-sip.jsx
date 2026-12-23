/**
 * _phone-sip.jsx: Your own phone system. A telephone exchange of the business (a PBX, a voice platform) makes and takes
 * calls with the numbers here, over a SIP trunk.
 * Routes (`/marketing/telephony/sip`): GET /options, GET/POST list, GET/PATCH/DELETE /:id, POST /:id/retry, /password,
 * /pause and /resume, POST /:id/numbers, DELETE /:id/numbers/:number, GET /:id/calls.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Copy, Empty, Facts, Load, Modal, Panel, Table, fmt, toneOf, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Two, pressKey, useDo, usePages, wordsOf } from './_parts.jsx';
import { countryChoices, countryName } from './_walk.jsx';

const BASE = '/marketing/telephony/sip';
const AUTH = { credentials: 'A user name and a password', ip: 'The addresses it calls from', both: 'Both' };
const uris = (text) => wordsOf(text).map((uri, n) => ({ uri, priority: (n + 1) * 10, weight: 10 }));

const Secret = ({ words, onClose }) => (
  <Modal title="The password of the trunk" hint="It is shown only this once. Copy it into your phone system now." onClose={onClose}>
    <div className="cm-line">
      <code>{words}</code> <Copy text={words} label="Copy the password" />
    </div>
  </Modal>
);

function Form({ options, trunk, onClose, onDone }) {
  const [key] = useState(pressKey);
  const accounts = options.accounts || [];
  const accountOf = (id) => accounts.find((a) => String(a.id) === String(id)) || accounts[0];
  return (
    <FormModal
      title={trunk ? 'Change the trunk' : 'New trunk'}
      wide
      yes={trunk ? 'Save' : 'Make the trunk'}
      start={
        trunk
          ? { ...trunk, ips: (trunk.allowed_ips || []).join('\n'), to: (trunk.destinations || []).map((d) => d.uri).join('\n') }
          : {
              account_id: accounts[0]?.id,
              auth_mode: 'credentials',
              transport: 'tls',
              secure_media: true,
              allowed_countries: [accounts[0]?.price_country].filter(Boolean),
              daily_limit_credits: options.limits?.daily_limit_credits,
            }
      }
      fields={(v) => {
        const a = trunk ? accounts.find((x) => x.carrier === trunk.carrier) || accounts[0] : accountOf(v.account_id);
        const auth = trunk ? trunk.auth_mode : v.auth_mode;
        return [
          { key: 'name', label: 'Name', required: true, max: 60, placeholder: 'Front desk' },
          !trunk &&
            accounts.length > 1 && {
              key: 'account_id',
              label: 'Carrier',
              type: 'select',
              number: true,
              options: accounts.map((x) => ({ id: x.id, label: `${fmt.words(x.carrier)}${x.managed ? '' : ' (your own account)'}` })),
            },
          !trunk && {
            key: 'auth_mode',
            label: 'How your system proves itself',
            type: 'select',
            options: (a?.can?.auth_modes || ['credentials']).map((id) => ({ id, label: AUTH[id] || id })),
          },
          auth !== 'credentials' && {
            key: 'ips',
            label: 'Addresses it calls from',
            type: 'area',
            rows: 2,
            required: true,
            hint: 'One a line.',
          },
          !trunk && {
            key: 'transport',
            label: 'Connection',
            type: 'select',
            options: (options.ports || []).map((p) => ({ id: p.transport, label: `${p.transport.toUpperCase()}, port ${p.port}` })),
          },
          !trunk && v.transport === 'tls' && { key: 'secure_media', label: 'Encrypt what is said', type: 'toggle' },
          a?.can?.destinations === 'uris' && {
            key: 'to',
            label: 'Where calls to your numbers go',
            type: 'area',
            rows: 2,
            hint: 'SIP addresses, one a line. The first is tried first.',
            placeholder: 'sip:pbx.example.com',
          },
          {
            key: 'allowed_countries',
            label: 'Countries it may call',
            type: 'checks',
            options: countryChoices((a?.countries || []).map((c) => c.country)),
          },
          {
            key: 'daily_limit_credits',
            label: 'Most it may spend a day (credits)',
            type: 'number',
            min: 0,
            hint: 'One credit is one cent.',
          },
          !trunk && {
            key: 'number_ids',
            label: 'Numbers it uses',
            type: 'checks',
            options: (a?.numbers || []).filter((n) => !n.trunk_id).map((n) => ({ id: n.id, label: n.phone_number })),
            none: 'No free number on this carrier. You can add one later.',
          },
        ];
      }}
      onClose={onClose}
      onSave={async ({ ips, to, ...v }) => {
        const more = { ...(ips ? { allowed_ips: wordsOf(ips) } : {}), ...(to ? { destinations: uris(to) } : {}) };
        if (trunk) await api.patch(`${BASE}/${trunk.id}`, { ...v, ...more });
        else {
          const out = await api.post(BASE, { account_id: accounts[0]?.id, ...v, ...more, idempotency_key: key });
          onDone(itemOf(out).password);
          return;
        }
        onDone();
      }}
    />
  );
}

function Trunk({ id, options, onClose, onDone }) {
  const base = `${BASE}/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const calls = usePages((page) => api.get(`${base}/calls`, page), [base]);
  const [form, setForm] = useState('');
  const [secret, setSecret] = useState('');
  const { act, asking, busy } = useDo(() => {
    one.reload(true);
    onDone();
  });
  return (
    <Modal title="Trunk" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const t = itemOf(body);
          const c = t.connection || {};
          const free = (options.accounts || []).filter((a) => a.carrier === t.carrier).flatMap((a) => a.numbers.filter((n) => !n.trunk_id));
          return (
            <div className="ok-stack">
              <div className="cm-line">
                <strong>{t.name}</strong> <Badge tone={toneOf(t.status)}>{fmt.words(t.status)}</Badge>
              </div>
              {(t.paused_message || t.last_error) && <p className="cm-note is-bad">{t.paused_message || t.last_error}</p>}
              <Facts
                items={[
                  [
                    'Address',
                    c.host && (
                      <span className="cm-line">
                        {c.host} <Copy text={c.host} label="Copy the address" />
                      </span>
                    ),
                  ],
                  ['Port', c.port && `${c.port} (${String(c.transport || '').toUpperCase()})`],
                  [
                    'User name',
                    c.username && (
                      <span className="cm-line">
                        {c.username} <Copy text={c.username} label="Copy the user name" />
                      </span>
                    ),
                  ],
                  ['Proves itself by', AUTH[t.auth_mode]],
                  ['Sound', (c.codecs || []).join(', ')],
                  [
                    'Calls go to',
                    (t.destinations || []).map((d) => d.uri).join(', ') || (c.registers ? 'Your system, once it signs in' : null),
                  ],
                  ['May call', (t.allowed_countries || []).map(countryName).join(', ') || 'Nowhere'],
                  ['Most a day', fmt.money(Number(t.daily_limit_credits || 0))],
                ]}
              />
              <div className="cm-actions">
                <Btn onClick={() => setForm('edit')}>Change</Btn>
                {c.username && (
                  <Btn
                    disabled={busy}
                    onClick={async () => {
                      const out = await act(() => api.post(`${base}/password`, {}), undefined, {
                        title: 'Make a new password?',
                        body: 'The one your phone system uses now stops working.',
                        yes: 'Make a new one',
                      });
                      if (out) setSecret(itemOf(out).password);
                    }}
                  >
                    New password
                  </Btn>
                )}
                {t.status === 'paused' ? (
                  <Btn primary disabled={busy} onClick={() => act(() => api.post(`${base}/resume`, {}), 'The trunk is on.')}>
                    Resume
                  </Btn>
                ) : t.status === 'active' ? (
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      act(() => api.post(`${base}/pause`, {}), 'The trunk is paused.', {
                        title: 'Pause this trunk?',
                        body: 'No call goes in or out through it until you resume it.',
                        yes: 'Pause it',
                      })
                    }
                  >
                    Pause
                  </Btn>
                ) : (
                  <Btn primary disabled={busy} onClick={() => act(() => api.post(`${base}/retry`, {}), 'Tried again.')}>
                    Finish setting it up
                  </Btn>
                )}
                <Btn
                  danger
                  disabled={busy}
                  onClick={async () =>
                    (await act(() => api.del(base), 'Deleted.', {
                      title: `Delete ${t.name}?`,
                      body: 'Your phone system can no longer call with it. The numbers stay yours.',
                      yes: 'Delete',
                      danger: true,
                    })) && onClose()
                  }
                >
                  Delete
                </Btn>
              </div>
              <Panel flush title="Numbers" actions={free.length > 0 && <Btn onClick={() => setForm('numbers')}>Add a number</Btn>}>
                <Table
                  label="Numbers of the trunk"
                  empty="No number yet."
                  rows={t.numbers || []}
                  cols={[
                    { key: 'phone_number', label: 'Number' },
                    { key: 'country', label: 'Country', render: (n) => countryName(n.country) },
                    {
                      key: 'do',
                      label: '',
                      align: 'right',
                      render: (n) => (
                        <Btn disabled={busy} onClick={() => act(() => api.del(`${base}/numbers/${n.id}`), 'Taken off the trunk.')}>
                          Take off
                        </Btn>
                      ),
                    },
                  ]}
                />
              </Panel>
              <Panel flush title="Calls through it">
                <Table
                  label="Calls of the trunk"
                  empty="No call yet."
                  rows={calls.rows}
                  cols={[
                    { key: 'from', label: 'From' },
                    { key: 'to', label: 'To' },
                    { key: 'minutes', label: 'Minutes', align: 'right', render: (x) => fmt.num(x.minutes || 0) },
                    { key: 'credits', label: 'Cost', align: 'right', render: (x) => fmt.money(Number(x.credits || 0)) },
                    { key: 'at', label: 'When', align: 'right', render: (x) => fmt.ago(x.started_at) },
                  ]}
                />
                <More list={calls} />
              </Panel>
              {form === 'edit' && <Form options={options} trunk={t} onClose={() => setForm('')} onDone={() => one.reload(true)} />}
              {form === 'numbers' && (
                <FormModal
                  title="Add numbers to the trunk"
                  yes="Add"
                  fields={[
                    {
                      key: 'number_ids',
                      label: 'Numbers',
                      type: 'checks',
                      options: free.map((n) => ({ id: n.id, label: n.phone_number })),
                    },
                  ]}
                  onClose={() => setForm('')}
                  onSave={async (v) => {
                    await api.post(`${base}/numbers`, v);
                    one.reload(true);
                    onDone();
                  }}
                />
              )}
              {secret && <Secret words={secret} onClose={() => setSecret('')} />}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

export function Sip() {
  const options = useLoad(() => api.get(`${BASE}/options`), []);
  const list = usePages((page) => api.get(BASE, page), []);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(false);
  const [secret, setSecret] = useState('');
  const o = itemOf(options.data) || {};
  const again = () => {
    list.reload(true);
    options.reload(true);
  };
  const can = o.accounts?.length > 0 && (o.limits?.trunks ?? 0) < (o.limits?.max_trunks ?? 1);
  return (
    <Panel
      flush
      title="Trunks"
      hint="A line between your phone system and your numbers here (SIP)."
      actions={
        <Btn primary icon="plus" disabled={!can} onClick={() => setForm(true)}>
          New trunk
        </Btn>
      }
    >
      <Load state={options}>
        {() => (
          <Load
            state={list}
            isEmpty={() => !list.rows.length}
            empty={
              <Empty icon="phone" title="No trunk yet">
                {o.accounts?.length
                  ? 'Make one to call with your numbers from a phone system you already have.'
                  : 'Get a number first. A trunk needs one.'}
              </Empty>
            }
          >
            {() => (
              <>
                <Table
                  label="Trunks"
                  rows={list.rows}
                  onRow={(t) => setOpen(t.id)}
                  cols={[
                    { key: 'name', label: 'Trunk', render: (t) => <Two title={t.name} sub={t.paused_message || t.last_error || t.host} /> },
                    { key: 'numbers', label: 'Numbers', align: 'right', render: (t) => fmt.num(t.numbers_count || 0) },
                    { key: 'limit', label: 'Most a day', align: 'right', render: (t) => fmt.money(Number(t.daily_limit_credits || 0)) },
                    { key: 'status', label: 'State', render: (t) => <Badge tone={toneOf(t.status)}>{fmt.words(t.status)}</Badge> },
                  ]}
                />
                <More list={list} />
              </>
            )}
          </Load>
        )}
      </Load>
      {open && <Trunk id={open} options={o} onClose={() => setOpen(null)} onDone={again} />}
      {form && (
        <Form
          options={o}
          onClose={() => setForm(false)}
          onDone={(password) => {
            again();
            if (password) setSecret(password);
          }}
        />
      )}
      {secret && <Secret words={secret} onClose={() => setSecret('')} />}
    </Panel>
  );
}
