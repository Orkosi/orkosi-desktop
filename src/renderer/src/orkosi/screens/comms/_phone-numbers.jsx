/**
 * _phone-numbers.jsx: the numbers of the business: what each one costs and does, what it still waits for, giving one
 * back; the prices of a country; the person's own Twilio account.
 * Routes (`/marketing/telephony`): DELETE /numbers/:id, POST /numbers/:id/registration/check, GET /rates,
 * POST/DELETE /accounts/own.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Modal, Panel, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, Two, useDo } from './_parts.jsx';
import { countryName } from './_walk.jsx';
import { Buy } from './_phone-buy.jsx';
import { Routing, routeWords } from './_phone-routing.jsx';
import { Papers, TollFree } from './_phone-papers.jsx';

export const PHONE = '/marketing/telephony';
const STATE = {
  setting_up: ['Being set up', 'info'],
  payment_due: ['Payment is due', 'bad'],
  waiting_registration: ['Waiting for registration', 'warn'],
  active: ['Active', 'ok'],
  released: ['Given back', 'muted'],
};
const CHANNEL = { sms: 'Texts', calls: 'Calls', whatsapp: 'WhatsApp', imessage: 'iMessage', rcs: 'Messages with buttons' };
const CH_STATE = {
  live: ['Works', 'ok'],
  blocked: ['Needs you', 'bad'],
  waiting: ['Waiting', 'warn'],
  not_connected: ['Not connected', 'muted'],
  not_capable: ['This number cannot', 'muted'],
};
const WHY = {
  registration_required: 'The carriers ask who you are before this number may text.',
  registration_in_review: 'The carriers are reading your registration.',
  registration_rejected: 'The carriers refused the registration.',
  payment_due: 'There were not enough credits for its month.',
  carrier_review: 'The carrier is getting the number ready.',
};
export const kindName = (t) => ({ local: 'Local', mobile: 'Mobile', toll_free: 'Free to call', national: 'National' })[t] || fmt.words(t);
const State = ({ n }) => <Badge tone={STATE[n.state?.key]?.[1]}>{STATE[n.state?.key]?.[0] || fmt.words(n.status)}</Badge>;
const perMonth = (n) => (n.billed_by === 'carrier' ? 'Paid to your carrier' : `${fmt.money(Number(n.monthly_credits || 0))} a month`);

function OneNumber({ n, assistant, onClose, onDone, onTab }) {
  const [form, setForm] = useState('');
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  const why = n.state?.blocker;
  const held = n.state?.key !== 'released';
  return (
    <Modal title={n.phone_number || 'A number'} hint={n.friendly_name} wide onClose={onClose}>
      {asking}
      <div className="ok-stack">
        {why && <p className="cm-note is-warn">{[WHY[why.code] || fmt.words(why.code), why.detail].filter(Boolean).join(' ')}</p>}
        {n.last_error && <p className="cm-note is-bad">{n.last_error}</p>}
        <Facts
          items={[
            ['State', <State key="s" n={n} />],
            ['Kind', `${kindName(n.number_type)}, ${countryName(n.country)}`],
            ['Cost', perMonth(n)],
            ['Renews', held ? fmt.date(n.renews_at) : null],
            ['Given back', fmt.date(n.released_at)],
            ['A call', routeWords(n.routing)],
            ['A text', n.routing?.texts?.mode === 'assistant' ? 'The AI assistant answers' : 'Arrives in your inbox'],
            ['Calls', `${fmt.num(n.activity?.calls || 0)} in ${n.activity?.days || 30} days`],
            ['Texts', `${fmt.num(n.activity?.texts || 0)} in ${n.activity?.days || 30} days`],
          ]}
        />
        {(n.channels || []).map((c) => (
          <div key={c.kind} className="cm-line">
            <Badge tone={CH_STATE[c.state]?.[1]}>{CH_STATE[c.state]?.[0]}</Badge> <span>{CHANNEL[c.kind]}</span>
          </div>
        ))}
        {held && (
          <div className="cm-actions">
            <Btn primary onClick={() => setForm('routing')}>
              What a call does
            </Btn>
            {why?.fix === 'registration' && n.number_type === 'toll_free' && (
              <Btn onClick={() => setForm('tollfree')}>Register it for texts</Btn>
            )}
            {why?.fix === 'registration' && n.number_type !== 'toll_free' && (
              <Btn
                onClick={() => {
                  onTab('a2p');
                  onClose();
                }}
              >
                Register for texts in the US
              </Btn>
            )}
            {n.registration && (
              <Btn
                disabled={busy}
                onClick={() => act(() => api.post(`${PHONE}/numbers/${n.id}/registration/check`, {}), 'Asked the carrier again.')}
              >
                Ask the carrier again
              </Btn>
            )}
            <Btn
              danger
              disabled={busy}
              onClick={() =>
                act(() => api.del(`${PHONE}/numbers/${n.id}`), 'The number was given back.', {
                  title: `Give back ${n.phone_number}?`,
                  body:
                    n.billed_by === 'carrier'
                      ? 'It stops being used here. It stays in your own carrier account.'
                      : 'Calls and texts to it stop today, and somebody else may get the number. It cannot be brought back.',
                  yes: 'Give it back',
                  danger: true,
                })
              }
            >
              Give it back
            </Btn>
          </div>
        )}
      </div>
      {form === 'routing' && <Routing n={n} assistant={assistant} onClose={() => setForm('')} onDone={onDone} />}
      {form === 'tollfree' && <TollFree n={n} onClose={() => setForm('')} onDone={onDone} />}
    </Modal>
  );
}

function Prices({ countries }) {
  const [country, setCountry] = useState(countries[0]);
  const rates = useLoad(() => api.get(`${PHONE}/rates`, { country }), [country]);
  const say = (r) => (r ? `${r.up_to ? 'Up to ' : ''}${fmt.money(Number(r.credits || 0))}${r.estimated ? ' (about)' : ''}` : null);
  return (
    <Panel
      title="What it costs to use"
      actions={
        countries.length > 1 && (
          <select className="select select-sm" aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)}>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c)}
              </option>
            ))}
          </select>
        )
      }
    >
      <Load state={rates}>
        {(body) => {
          const r = itemOf(body);
          return (
            <Facts
              items={[
                ['Text sent', say(r.text_segment)],
                ['Text received', say(r.text_segment_in)],
                ['Picture sent', say(r.picture_message)],
                ['Minute of a call out', say(r.call_minute_out)],
                ['Minute of a call in', say(r.call_minute_in)],
                ['Minute with the AI assistant', say(r.assistant_minute)],
              ]}
            />
          );
        }}
      </Load>
    </Panel>
  );
}

function OwnAccount({ status, onDone }) {
  const [form, setForm] = useState(false);
  const { act, asking, busy } = useDo(onDone);
  const own = (status.accounts || []).find((a) => a.mode === 'own');
  return (
    <Panel
      title="Your own Twilio account"
      hint="Use the numbers you already pay Twilio for. Twilio goes on billing them, not Orkosi."
      actions={
        own ? (
          <Btn
            disabled={busy}
            onClick={() =>
              act(() => api.del(`${PHONE}/accounts/own`), 'Disconnected.', {
                title: 'Disconnect your Twilio account?',
                body: 'Its numbers stay at Twilio. They only stop being used here.',
                yes: 'Disconnect',
                danger: true,
              })
            }
          >
            Disconnect
          </Btn>
        ) : (
          <Btn onClick={() => setForm(true)}>Connect</Btn>
        )
      }
    >
      {asking}
      {own ? (
        <Facts
          items={[
            ['Account', own.friendly_name],
            ['Ends in', own.account_sid_last4],
            [
              'State',
              <Badge key="s" tone={own.last_error ? 'bad' : 'ok'}>
                {own.last_error || 'Connected'}
              </Badge>,
            ],
          ]}
        />
      ) : (
        <p className="muted">Not connected.</p>
      )}
      {form && (
        <FormModal
          title="Connect your Twilio account"
          hint="Both values are on the first page of the Twilio console. They are checked before they are saved."
          yes="Connect"
          fields={[
            { key: 'account_sid', label: 'Account SID', required: true, placeholder: 'AC' },
            { key: 'auth_token', label: 'Auth token', type: 'password', required: true },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.post(`${PHONE}/accounts/own`, v);
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

export function Numbers({ overview, status, reload, onTab }) {
  const [open, setOpen] = useState(null);
  const [buy, setBuy] = useState(false);
  const [gone, setGone] = useState(false);
  const s = overview.summary || {};
  const held = overview.numbers.filter((n) => n.state?.key !== 'released');
  const shown = gone ? overview.numbers : held;
  const countries = [...new Set(held.map((n) => n.country).filter(Boolean))];
  const one = overview.numbers.find((n) => n.id === open);
  return (
    <>
      {held.length > 0 && (
        <Stats
          items={[
            { label: 'Numbers', value: fmt.num(s.numbers || 0) },
            { label: 'Active', value: fmt.num(s.active || 0) },
            { label: 'A month', value: fmt.money(Number(s.monthly_credits || 0)) },
          ]}
        />
      )}
      <Panel
        flush
        title="Your numbers"
        actions={
          <>
            {overview.numbers.length > held.length && (
              <Btn onClick={() => setGone(!gone)}>{gone ? 'Hide the ones given back' : 'Show the ones given back'}</Btn>
            )}
            <Btn primary icon="plus" disabled={!status.managed_available && !status.accounts?.length} onClick={() => setBuy(true)}>
              Get a number
            </Btn>
          </>
        }
      >
        {shown.length ? (
          <Table
            label="Numbers"
            rows={shown}
            onRow={(n) => setOpen(n.id)}
            cols={[
              { key: 'phone', label: 'Number', render: (n) => <Two title={n.phone_number || 'Being chosen'} sub={n.friendly_name} /> },
              { key: 'kind', label: 'Kind', render: (n) => `${kindName(n.number_type)}, ${countryName(n.country)}` },
              { key: 'call', label: 'A call', render: (n) => routeWords(n.routing) },
              {
                key: 'does',
                label: 'Works for',
                render: (n) =>
                  (n.channels || [])
                    .filter((c) => c.live)
                    .map((c) => CHANNEL[c.kind])
                    .join(', ') || 'Nothing yet',
              },
              { key: 'cost', label: 'Cost', align: 'right', render: perMonth },
              { key: 'state', label: 'State', render: (n) => <State n={n} /> },
            ]}
          />
        ) : (
          <Empty icon="phone" title="No number yet">
            {overview.other_products?.length
              ? 'Other products of yours have numbers. This one has none.'
              : 'Get one to call, text and be called, and pick what happens when somebody rings.'}
          </Empty>
        )}
      </Panel>
      {countries.length > 0 && <Prices key={countries.join()} countries={countries} />}
      <Papers />
      <OwnAccount status={status} onDone={reload} />
      {one && <OneNumber n={one} assistant={status.assistant || {}} onClose={() => setOpen(null)} onDone={reload} onTab={onTab} />}
      {buy && <Buy status={status} onClose={() => setBuy(false)} onDone={reload} />}
    </>
  );
}
