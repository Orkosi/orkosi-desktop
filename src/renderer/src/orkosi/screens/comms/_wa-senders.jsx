/**
 * _wa-senders.jsx: the WhatsApp numbers of the product: how each one is doing, the profile people see, its PIN, the
 * shared test number, and connecting one.
 * Routes (`/marketing/whatsapp`): GET /senders/:id, PATCH /senders/:id/profile, POST /senders/:id/pin and /register,
 * DELETE /senders/:id, GET /sandbox, GET /sandbox/contacts/:id/messages, DELETE /sandbox/contacts/:id,
 * POST /sandbox/messages; and POST /marketing/messaging/channels/whatsapp, POST /marketing/social/media (a picture).
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Facts, Icon, Load, Modal, Out, Panel, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Bin, BrowserStep, Btn, FileButton, FormModal, Said, Two, Write, useDo } from './_parts.jsx';

export const WHATSAPP = '/marketing/whatsapp';
const STATE = {
  live: ['Live', 'ok'],
  connecting: ['Connecting', 'info'],
  name_review: ['Name in review', 'warn'],
  restricted: ['Restricted', 'bad'],
  disconnected: ['Disconnected', 'bad'],
  unavailable: ['Not available', 'muted'],
};
const QUALITY = { GREEN: ['High', 'ok'], YELLOW: ['Medium', 'warn'], RED: ['Low', 'bad'] };
const TIER = { TIER_50: '50', TIER_250: '250', TIER_1K: '1,000', TIER_10K: '10,000', TIER_100K: '100,000' };
const VERTICALS =
  'OTHER:Other,AUTO:Automotive,BEAUTY:Beauty and spa,APPAREL:Clothing,EDU:Education,ENTERTAIN:Entertainment,EVENT_PLAN:Event planning,FINANCE:Finance and banking,GROCERY:Food and grocery,GOVT:Public service,HOTEL:Hotel and lodging,HEALTH:Medical and health,NONPROFIT:Non-profit,PROF_SERVICES:Professional services,RETAIL:Shopping and retail,TRAVEL:Travel and transport,RESTAURANT:Restaurant'
    .split(',')
    .map((s) => ({ id: s.split(':')[0], label: s.split(':')[1] }));
const tierWords = (t) => (t === 'TIER_UNLIMITED' ? 'No limit' : TIER[t] ? `${TIER[t]} people a day` : null);
const State = ({ s }) => <Badge tone={STATE[s]?.[1]}>{STATE[s]?.[0] || fmt.words(s)}</Badge>;

const PIN = [{ key: 'pin', label: 'PIN of 6 digits', required: true, max: 6, placeholder: '000000' }];

function Sender({ id, onClose, onDone }) {
  const { product } = useOrkosi();
  const one = useLoad(() => api.get(`${WHATSAPP}/senders/${id}`), [id]);
  const [form, setForm] = useState('');
  const [picture, setPicture] = useState('');
  const { run, busy: sending } = useAct();
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  const again = () => {
    one.reload(true);
    onDone();
  };
  const close = () => setForm('');
  return (
    <Modal title="WhatsApp number" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const { sender: s, profile, profile_error: problem, checks = [] } = itemOf(body);
          const p = profile || {};
          return (
            <div className="ok-stack">
              <Facts
                items={[
                  ['Name', s.name],
                  ['Number', s.number],
                  ['State', <State key="s" s={s.state} />],
                  ['Why', s.state_reason],
                  ['Quality', QUALITY[s.quality_rating]?.[0]],
                  ['You can start with', tierWords(s.messaging_limit_tier)],
                  ['Calls', s.calling && (s.calling === 'enabled' ? 'On' : 'Off')],
                  ['PIN', s.pin_enabled === null || s.pin_enabled === undefined ? null : s.pin_enabled ? 'Set' : 'Not set'],
                  ['Business account', s.account_id],
                ]}
              />
              {checks.map((c) => (
                <div key={c.key} className="cm-line">
                  <Badge tone={c.ok ? 'ok' : 'bad'}>{c.ok ? 'Works' : 'Needs you'}</Badge> <span>{c.message}</span>
                </div>
              ))}
              {problem && <p className="cm-note is-warn">{problem}</p>}
              {profile && (
                <Facts
                  items={[
                    ['About', p.about],
                    ['Description', p.description],
                    ['Address', p.address],
                    ['E-mail', p.email],
                    ['Websites', (p.websites || []).join(', ')],
                    ['Category', VERTICALS.find((v) => v.id === p.vertical)?.label],
                  ]}
                />
              )}
              <div className="cm-actions">
                {profile && <Btn onClick={() => setForm('profile')}>Edit the profile</Btn>}
                <Btn onClick={() => setForm('pin')}>{s.pin_enabled ? 'Change the PIN' : 'Set a PIN'}</Btn>
                {s.needs_registration && (
                  <Btn primary onClick={() => setForm('register')}>
                    Finish registering
                  </Btn>
                )}
                <Btn
                  danger
                  disabled={busy}
                  onClick={() =>
                    act(() => api.del(`${WHATSAPP}/senders/${id}`), 'Disconnected.', {
                      title: `Disconnect ${s.name || s.number}?`,
                      body: 'New messages stop arriving in your inbox and nothing more is sent from it. What was written stays.',
                      yes: 'Disconnect',
                      danger: true,
                    })
                  }
                >
                  Disconnect
                </Btn>
              </div>
              {form === 'profile' && (
                <FormModal
                  title="What people see on WhatsApp"
                  wide
                  start={{ ...p, websites: (p.websites || []).join('\n') }}
                  fields={[
                    { key: 'about', label: 'About', required: true, max: 139 },
                    { key: 'description', label: 'Description', type: 'area', max: 512, empty: '' },
                    { key: 'address', label: 'Address', max: 256, empty: '' },
                    { key: 'email', label: 'E-mail', type: 'email', empty: '' },
                    { key: 'websites', label: 'Websites', type: 'area', rows: 2, hint: 'One a line, two at most.', empty: '' },
                    { key: 'vertical', label: 'Category', type: 'select', options: VERTICALS },
                  ]}
                  onClose={close}
                  onSave={async (v) => {
                    await api.patch(`${WHATSAPP}/senders/${id}/profile`, {
                      ...v,
                      websites: v.websites.split(/\s+/).filter(Boolean),
                      ...(picture ? { picture_url: picture } : {}),
                    });
                    setPicture('');
                    again();
                  }}
                >
                  <div className="cm-actions">
                    <FileButton
                      label="Another picture"
                      accept="image/jpeg,image/png"
                      disabled={sending}
                      onFiles={async ([file]) => {
                        const got = await run(() =>
                          api.upload('/marketing/social/media', [{ field: 'file', file }], { product_slug: product.slug }),
                        );
                        if (got) setPicture((itemOf(got) || got).url);
                      }}
                    />
                    {picture && <span className="muted">The new picture is used when you save.</span>}
                  </div>
                </FormModal>
              )}
              {(form === 'pin' || form === 'register') && (
                <FormModal
                  title={form === 'pin' ? 'The PIN of this number' : 'Finish registering the number'}
                  hint="WhatsApp asks for this PIN when the number is set up again somewhere. Keep it safe."
                  yes={form === 'pin' ? 'Save the PIN' : 'Register'}
                  fields={PIN}
                  onClose={close}
                  onSave={async (v) => {
                    await api.post(`${WHATSAPP}/senders/${id}/${form}`, v);
                    again();
                  }}
                />
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

function Chat({ contact, hours, onDone }) {
  const [text, setText] = useState('');
  const { run, busy } = useAct();
  const said = useLoad(() => api.get(`${WHATSAPP}/sandbox/contacts/${contact.id}/messages`, { limit: 50 }), [contact.id], { every: 6000 });
  const rows = [...listOf(said.data)].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return (
    <div className="cm-talk">
      <Load state={said}>
        {() => (
          <Said
            items={rows.map((m) => ({
              id: m.id,
              side: m.direction === 'inbound' ? 'in' : 'out',
              body: m.body,
              foot: [fmt.time(m.created_at), m.error].filter(Boolean).join(' · '),
            }))}
          />
        )}
      </Load>
      <Write
        label="Test message"
        value={text}
        onChange={setText}
        busy={busy}
        disabled={!contact.can_send}
        placeholder={contact.can_send ? 'Write a test message' : `They have to write first: you can answer for ${hours} hours.`}
        onSend={async () => {
          if (
            await run(async () => (await api.post(`${WHATSAPP}/sandbox/messages`, { contact_id: contact.id, body: text.trim() })) ?? true)
          ) {
            setText('');
            said.reload(true);
            onDone();
          }
        }}
      />
    </div>
  );
}

function Sandbox({ onClose }) {
  const box = useLoad(() => api.get(`${WHATSAPP}/sandbox`), [], { every: 8000 });
  const [open, setOpen] = useState(null);
  const { act, asking } = useDo(() => box.reload(true));
  return (
    <Modal title="Try WhatsApp with the test number" wide onClose={onClose}>
      {asking}
      <Load state={box}>
        {(body) => {
          const b = itemOf(body);
          if (!b.available) return <p className="cm-note">{b.reason || 'The test number is not available yet.'}</p>;
          const contact = b.contacts.find((c) => c.id === open);
          return (
            <div className="ok-stack">
              <p>
                From your own phone, write <strong>{b.join_text}</strong> to <strong>{b.number}</strong> on WhatsApp.
              </p>
              <div className="cm-actions">
                <Copy text={b.join_text} label="Copy the words" />
                <Copy text={b.number} label="Copy the number" />
              </div>
              <Table
                label="Phones on the test number"
                empty="Nobody joined yet. A phone shows here once it sent the words."
                rows={b.contacts}
                cols={[
                  { key: 'name', label: 'Phone', render: (c) => <Two title={c.name || c.number} sub={c.name && c.number} /> },
                  {
                    key: 'can',
                    label: 'State',
                    render: (c) => (
                      <Badge tone={c.can_send ? 'ok' : 'warn'}>
                        {c.can_send ? `You can write until ${fmt.time(c.window_closes_at)}` : 'Has to write first'}
                      </Badge>
                    ),
                  },
                  {
                    key: 'do',
                    label: '',
                    align: 'right',
                    render: (c) => (
                      <span className="cm-actions">
                        <Btn onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Close' : 'Messages'}</Btn>
                        <Bin
                          label={`Remove ${c.name || c.number}`}
                          onClick={() =>
                            act(() => api.del(`${WHATSAPP}/sandbox/contacts/${c.id}`), 'Removed.', {
                              title: `Remove ${c.name || c.number}?`,
                              body: 'It has to send the words again to come back.',
                              yes: 'Remove',
                              danger: true,
                            })
                          }
                        />
                      </span>
                    ),
                  },
                ]}
              />
              <p className="muted">
                {fmt.num(b.sent_today || 0)} of {fmt.num(b.daily_messages || 0)} test messages sent today. {b.max_contacts} phones at most.
              </p>
              {contact && <Chat contact={contact} hours={b.window_hours} onDone={() => box.reload(true)} />}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

function Connect({ gate, onClose, onDone }) {
  const { product, origin } = useOrkosi();
  return (
    <FormModal
      title="Connect a WhatsApp number"
      hint="Four values of your own Meta app. They are checked with WhatsApp before anything is saved."
      yes="Connect the number"
      wide
      fields={[
        { key: 'phone_number_id', label: 'Phone number ID', required: true, hint: 'Only digits. It is not the phone number itself.' },
        { key: 'waba_id', label: 'WhatsApp Business Account ID', required: true, hint: 'Only digits. Shown next to the phone number ID.' },
        {
          key: 'access_token',
          label: 'Access token',
          type: 'password',
          required: true,
          hint: 'The token of your system user, one that never expires.',
        },
        { key: 'app_secret', label: 'App secret', type: 'password', required: true, hint: 'In the Meta app: App settings, then Basic.' },
        { key: 'display_name', label: 'Name (only you see it)', max: 120 },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        await api.post('/marketing/messaging/channels/whatsapp', { ...v, product_slug: product.slug });
        onDone();
      }}
    >
      {gate.available && (
        <div className="cm-note">
          <p>Or sign in with Facebook, on Meta&apos;s own page.</p>
          <BrowserStep
            label="Connect with Facebook"
            url={`${origin}/marketing/whatsapp`}
            onAgain={() => {
              onDone();
              onClose();
            }}
          />
        </div>
      )}
      <p className="muted">
        You find the first two in your Meta app, under WhatsApp, then API Setup.{' '}
        <Out href="https://developers.facebook.com/apps/">Open Meta for Developers</Out>
      </p>
    </FormModal>
  );
}

export function Senders({ rows, gate, onDone }) {
  const [open, setOpen] = useState(null);
  const [connect, setConnect] = useState(false);
  const [test, setTest] = useState(false);
  return (
    <>
      {gate.soon && <p className="cm-note">{gate.soon_reason || gate.reason}</p>}
      <Panel
        flush
        title="Your numbers"
        hint="People write to these on WhatsApp, and you answer in the inbox."
        actions={
          <Btn primary icon="plus" disabled={gate.can_connect === false} onClick={() => setConnect(true)}>
            Connect a number
          </Btn>
        }
      >
        <Table
          label="WhatsApp numbers"
          rows={rows}
          empty="No number yet."
          onRow={(s) => (s.sandbox ? setTest(true) : setOpen(s.id))}
          cols={[
            { key: 'name', label: 'Number', render: (s) => <Two title={s.name || s.number} sub={s.number || s.subline} /> },
            { key: 'kind', label: 'Kind', render: (s) => s.subline || (s.sandbox ? 'Shared test number' : 'Business number') },
            {
              key: 'quality',
              label: 'Quality',
              render: (s) => QUALITY[s.quality_rating] && <Badge tone={QUALITY[s.quality_rating][1]}>{QUALITY[s.quality_rating][0]}</Badge>,
            },
            { key: 'tier', label: 'Limit', render: (s) => tierWords(s.messaging_limit_tier) },
            {
              key: 'state',
              label: 'State',
              render: (s) => (
                <span title={s.state_reason || undefined}>
                  <State s={s.state} />
                </span>
              ),
            },
            { key: 'go', label: '', align: 'right', render: () => <Icon name="chevron-right" /> },
          ]}
        />
      </Panel>
      {open && <Sender id={open} onClose={() => setOpen(null)} onDone={onDone} />}
      {test && <Sandbox onClose={() => setTest(false)} />}
      {connect && <Connect gate={gate} onClose={() => setConnect(false)} onDone={onDone} />}
    </>
  );
}
