/**
 * _phone-numbers.jsx: the numbers of the business, at the website's level (telephony/NumbersCard.jsx): the figures
 * and the two usage charts from GET /overview, a search, each number with the channels it is live on, its state with
 * the one thing that blocks it and where that is fixed, its cost, the summary line under the list; the prices of a
 * country; the person's own Twilio account. One number in full is ./r2-msg-phone-one.jsx.
 * Routes (`/marketing/telephony`): GET /rates, POST/DELETE /accounts/own.
 */
import { useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Facts, Load, Panel, SearchBox, Skeleton, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, Two, useDo } from './_parts.jsx';
import { countryName } from './_walk.jsx';
import { Buy } from './_phone-buy.jsx';
import { routeWords } from './_phone-routing.jsx';
import { Papers } from './_phone-papers.jsx';
import { ChannelMark, NumberStatus, OneNumber, perMonth } from './r2-msg-phone-one.jsx';
import {
  CHANNEL_LABELS,
  kindLabel,
  liveChannels,
  matchesSearch,
  otherProductsLine,
  summaryLine,
  tilesOf,
  usageOf,
  usageSeries,
} from './r2-msg-phone.js';
import './r2-msg.css';

export const PHONE = '/marketing/telephony';
const money = (n) => fmt.money(Number(n || 0));

/** One chip per channel the number is live on today; a number live on none says so. */
function Chips({ n }) {
  const live = liveChannels(n);
  if (!live.length) return <span className="muted">None yet</span>;
  return (
    <span className="r2-chips" aria-label={`Channels ${n.phone_number} is live on`}>
      {live.map((c) => (
        <span key={c.kind} className="r2-chip" data-channel={c.kind}>
          <ChannelMark kind={c.kind} /> {CHANNEL_LABELS[c.kind]}
        </span>
      ))}
    </span>
  );
}

function Prices({ countries }) {
  const [country, setCountry] = useState(countries[0]);
  const rates = useLoad(() => api.get(`${PHONE}/rates`, { country }), [country]);
  const say = (r) => (r ? `${r.up_to ? 'Up to ' : ''}${money(r.credits)}${r.estimated ? ' (about)' : ''}` : null);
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
      <Load state={rates} skeleton={<Skeleton lines={6} />}>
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

/** The two charts of use: one bar per number, from the counts GET /overview carries. */
function Usage({ numbers, days }) {
  const calls = usageSeries(numbers, 'calls', 'Calls');
  const texts = usageSeries(numbers, 'texts', 'Texts');
  if (!calls.length && !texts.length) return null;
  return (
    <div className="r2-charts" data-r2="usage">
      <Panel title="Calls" hint={`Per number, in the last ${days || 30} days`}>
        <Chart series={calls} kind="bars" height={150} format={(v) => fmt.num(v)} label="Calls per number" />
      </Panel>
      <Panel title="Texts" hint={`Per number, in the last ${days || 30} days`}>
        <Chart series={texts} kind="bars" height={150} format={(v) => fmt.num(v)} label="Texts per number" />
      </Panel>
    </div>
  );
}

export function Numbers({ overview, status, reload, onTab }) {
  const { go } = useOrkosi();
  const [open, setOpen] = useState(null);
  const [buy, setBuy] = useState(false);
  const [gone, setGone] = useState(false);
  const [q, setQ] = useState('');
  const papers = useRef(null);
  const account = useRef(null);
  const held = overview.numbers.filter((n) => n.state?.key !== 'released');
  const shown = (gone ? overview.numbers : held).filter((n) => matchesSearch(n, q, countryName));
  const countries = [...new Set(held.map((n) => n.country).filter(Boolean))];
  const usage = usageOf(overview.numbers);
  const one = overview.numbers.find((n) => n.id === open);
  const canGet = Boolean(status.managed_available) || (status.accounts || []).some((a) => a.mode === 'own' && a.status === 'active');
  const others = otherProductsLine(overview.other_products);
  /** Where the one thing that blocks a number is fixed. */
  const onFix = (what) => {
    if (what === 'registration') return onTab('a2p');
    if (what === 'credits') return go('credits');
    // (support has no page of its own here: the sentence of the blocker already says to ask them)
    if (what === 'support') return undefined;
    const el = (what === 'documents' ? papers : account).current;
    return el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  return (
    <>
      {held.length > 0 && <Stats items={tilesOf(overview.summary, usage, money)} />}
      {held.length > 0 && <Usage numbers={overview.numbers} days={usage.days} />}
      <Panel
        flush
        title="Your numbers"
        hint="Texts to these numbers arrive under Messages and in your inbox. Calls do what you choose for each number."
        actions={
          <>
            {overview.numbers.length > held.length && (
              <Btn onClick={() => setGone(!gone)}>{gone ? 'Hide the ones given back' : 'Show the ones given back'}</Btn>
            )}
            {canGet && (
              <Btn primary icon="plus" onClick={() => setBuy(true)}>
                Get a number
              </Btn>
            )}
          </>
        }
      >
        {overview.numbers.length > 0 && (
          <div className="cm-filters">
            <SearchBox value={q} onChange={setQ} placeholder="Search numbers, countries or status" />
          </div>
        )}
        {shown.length ? (
          <>
            <Table
              label="Your phone numbers"
              rows={shown}
              onRow={(n) => setOpen(n.id)}
              cols={[
                {
                  key: 'phone',
                  label: 'Number',
                  render: (n) => (
                    <Two
                      title={n.phone_number || 'Being chosen'}
                      sub={[
                        `${countryName(n.country)} · ${kindLabel(n.number_type)}`,
                        n.test && 'Test number',
                        n.product_name,
                        n.friendly_name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  ),
                },
                { key: 'channels', label: 'Channels', render: (n) => <Chips n={n} /> },
                { key: 'call', label: 'A call', render: (n) => routeWords(n.routing) },
                {
                  key: 'state',
                  label: 'Status',
                  render: (n) => <NumberStatus n={n} graceDays={status.settings?.grace_days} onFix={onFix} />,
                },
                { key: 'cost', label: 'Monthly price', align: 'right', render: perMonth },
              ]}
            />
            <p className="r2-foot muted" data-r2="summary">
              {summaryLine(overview.summary, money)}
            </p>
          </>
        ) : overview.numbers.length ? (
          <p className="ok-none muted">No number matches. Try another search.</p>
        ) : (
          <Empty
            icon="phone"
            title="No phone numbers yet"
            action={
              canGet && (
                <Btn primary icon="plus" onClick={() => setBuy(true)}>
                  Get a number
                </Btn>
              )
            }
          >
            {canGet ? 'Get a number to text and call your customers from here.' : 'Connect your own Twilio account below to add a number.'}
          </Empty>
        )}
      </Panel>
      {others && (
        <p className="r2-aside muted" data-r2="other-products">
          {others}
        </p>
      )}
      {countries.length > 0 && <Prices key={countries.join()} countries={countries} />}
      <div ref={papers}>
        <Papers />
      </div>
      <div ref={account}>
        <OwnAccount status={status} onDone={reload} />
      </div>
      {one && <OneNumber n={one} status={status} onClose={() => setOpen(null)} onDone={reload} onFix={onFix} />}
      {buy && <Buy status={status} onClose={() => setBuy(false)} onDone={reload} />}
    </>
  );
}
