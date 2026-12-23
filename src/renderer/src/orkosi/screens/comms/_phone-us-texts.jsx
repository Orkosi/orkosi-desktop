/**
 * _phone-us-texts.jsx: Text messages in the US (10DLC). The carriers of the United States ask who a business is and what
 * it texts before its local numbers may text; the questions and the prices are the server's own.
 * Routes (`/marketing/telephony/a2p`): GET /options, GET list, GET/PUT /draft, GET /:id, POST /:id/submit, /:id/check,
 * /:id/cancel, POST /:id/numbers, DELETE /:id/numbers/:number.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Modal, Panel, Rows, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, More, Pick, Two, pressKey, useDo, usePages } from './_parts.jsx';
import { Walk, countryChoices } from './_walk.jsx';

const BASE = '/marketing/telephony/a2p';
const STATUS = {
  draft: ['Not sent yet', 'warn'],
  sent: ['Sent', 'info'],
  in_review: ['Being read', 'info'],
  verified: ['Verified', 'ok'],
  approved: ['Approved', 'ok'],
  attached: ['May text', 'ok'],
  unverified: ['Not confirmed', 'warn'],
  rejected: ['Refused', 'bad'],
  cancelled: ['Cancelled', 'muted'],
};
const Mark = ({ s }) => <Badge tone={STATUS[s]?.[1]}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;
const STEP = {
  1: ['What kind of business is it?', 'Pick what matches your business.'],
  2: ['Where is it registered?', 'The country the business is registered in.'],
  3: ['Legal company name', 'Exactly as on its tax records.'],
  4: ['Brand name', 'The name your customers know.'],
  5: ['Business tax ID', 'The carriers check it against the public register.'],
  6: ['Legal form', 'How the business is set up.'],
  7: ['Industry', 'What the business does. Pick the closest.'],
  8: ['Website', 'The carriers open it to check that the business is real and what it sells.'],
  9: ['Street address', 'The registered address of the business, as on its tax records.'],
  10: ['City and postal code', 'The rest of the registered address.'],
  11: ['Who is responsible?', 'A person at the business the carriers may contact about this registration.'],
  12: ['Contact e-mail', 'The e-mail of that person at the business.'],
  13: ['Contact phone', 'The phone number of that person, with the country code.'],
  14: ['What will you text?', 'The carriers approve one purpose per registration.'],
  15: ['Two example texts', 'Write two texts as your customers would receive them.'],
  16: ['How people agree and how they stop', 'The carriers refuse a registration that does not say this.'],
  17: ['Check and send', 'Nothing is sent or charged until you press the button.'],
};
const LABEL = {
  entity_type: 'Kind of business',
  country: 'Country',
  legal_name: 'Legal company name',
  display_name: 'Brand name',
  tax_id: 'Business tax ID',
  legal_form: 'Legal form',
  stock_symbol: 'Stock symbol',
  stock_exchange: 'Stock exchange',
  industry: 'Industry',
  website: 'Website',
  street: 'Street and number',
  street2: 'Suite, floor or unit (optional)',
  city: 'City',
  region: 'State or region',
  postal_code: 'Postal code',
  contact_first_name: 'First name',
  contact_last_name: 'Last name',
  contact_title: 'Job title',
  contact_position: 'Role',
  contact_email: 'E-mail address',
  contact_phone: 'Phone number',
  use_case: 'What the texts are for',
  campaign_description: 'Describe the texts',
  sample_1: 'First example',
  sample_2: 'Second example',
  opt_in_description: 'How people agree to receive your texts',
  stop_keywords: 'Words that stop the texts',
  stop_reply: 'Reply to a stop word',
  help_keywords: 'Words that ask for help',
  help_reply: 'Reply to a help word',
  vetting: 'Ask for the deeper check',
  terms_accepted: 'I accept the terms of the carriers',
};
const LONG = ['campaign_description', 'sample_1', 'sample_2', 'opt_in_description', 'stop_reply', 'help_reply'];

function fieldOf(options, key, v) {
  const f = options.fields[key];
  const field = { key, label: LABEL[key] || fmt.words(key), required: Boolean(f.required), max: f.max?.[0] };
  if (f.flag)
    return {
      ...field,
      type: 'toggle',
      hint:
        key === 'vetting'
          ? 'Costs more once, and lets you send more texts a day.'
          : 'Details go to the carrier registry for the one-time sign-off.',
    };
  if (f.tax) {
    const rule = options.tax_rules.find((r) => r.country === v.country) || options.tax_rules.find((r) => r.country === '*');
    return { ...field, label: rule?.label || field.label, hint: rule?.hint, placeholder: rule?.placeholder };
  }
  if (key === 'country')
    return { ...field, type: 'select', options: [{ id: '', label: 'Pick a country' }, ...countryChoices(options.countries)] };
  if (f.choices)
    return {
      ...field,
      type: 'select',
      hint: options.choices[f.choices].find((c) => c.key === v[key])?.hint,
      options: options.choices[f.choices]
        .filter((c) => !c.entity || !v.entity_type || c.entity.includes(v.entity_type))
        .map((c) => ({ id: c.key, label: c.label })),
    };
  return LONG.includes(key) ? { ...field, type: 'area', rows: 3 } : field;
}

function Register({ options, draft, onClose, onDone }) {
  const [id, setId] = useState(draft?.id);
  const [key] = useState(pressKey);
  const p = options.prices || {};
  const priceOf = (v) => (v.vetting ? p.today_with_vetting_credits : (p.by_entity_type?.[v.entity_type] || p).today_credits);
  const steps = (all) =>
    Array.from({ length: options.step_count }, (_, n) => n + 1).map((n) => ({
      id: n,
      title: STEP[n]?.[0] || `Step ${n}`,
      hint: STEP[n]?.[1],
      yes: n === options.step_count ? 'Send the registration' : undefined,
      fields: (v) =>
        Object.keys(options.fields)
          .filter((k) => options.fields[k].step === n)
          .filter((k) => !options.fields[k].when || { ...all, ...v }[options.fields[k].when[0]] === options.fields[k].when[1])
          .map((k) => fieldOf(options, k, { ...all, ...v })),
      more:
        n === options.step_count
          ? (v) => (
              <p className="cm-note">
                {fmt.money(Number(priceOf(v) || 0))} is taken from your credits when you send it, then{' '}
                {fmt.money(Number(p.monthly_credits || 0))} a month.
              </p>
            )
          : undefined,
    }));
  return (
    <Walk
      title="Registration"
      steps={steps}
      start={{ ...draft?.suggested, ...draft?.answers }}
      from={Math.max(0, (draft?.draft_step || 1) - 1)}
      onClose={() => {
        onClose();
        onDone();
      }}
      onStep={async (step, answers) => {
        const sent = Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== null));
        if (step.id === options.step_count) return api.post(`${BASE}/${id}/submit`, { idempotency_key: key, answers: sent });
        const out = itemOf(await api.put(`${BASE}/draft`, { ...(id ? { id } : {}), step: step.id, answers: sent }));
        return setId(out.id);
      }}
    />
  );
}

function Brand({ id, onClose, onDone, onFix }) {
  const base = `${BASE}/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const [add, setAdd] = useState('');
  const { act, asking, busy } = useDo(() => {
    one.reload(true);
    onDone();
  });
  return (
    <Modal title="Registration" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const b = itemOf(body);
          const free = b.available_numbers || [];
          return (
            <div className="ok-stack">
              <Two title={b.display_name || b.legal_name} sub={b.legal_name} />
              {(b.rejection_reason || b.notice) && (
                <p className={`cm-note ${b.rejection_reason ? 'is-bad' : ''}`}>{b.rejection_reason || b.notice}</p>
              )}
              <Facts
                items={[
                  ['The business', <Mark key="b" s={b.status} />],
                  ['What you text', b.campaign && <Mark key="c" s={b.campaign.status} />],
                  ['For', b.campaign?.use_case_label],
                  ['Trust score', b.trust_score],
                  ['Texts a minute', b.throughput?.sms_per_minute && fmt.num(b.throughput.sms_per_minute)],
                  ['Texts a day', b.throughput?.sms_per_day && fmt.num(b.throughput.sms_per_day)],
                  ['Cost', b.monthly_credits ? `${fmt.money(Number(b.monthly_credits))} a month` : null],
                  ['Sent', fmt.date(b.submitted_at)],
                ]}
              />
              <div className="cm-actions">
                {['rejected', 'unverified'].includes(b.status) || b.campaign?.status === 'rejected' ? (
                  <Btn primary onClick={() => onFix(b)}>
                    Correct it and send again
                  </Btn>
                ) : null}
                {b.status !== 'cancelled' && (
                  <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/check`, {}), 'Asked the carriers again.')}>
                    Ask the carriers again
                  </Btn>
                )}
                {b.status !== 'cancelled' && (
                  <Btn
                    danger
                    disabled={busy}
                    onClick={() =>
                      act(() => api.post(`${base}/cancel`, {}), 'Cancelled.', {
                        title: 'Cancel this registration?',
                        body: 'Its numbers can no longer text people in the US, and what was paid does not come back.',
                        yes: 'Cancel it',
                        danger: true,
                      })
                    }
                  >
                    Cancel it
                  </Btn>
                )}
              </div>
              <Panel flush title="Numbers">
                <Rows
                  empty="No number yet."
                  items={(b.numbers || []).map((n) => ({
                    id: n.number_id,
                    title: n.phone_number,
                    sub: n.notice,
                    right: (
                      <span className="cm-actions">
                        <Mark s={n.status} />
                        <Btn
                          disabled={busy}
                          onClick={() =>
                            act(() => api.del(`${base}/numbers/${n.number_id}`), 'Taken off.', {
                              title: `Take ${n.phone_number} off?`,
                              body: 'It can no longer text people in the US.',
                              yes: 'Take it off',
                            })
                          }
                        >
                          Take off
                        </Btn>
                      </span>
                    ),
                  }))}
                />
                {free.length > 0 && (
                  <div className="cm-filters">
                    <Pick
                      label="Number to add"
                      value={add}
                      onChange={setAdd}
                      options={[{ id: '', label: 'Pick a number' }, ...free.map((n) => ({ id: String(n.id), label: n.phone_number }))]}
                    />
                    <Btn
                      disabled={busy || !add}
                      onClick={async () =>
                        (await act(() => api.post(`${base}/numbers`, { number_id: Number(add) }), 'Added.')) && setAdd('')
                      }
                    >
                      Add
                    </Btn>
                  </div>
                )}
              </Panel>
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

export function UsTexts() {
  const options = useLoad(() => api.get(`${BASE}/options`), []);
  const draft = useLoad(() => api.get(`${BASE}/draft`), []);
  const list = usePages((page) => api.get(BASE, page), []);
  const [open, setOpen] = useState(null);
  const [walk, setWalk] = useState(null);
  const again = () => {
    draft.reload(true);
    list.reload(true);
  };
  const o = itemOf(options.data);
  const d = itemOf(draft.data);
  const started = d?.id ? d : null;
  return (
    <Panel
      flush
      title="Registrations"
      hint="In the US, a local number may text only after the carriers know who is behind it."
      actions={
        <Btn primary disabled={!o || o.prices?.available === false} onClick={() => setWalk(started || {})}>
          {started ? 'Go on with the registration' : 'Register the business'}
        </Btn>
      }
    >
      {o?.prices?.available === false && <p className="cm-note">Registering is not on sale at the moment.</p>}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="message-square" title="Nothing registered yet">
            Free to call numbers have a form of their own, on the number itself.
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Registrations"
              rows={list.rows}
              onRow={(b) => (b.status === 'draft' ? setWalk(b) : setOpen(b.id))}
              cols={[
                {
                  key: 'name',
                  label: 'Business',
                  render: (b) => <Two title={b.display_name || b.legal_name || 'Not named yet'} sub={b.rejection_reason || b.notice} />,
                },
                { key: 'for', label: 'For', render: (b) => b.campaign?.use_case_label },
                { key: 'numbers', label: 'Numbers', align: 'right', render: (b) => fmt.num(b.numbers_count || 0) },
                {
                  key: 'cost',
                  label: 'Cost',
                  align: 'right',
                  render: (b) => (b.monthly_credits ? `${fmt.money(Number(b.monthly_credits))} a month` : ''),
                },
                { key: 'status', label: 'State', render: (b) => <Mark s={b.status} /> },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {walk && o && <Register options={o} draft={walk} onClose={() => setWalk(null)} onDone={again} />}
      {open && (
        <Brand
          id={open}
          onClose={() => setOpen(null)}
          onDone={again}
          onFix={(b) => {
            setOpen(null);
            setWalk({ ...b, draft_step: 1 });
          }}
        />
      )}
    </Panel>
  );
}
