/**
 * _phone-rcs.jsx: Messages with buttons (RCS). An agent with the business's name, pictures and colour that writes in the
 * messages app of a phone; the carriers approve it before it goes live.
 * Routes (`/marketing/telephony/rcs`): GET /overview and /countries, GET/POST list, GET/PATCH/DELETE /:id, POST
 * /:id/images/:kind, /:id/submit, /:id/check, /:id/launch, /:id/pause, /:id/resume, /:id/test-message,
 * POST/DELETE /:id/test-phones.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Load, Modal, Panel, Picture, Rows, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, FileButton, FormModal, More, Two, pressKey, useDo, usePages, wordsOf } from './_parts.jsx';
import { Walk, countryChoices, countryName, flat, nested } from './_walk.jsx';

const BASE = '/marketing/telephony/rcs';
const STATUS = {
  draft: ['Not sent yet', 'warn'],
  sent: ['Sent', 'info'],
  in_review_carrier: ['The carrier is reading it', 'info'],
  in_review_operators: ['The mobile operators are reading it', 'info'],
  approved: ['Approved', 'ok'],
  live: ['Live', 'ok'],
  rejected: ['Refused', 'bad'],
  paused: ['Paused', 'muted'],
};
const Mark = ({ s }) => <Badge tone={STATUS[s]?.[1]}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;
const WORDS = {
  otp: 'One-time codes',
  transactional: 'Orders, bookings and reminders',
  promotional: 'Offers and news',
  multi_use: 'Notices and offers',
  website: 'A form on the website',
  mobile_app: 'In the mobile app',
  sms: 'By text message',
  qr_code: 'A code they scan',
  point_of_sale: 'At the till',
  other: 'Another way',
  llc: 'Limited liability company',
  s_corporation: 'S corporation',
  private: 'Private company',
  public: 'Publicly traded company',
};
const pick = (list = []) => list.map((id) => ({ id, label: WORDS[id] || fmt.words(id) }));
const phoneOf = (p) => (typeof p === 'string' ? p : p.phone);

function stepsOf({ overview, rules, agent, pictures, sendPicture, busy }) {
  const limits = overview.limits || {};
  const Upload = ({ kind, label }) => (
    <div className="cm-actions">
      <FileButton
        label={pictures[kind] ? `Another ${label}` : `Add the ${label}`}
        accept="image/png,image/jpeg"
        disabled={busy}
        onFiles={([file]) => sendPicture(kind, file)}
      />
      {pictures[kind] && <Picture src={pictures[kind]} size={48} alt={`The ${label}`} />}
      <span className="muted">
        {overview.images?.[kind]
          ? `${overview.images[kind].width} x ${overview.images[kind].height}, ${fmt.bytes(overview.images[kind].maxBytes)} at most`
          : ''}
      </span>
    </div>
  );
  const price = agent.prices || {};
  return [
    {
      id: 'countries',
      title: 'Where will it message?',
      hint: 'The countries of the people this agent writes to.',
      fields: [
        {
          key: 'countries',
          label: 'Countries',
          type: 'checks',
          options: countryChoices(rules.filter((r) => r.available).map((r) => r.country)),
        },
      ],
      more: (v) =>
        rules
          .filter((r) => (v.countries || []).includes(r.country) && r.lead_time)
          .map((r) => (
            <p key={r.country} className="muted">
              {countryName(r.country)}: {r.lead_time}
            </p>
          )),
    },
    {
      id: 'display_name',
      title: 'The name people see',
      hint: 'It stands at the top of every conversation with the agent.',
      fields: [{ key: 'display_name', label: 'Name', required: true, max: limits.display_name }],
    },
    {
      id: 'description',
      title: 'One line about it',
      hint: 'Shown under the name when someone opens the agent.',
      fields: [{ key: 'description', label: 'Description', required: true, max: limits.description }],
    },
    {
      id: 'images',
      title: 'Logo and banner',
      hint: 'The operators accept one exact size of each.',
      more: () => (
        <>
          <Upload kind="logo" label="logo" />
          <Upload kind="banner" label="banner" />
        </>
      ),
    },
    {
      id: 'brand_color',
      title: 'Brand colour',
      hint: 'The colour of the buttons and links of the agent.',
      fields: [{ key: 'brand_color', label: 'Colour', type: 'color', required: true }],
    },
    {
      id: 'contact',
      title: 'How people reach you',
      hint: 'Shown on the agent. Give at least one.',
      fields: [
        { key: 'contact.phone.number', label: 'Phone' },
        { key: 'contact.phone.label', label: 'Words for the phone', max: limits.label, placeholder: 'Call us' },
        { key: 'contact.email.address', label: 'E-mail', type: 'email' },
        { key: 'contact.email.label', label: 'Words for the e-mail', max: limits.label, placeholder: 'Write to us' },
        { key: 'contact.website.url', label: 'Website', type: 'url' },
        { key: 'contact.website.label', label: 'Words for the website', max: limits.label, placeholder: 'Our site' },
      ],
    },
    {
      id: 'links',
      title: 'Privacy policy and terms',
      hint: 'The two pages the operators read before they approve an agent.',
      fields: [
        { key: 'privacy_url', label: 'Privacy policy', type: 'url', required: true },
        { key: 'terms_url', label: 'Terms', type: 'url', required: true },
      ],
    },
    {
      id: 'company',
      title: 'The company behind it',
      hint: 'The carrier checks these against the public register.',
      wide: true,
      fields: (v) => [
        { key: 'company.legal_name', label: 'Legal name', required: true, max: limits.legal_name },
        { key: 'company.tax_id', label: 'Tax ID', required: true },
        { key: 'company.entity_type', label: 'Kind of company', type: 'select', options: pick(overview.entity_types) },
        { key: 'company.organization_type', label: 'Who owns it', type: 'select', options: pick(overview.organization_types) },
        v['company.organization_type'] === 'public' && { key: 'company.stock_symbol', label: 'Stock symbol', required: true },
        { key: 'company.website', label: 'Company website', type: 'url', required: true },
        { key: 'company.overview', label: 'What the company does', type: 'area', rows: 2, required: true },
        { key: 'company.address.line_1', label: 'Street and number', required: true },
        { key: 'company.address.line_2', label: 'Floor or unit' },
        { key: 'company.address.city', label: 'City', required: true },
        { key: 'company.address.region', label: 'State or region' },
        { key: 'company.address.postal_code', label: 'Postal code', required: true },
        { key: 'company.address.country', label: 'Country (two letters)', required: true, max: 2 },
        { key: 'company.contact.first_name', label: 'Contact, first name', required: true },
        { key: 'company.contact.last_name', label: 'Contact, last name', required: true },
        { key: 'company.contact.title', label: 'Contact, job title' },
        { key: 'company.contact.email', label: 'Contact, e-mail', type: 'email', required: true },
        { key: 'company.contact.phone', label: 'Contact, phone', required: true },
      ],
    },
    {
      id: 'use_case',
      title: 'What it will send',
      hint: 'This decides how the messages are billed and how the agent is reviewed.',
      fields: [{ key: 'use_case', label: 'What it sends', type: 'select', options: pick(overview.use_cases) }],
    },
    {
      id: 'consent',
      title: 'How people agreed',
      hint: 'The operators ask how a person came to receive these messages.',
      wide: true,
      fields: (v) => [
        { key: 'consent.methods', label: 'Where they agree', type: 'checks', options: pick(overview.opt_in_methods) },
        (v['consent.methods'] || []).includes('other') && { key: 'consent.other', label: 'The other way, in a sentence', required: true },
        { key: 'consent.explanation', label: 'What a person sees and does to agree', type: 'area', rows: 3, required: true },
        { key: 'consent.url', label: 'The page where people agree', type: 'url' },
        { key: 'consent.opt_in_message', label: 'The first message after someone agrees', type: 'area', rows: 2, required: true },
        { key: 'consent.help_response', label: 'The answer to HELP', type: 'area', rows: 2, required: true },
        { key: 'consent.opt_out_response', label: 'The answer to STOP', type: 'area', rows: 2, required: true },
      ],
      more: () => <Upload kind="opt_in" label="picture of that place" />,
    },
    {
      id: 'samples',
      title: 'Two sample messages',
      hint: 'Real examples of what the agent will send.',
      fields: [
        { key: 'sample_1', label: 'First sample', type: 'area', rows: 3, required: true, max: limits.text },
        { key: 'sample_2', label: 'Second sample', type: 'area', rows: 3, required: true, max: limits.text },
      ],
    },
    {
      id: 'test_phones',
      title: 'Test phones',
      hint: 'The numbers that may receive from the agent before it is live.',
      fields: [{ key: 'phones', label: 'Phones', type: 'area', rows: 3, hint: `One a line, ${limits.test_phones || 10} at most.` }],
    },
    {
      id: 'review',
      title: 'Check and send',
      hint: 'Nothing is sent or charged until you press the button.',
      yes: 'Send for review',
      more: () => (
        <Facts
          items={[
            ['When you send it', fmt.money(Number(price.setup_credits || 0))],
            ['When it is approved', fmt.money(Number(price.approval_credits || 0))],
            ['A month, once live', fmt.money(Number(price.monthly_credits || 0))],
          ]}
        />
      ),
    },
  ];
}

function Edit({ agent, overview, rules, onClose, onDone }) {
  const [id, setId] = useState(agent.id);
  const [now, setNow] = useState(agent);
  const [pictures, setPictures] = useState({ logo: agent.logo_url, banner: agent.banner_url, opt_in: agent.consent?.media_url });
  const [key] = useState(pressKey);
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const sendPicture = async (kind, file) => {
    const got = await run(() => api.upload(`${BASE}/${id}/images/${kind}`, [{ field: 'file', file }]));
    const a = itemOf(got);
    if (a)
      setPictures((old) => ({ ...old, [kind]: { logo: a.logo_url, banner: a.banner_url, opt_in: a.consent?.media_url }[kind] || a.url }));
  };
  const steps = stepsOf({ overview, rules, agent: now, pictures, sendPicture, busy });
  return (
    <Walk
      title="Agent"
      steps={steps}
      from={agent.id ? Math.max(0, Math.min((agent.step || 1) - 1, steps.length - 1)) : 0}
      start={{
        ...flat({ contact: agent.contact, company: agent.company, consent: agent.consent }),
        countries: agent.countries || [],
        display_name: agent.display_name || product.name,
        description: agent.description,
        brand_color: agent.brand_color || undefined,
        privacy_url: agent.privacy_url,
        terms_url: agent.terms_url,
        use_case: agent.use_case,
        sample_1: agent.samples?.[0],
        sample_2: agent.samples?.[1],
        phones: (agent.test_phones || []).map(phoneOf).join('\n'),
      }}
      onClose={() => {
        onClose();
        onDone();
      }}
      onStep={async (step, v) => {
        if (step.id === 'review') return api.post(`${BASE}/${id}/submit`, { idempotency_key: key });
        if (!id) {
          const made = itemOf(await api.post(BASE, { countries: v.countries, idempotency_key: key, product_slug: product.slug }));
          setId(made.id);
          return setNow(made);
        }
        const { sample_1, sample_2, phones, ...rest } = v;
        const values =
          step.id === 'samples'
            ? { samples: [sample_1, sample_2] }
            : step.id === 'test_phones'
              ? { test_phones: wordsOf(phones) }
              : nested(rest);
        if (step.id === 'consent' && agent.consent?.media_url) values.consent.media_url = agent.consent.media_url;
        return setNow(itemOf(await api.patch(`${BASE}/${id}`, { step: step.id, values })) || now);
      }}
    />
  );
}

function One({ id, onClose, onDone, onEdit }) {
  const base = `${BASE}/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const [form, setForm] = useState('');
  const [key] = useState(pressKey);
  const again = () => {
    one.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  return (
    <Modal title="Agent" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const a = itemOf(body);
          const can = a.can || {};
          return (
            <div className="ok-stack">
              <div className="cm-line">
                {a.logo_url && <Picture src={a.logo_url} size={40} alt="" />}
                <Two title={a.display_name || 'Not named yet'} sub={a.description} />
                <Mark s={a.status} />
              </div>
              {(a.status_reason || a.corrections) && (
                <p className="cm-note is-bad">{[a.status_reason, a.corrections].filter(Boolean).join(' ')}</p>
              )}
              {a.launch_due && <p className="cm-note is-warn">The carrier approved the business. A video of the agent is needed next.</p>}
              <Facts
                items={[
                  ['Countries', (a.countries || []).map(countryName).join(', ')],
                  ['Sends', WORDS[a.use_case]],
                  ['Company', a.company_name],
                  ['Cost', a.monthly_credits ? `${fmt.money(Number(a.monthly_credits))} a month` : null],
                  ['Renews', fmt.date(a.renews_at)],
                ]}
              />
              <div className="cm-actions">
                {can.edit && (
                  <Btn primary onClick={() => onEdit(a)}>
                    {a.status === 'rejected' ? 'Correct it' : 'Go on'}
                  </Btn>
                )}
                {can.launch && (
                  <Btn primary onClick={() => setForm('launch')}>
                    Send the video
                  </Btn>
                )}
                {can.ask_again && (
                  <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/check`, {}), 'Asked the carrier again.')}>
                    Ask the carrier again
                  </Btn>
                )}
                {can.pause && (
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      act(() => api.post(`${base}/pause`, {}), 'Paused.', {
                        title: 'Pause this agent?',
                        body: 'It sends nothing until you resume it.',
                        yes: 'Pause it',
                      })
                    }
                  >
                    Pause
                  </Btn>
                )}
                {can.resume && (
                  <Btn primary disabled={busy} onClick={() => act(() => api.post(`${base}/resume`, {}), 'The agent is on.')}>
                    Resume
                  </Btn>
                )}
                <Btn
                  danger
                  disabled={busy}
                  onClick={async () =>
                    (await act(() => api.del(base), 'Deleted.', {
                      title: `Delete ${a.display_name || 'this agent'}?`,
                      body: 'It can no longer write to anyone, and what was paid does not come back.',
                      yes: 'Delete',
                      danger: true,
                    })) && onClose()
                  }
                >
                  Delete
                </Btn>
              </div>
              <Panel flush title="Test phones" actions={<Btn onClick={() => setForm('phone')}>Add a phone</Btn>}>
                <Rows
                  empty="No phone yet."
                  items={(a.test_phones || []).map((p) => ({
                    id: phoneOf(p),
                    title: phoneOf(p),
                    sub: { accepted: 'Said yes', pending: 'Has to accept the invitation', sent: 'Has to accept the invitation' }[p.invite],
                    right: (
                      <span className="cm-actions">
                        {can.test && (
                          <Btn
                            disabled={busy}
                            onClick={() =>
                              act(
                                () => api.post(`${base}/test-message`, { phone: phoneOf(p), kind: 'card', idempotency_key: pressKey() }),
                                'A test message is on its way.',
                                { title: `Send a test to ${phoneOf(p)}?`, body: 'It costs one message.', yes: 'Send it' },
                              )
                            }
                          >
                            Send a test
                          </Btn>
                        )}
                        <Btn disabled={busy} onClick={() => act(() => api.del(`${base}/test-phones`, { phone: phoneOf(p) }), 'Removed.')}>
                          Remove
                        </Btn>
                      </span>
                    ),
                  }))}
                />
              </Panel>
              {a.timeline?.length > 0 && (
                <Panel title="What happened">
                  <Facts items={a.timeline.map((t) => [fmt.time(t.at), t.note])} />
                </Panel>
              )}
              {form && (
                <FormModal
                  key={key}
                  title={form === 'launch' ? 'The video of the agent' : 'Add a test phone'}
                  hint={form === 'launch' ? 'A link to a recording of a whole conversation on a phone, as the operators ask.' : undefined}
                  yes={form === 'launch' ? 'Send it' : 'Add'}
                  fields={
                    form === 'launch'
                      ? [
                          { key: 'test_url', label: 'Link to the video', type: 'url', required: true },
                          { key: 'notes', label: 'Note', type: 'area', rows: 2, max: 1000 },
                        ]
                      : [{ key: 'phone', label: 'Phone number', required: true, placeholder: '+1 415 555 0123' }]
                  }
                  onClose={() => setForm('')}
                  onSave={async (v) => {
                    await api.post(`${base}/${form === 'launch' ? 'launch' : 'test-phones'}`, v);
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

export function Rcs() {
  const overview = useLoad(() => api.get(`${BASE}/overview`), []);
  const countries = useLoad(() => api.get(`${BASE}/countries`, { limit: 300 }), []);
  const list = usePages((page) => api.get(BASE, page), []);
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);
  const o = itemOf(overview.data);
  return (
    <Panel
      flush
      title="Agents"
      hint="Messages with your name, pictures and buttons, in the messages app of the phone (RCS)."
      actions={
        <Btn primary icon="plus" disabled={!o || !countries.data} onClick={() => setEdit({})}>
          New agent
        </Btn>
      }
    >
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="message-square" title="No agent yet">
            Phones that cannot show these messages get a plain text instead.
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Agents"
              rows={list.rows}
              onRow={(a) => setOpen(a.id)}
              cols={[
                {
                  key: 'name',
                  label: 'Agent',
                  render: (a) => <Two title={a.display_name || 'Not named yet'} sub={a.status_reason || a.description} />,
                },
                { key: 'where', label: 'Where', render: (a) => (a.countries || []).map(countryName).join(', ') },
                {
                  key: 'cost',
                  label: 'Cost',
                  align: 'right',
                  render: (a) => (a.monthly_credits ? `${fmt.money(Number(a.monthly_credits))} a month` : ''),
                },
                { key: 'status', label: 'State', render: (a) => <Mark s={a.status} /> },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && (
        <One
          id={open}
          onClose={() => setOpen(null)}
          onDone={() => list.reload(true)}
          onEdit={(a) => {
            setOpen(null);
            setEdit(a);
          }}
        />
      )}
      {edit && o && (
        <Edit agent={edit} overview={o} rules={listOf(countries.data)} onClose={() => setEdit(null)} onDone={() => list.reload(true)} />
      )}
    </Panel>
  );
}
